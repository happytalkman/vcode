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

module.exports = { retryAfterHeaderSeconds, retryAfterInText, isFreeLimitText, classifyLimit, waitText };
