/**
 * LLM · 음성 공급자의 "한도에 걸림" 응답 해석: 코딩 엔진(agentRuntime.fetchWithRetry)과 데스크톱 음성 비서가 함께 쓴다.
 * 순수 함수만 둔다 (네트워크 · 상태 없음): 상태 코드, Retry-After 머리말, 응답 본문 글만 보고 판단한다.
 *
 * 근거가 된 실제 응답 (실행 기록 .hyperagent/runs, 2026-12-06):
 *   - Zero-Key(text.pollinations.ai) 는 요청 간격 제한을 429 가 아니라
 *       402 {"error":{"code":"FREE_LIMIT","message":"Free limit reached: 1 reply every 45 seconds per IP. Retry after 19s, ..."}}
 *     로 보낸다. 같은 402 라도 진짜 결제 필요("Payment required")는 기다려도 풀리지 않는다.
 *   - 503 {"error":{"message":"The Classic API is at its limit right now. Retry after 10s, ..."}} 처럼
 *     기다릴 시간을 머리말이 아니라 본문에만 적기도 한다.
 */

const MAX_WAIT_SECONDS = 86400;

/** Retry-After 머리말(초 또는 HTTP 날짜) → 기다릴 초. 없거나 못 읽으면 0. */
function retryAfterHeaderSeconds(value, now = Date.now()) {
    const text = String(value || '').trim();
    if (!text) return 0;
    if (/^\d+(\.\d+)?$/.test(text)) return Math.min(MAX_WAIT_SECONDS, Math.ceil(Number(text)));
    const at = Date.parse(text);
    return Number.isFinite(at) ? Math.max(0, Math.min(MAX_WAIT_SECONDS, Math.ceil((at - now) / 1000))) : 0;
}

/** 본문의 "Retry after Ns" 안내 → 초. 없으면 0. */
function retryAfterInText(text) {
    const m = /retry after\s*(\d+)\s*s/i.exec(String(text || ''));
    return m ? Math.min(MAX_WAIT_SECONDS, Number(m[1])) : 0;
}

/** 본문이 무료 요금제의 간격 · 횟수 제한을 말하는가 (402 를 결제 필요와 가르는 데 쓴다). */
function isFreeLimitText(text) {
    return /FREE_LIMIT|free limit|rate.?limit/i.test(String(text || ''));
}

/**
 * 실패 응답을 한도 종류와 기다릴 초로 나눈다.
 *   kind: 'free-limit' (402 인데 무료 간격 제한) · 'payment' (402 결제 필요, 기다려도 안 풀림)
 *         · 'rate-limit' (429) · 'busy' (503 · 529 처럼 서버가 바쁨) · '' (한도와 무관)
 *   waitSeconds: 머리말 → 본문 "Retry after Ns" 순으로 찾은 값. free-limit 인데 둘 다 없으면 45초(Zero-Key 의 간격).
 */
function classifyLimit(status, retryAfterHeader, bodyText, now = Date.now()) {
    const header = retryAfterHeaderSeconds(retryAfterHeader, now);
    const body = retryAfterInText(bodyText);
    if (status === 402) {
        if (!isFreeLimitText(bodyText)) return { kind: 'payment', waitSeconds: 0 };
        return { kind: 'free-limit', waitSeconds: header || body || 45 };
    }
    if (status === 429) return { kind: 'rate-limit', waitSeconds: header || body };
    if (status === 503 || status === 529) return { kind: 'busy', waitSeconds: header || body };
    return { kind: '', waitSeconds: header || body };
}

/** 기다릴 시간을 말로 ("45초", "3분", "2시간"). */
function waitText(seconds) {
    if (seconds < 90) return `${seconds}초`;
    if (seconds < 5400) return `${Math.round(seconds / 60)}분`;
    return `${Math.round(seconds / 3600)}시간`;
}

/**
 * 재시도를 다 쓰고도 한도 응답이면, 실행이 멈춘 까닭을 사람이 읽을 말로 ("API error (402): {...}" 형태의 오류 문구를 받는다).
 * 한도와 무관한 오류(네트워크 끊김, 413 등)면 '' : 호출부가 원래 문구를 쓴다.
 * 근거(실행 기록, 2026-12-09): Zero-Key 의 402 FREE_LIMIT 로 멈춘 실행이 "LLM 연결이 끊겨" 로만 남아, 까닭을 알 수 없었다.
 */
function limitStopNote(errorMessage) {
    const text = String(errorMessage || '');
    // 응답을 받지 못한 경우 (네트워크 끊김 · 시간 초과): 공급자 탓이 아니라 연결 문제임을 그대로 말한다
    if (/^\s*(fetch failed|network|ECONNRESET|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|socket hang up)/i.test(text)) {
        return '네트워크 연결이 끊겨 LLM 응답을 받지 못하고 멈췄습니다. 인터넷 연결을 확인한 뒤 같은 요청을 다시 보내면 이어서 진행합니다.';
    }
    const m = /API error \((\d+)\):\s*([\s\S]*)/.exec(text);
    if (!m) return '';
    const status = Number(m[1]);
    if (status === 413) return '보낸 대화가 LLM 이 받을 수 있는 크기를 넘어(HTTP 413) 멈췄습니다. 대화를 비우거나 요청을 나누어 다시 보내세요.';
    if (status === 401 || status === 403) return `LLM 공급자가 키를 받아들이지 않아(HTTP ${status}) 멈췄습니다. 엔진/MCP 탭에서 키를 확인하거나 교체하세요.`;
    if (status === 500 || status === 502 || status === 504) return `LLM 서버 오류(HTTP ${status})로 멈췄습니다. 잠시 뒤 같은 요청을 다시 보내면 이어서 진행합니다.`;
    const { kind, waitSeconds } = classifyLimit(Number(m[1]), null, m[2]);
    const retry = waitSeconds ? `${waitText(waitSeconds)} 뒤에 같은 요청을 다시 보내면 이어서 진행합니다.` : '잠시 뒤 같은 요청을 다시 보내면 이어서 진행합니다.';
    if (kind === 'free-limit') return `무료 한도(요청 간격 제한)에 걸려 멈췄습니다. ${retry}`;
    if (kind === 'rate-limit') return `LLM 공급자의 요청 한도(HTTP 429)에 걸려 멈췄습니다. ${retry}`;
    if (kind === 'busy') return `LLM 서버가 바빠(HTTP ${m[1]}) 멈췄습니다. ${retry}`;
    if (kind === 'payment') return 'LLM 공급자가 결제가 필요하다고 답해(HTTP 402) 멈췄습니다. 키 · 요금제를 확인하거나 다른 엔진을 고르세요.';
    return '';
}

module.exports = { retryAfterHeaderSeconds, retryAfterInText, isFreeLimitText, classifyLimit, waitText, limitStopNote };
