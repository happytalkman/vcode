/**
 * 음성 대화 어시스턴트의 설정과 요청 만들기 (의존성 없음, 네트워크는 부르는 쪽에서).
 *
 * 흐름: 마이크 → 음성 인식(PC 안 Whisper 또는 본인 키의 클라우드) → 무료 LLM → 음성 답변(Windows 음성, 또는 사용자가 띄운 Fish 음성 서버).
 * LLM 과 클라우드 인식은 모두 OpenAI 호환 API 로 부른다.
 */

// 한도 응답 해석(Retry-After · 본문의 "Retry after Ns" · 402 무료 간격 제한과 결제 필요 구분)은 코딩 엔진과 같은 모듈을 쓴다.
// 위치는 main.cjs 의 EXTENSION_DIR 과 같은 순서로 찾는다: 환경 변수 → 설치판(resources/app/extension) → 개발 폴더.
const rateLimit = (() => {
    const path = require('path'), fs = require('fs');
    const dirs = [process.env.HYPERAGENT_EXTENSION_DIR, path.join(__dirname, 'extension'), path.join(__dirname, '..', 'hyperagent-data', 'extensions', 'hyperagent-core')].filter(Boolean);
    const dir = dirs.find(d => fs.existsSync(path.join(d, 'rateLimit.js')));
    if (!dir) throw new Error('rateLimit.js 를 찾지 못했습니다: ' + dirs.join(', '));
    return require(path.join(dir, 'rateLimit.js'));
})();

/** 답을 만드는 LLM. 모두 무료로 쓸 수 있는 길이다. */
const LLM_PRESETS = {
    'zero-key': { label: 'Zero-Key (키 없이, 클라우드)', url: 'https://text.pollinations.ai/openai', model: 'openai', needsKey: false, note: '키가 필요 없습니다. 무료 한도가 작아 답이 늦거나 거절될 수 있습니다 (요청 사이 간격, 하루 횟수 제한). 말한 내용이 외부 서비스로 나갑니다.' },
    ollama: { label: 'Ollama (이 PC 안, 무료)', url: 'http://127.0.0.1:11434/v1/chat/completions', model: '', needsKey: false, note: 'PC 에 설치한 Ollama 의 모델을 씁니다. 내용이 밖으로 나가지 않습니다.' },
    gemini: { label: 'Gemini (Google AI Studio 키)', url: '', model: '', needsKey: false, note: '위의 "Gemini" 칸에 넣은 키와 모델로 답합니다. 말한 내용이 Google 로 나갑니다 (요청은 Google 에 저장하지 않도록 보냅니다).' },
    custom: { label: '직접 입력 (OpenAI 호환, 본인 키)', url: 'https://openrouter.ai/api/v1/chat/completions', model: '', needsKey: true, note: '본인 키로 쓰는 OpenAI 호환 주소입니다. 예: OpenRouter 의 무료(:free) 모델.' }
};

/** 클라우드 음성 인식 (OpenAI 호환 /audio/transcriptions). 키 없이 되는 곳은 확인하지 못해 모두 본인 키가 필요하다. */
const STT_PRESETS = {
    groq: { label: 'Groq (무료 요금제, 본인 키)', url: 'https://api.groq.com/openai/v1/audio/transcriptions', model: 'whisper-large-v3-turbo' },
    pollinations: { label: 'Pollinations (본인 키)', url: 'https://gen.pollinations.ai/v1/audio/transcriptions', model: 'openai/whisper-large-v3-turbo' },
    custom: { label: '직접 입력 (OpenAI 호환)', url: '', model: '' }
};

const DEFAULTS = {
    stt: 'local',                 // local | cloud | gemini (Gemini 4 모델이 소리를 직접 듣고 받아쓴다)
    localModel: 'base',           // tiny | base | small
    language: 'ko',               // ko | en | ja | zh | auto
    cloudStt: 'groq', cloudSttUrl: '', cloudSttModel: '',
    llm: 'zero-key', llmUrl: '', llmModel: '',
    speak: true, voiceName: '', rate: 1.05,
    tts: 'windows',               // windows: Windows 에 설치된 음성 | fish: 사용자가 띄운 fish-speech 서버 (앱은 모델을 담지 않는다) | fish-cloud: Fish Audio 클라우드 (본인 키)
    fishUrl: '', fishReference: '',
    fishModel: 's3-pro-free',     // Fish Audio 클라우드 모델: s3-pro-free (무료, 공정 사용 한도) | s3-pro (유료, 최신 권장)
    fishCloudVoice: '',           // Fish Audio 음성 라이브러리의 목소리 ID (비우면 기본 목소리)
    geminiModel: 'gemini-4-neon', // 받아쓰기 · 답에 쓰는 Gemini 4 모델
    geminiTtsModel: 'gemini-3.8-flash-tts',
    geminiVoice: 'Kore',
    handsFree: false,             // 답을 다 읽으면 다시 듣기 시작
    target: 'chat'                // chat: 어시스턴트와 대화 | studio: 받아쓴 말을 스튜디오 입력창에 넣기
};
const CHOICES = { stt: ['local', 'cloud', 'gemini'], localModel: ['tiny', 'base', 'small'], language: ['ko', 'en', 'ja', 'zh', 'auto'], cloudStt: Object.keys(STT_PRESETS), llm: Object.keys(LLM_PRESETS), target: ['chat', 'studio'], tts: ['windows', 'fish', 'fish-cloud', 'gemini'], fishModel: ['s3-pro-free', 's3-pro'], geminiModel: () => Object.keys(GEMINI.models), geminiTtsModel: () => Object.keys(GEMINI.ttsModels), geminiVoice: () => GEMINI.voices };

/** 저장된 설정을 읽어 모르는 값은 기본값으로 돌린다 (키는 여기에 넣지 않는다). */
function normalizeSettings(saved) {
    const s = { ...DEFAULTS };
    const src = saved && typeof saved === 'object' ? saved : {};
    for (const key of Object.keys(DEFAULTS)) {
        const v = src[key];
        if (CHOICES[key]) { const list = typeof CHOICES[key] === 'function' ? CHOICES[key]() : CHOICES[key]; if (list.includes(v)) s[key] = v; }
        else if (typeof DEFAULTS[key] === 'boolean') { if (typeof v === 'boolean') s[key] = v; }
        else if (typeof DEFAULTS[key] === 'number') { if (Number.isFinite(v)) s[key] = Math.min(2, Math.max(0.5, v)); }
        else if (typeof v === 'string') s[key] = v.trim().slice(0, 300);
    }
    return s;
}

const isHttpUrl = (value) => { try { const u = new URL(String(value)); return u.protocol === 'https:' || (u.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(u.hostname)); } catch (e) { return false; } };
/** 이 PC 나 같은 사설망(10/8 · 172.16/12 · 192.168/16)의 주소인지. Fish 서버는 보통 GPU 가 있는 옆 PC 에 띄우므로 사설망의 http 도 받는다. */
const isLanHttpUrl = (value) => {
    if (isHttpUrl(value)) return true;
    try {
        const u = new URL(String(value));
        if (u.protocol !== 'http:') return false;
        const m = /^(\d+)\.(\d+)\.\d+\.\d+$/.exec(u.hostname);
        if (!m) return false;
        const a = Number(m[1]), b = Number(m[2]);
        return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
    } catch (e) { return false; }
};

/** Fish 음성 서버(fish-speech tools/api_server.py)의 기본 주소. */
const FISH_DEFAULT_URL = 'http://127.0.0.1:8080';
const FISH_MAX_TEXT = 2000;
const fishBase = (settings) => String(settings.fishUrl || FISH_DEFAULT_URL).replace(/\/+$/, '').replace(/\/v1(\/tts|\/health)?$/, '');

/** Fish Audio 클라우드 (docs.fish.audio: POST https://api.fish.audio/v1/tts, Bearer 키, model 머리말). 키는 fish.audio/app/api-keys 에서 만든다. */
const FISH_CLOUD = {
    url: 'https://api.fish.audio/v1/tts',
    keyPage: 'https://fish.audio/app/api-keys',
    voicePage: 'https://fish.audio/app/discovery',
    billingPage: 'https://fish.audio/app/billing',
    models: { 's3-pro-free': '무료 (공정 사용 한도, 시험용)', 's3-pro': '유료 (최신 권장, 글 100만 바이트당 약 15달러)' }
};

/** Fish 로 읽어 달라는 요청: 직접 띄운 서버 또는 Fish Audio 클라우드 (POST /v1/tts, JSON, WAV 로 받는다). @returns {{ url, headers, body } | { error }} */
function buildFishTtsRequest(settings, text, apiKey = '', cloudUrl = FISH_CLOUD.url) {
    const cloud = settings.tts === 'fish-cloud';
    const base = fishBase(settings);
    if (!cloud && !isLanHttpUrl(base)) return { error: 'Fish 음성 서버 주소가 올바르지 않습니다 (이 PC · 같은 사설망의 http 주소이거나 https 주소여야 합니다).' };
    if (cloud && !apiKey) return { error: `Fish Audio 클라우드는 키가 필요합니다. ${FISH_CLOUD.keyPage} 에서 만든 키를 설정에 넣으세요.` };
    const t = String(text || '').trim();
    if (!t) return { error: '읽을 글이 없습니다.' };
    const body = { text: t.slice(0, FISH_MAX_TEXT), format: 'wav', normalize: true };
    const headers = { 'Content-Type': 'application/json' };
    if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
    if (cloud) {
        headers.model = settings.fishModel;
        body.latency = 'balanced';
        if (settings.language && settings.language !== 'auto') body.language = settings.language;
        if (settings.fishCloudVoice) body.reference_id = settings.fishCloudVoice;
        return { url: cloudUrl, headers, body };
    }
    body.streaming = false;
    if (settings.fishReference) body.reference_id = settings.fishReference;
    return { url: `${base}/v1/tts`, headers, body };
}
/** Fish 음성 서버가 켜져 있는지 묻는 주소 (GET /v1/health). */
function fishHealthUrl(settings) { const base = fishBase(settings); return isLanHttpUrl(base) ? `${base}/v1/health` : ''; }

/**
 * Gemini (Google AI Studio 키). Interactions API (POST /v1beta/interactions, x-goog-api-key, snake_case) 를 쓴다.
 * 문서: aistudio.google.com/docs (text-generation · audio · speech-generation · thinking · api-errors), 2026-12 확인.
 * - Gemini 4 에는 "gemini-4-model" 이라는 이름이 없다: carbon(가장 강한 추론) · neon(빠른 답) · hydrogen(일반).
 * - Gemini 4 의 TTS 모델은 없어 읽어 주기는 gemini-3.8-flash-tts 를 쓴다.
 * - store: false 로 보내 대화를 Google 쪽에 남기지 않는다 (대화 기록은 매번 input 에 다시 싣는다).
 * - Gemini 4 는 temperature 를 무시하고 thinking_level 은 low 가 가장 빠르다 (minimal 은 Gemini 4 가 받지 않는다).
 */
const GEMINI = {
    base: 'https://generativelanguage.googleapis.com/v1beta',
    keyPage: 'https://aistudio.google.com/apikey',
    // Gemini 4 는 무료 요금제 한도가 0 이다 (실제 키로 확인: "limit: 0 requests per day on Free Tier"). 무료 키는 Gemini 3 모델을 고른다.
    models: { 'gemini-4-neon': 'Gemini 4 · 빠른 답 (유료 요금제)', 'gemini-4-hydrogen': 'Gemini 4 · 균형 (유료 요금제)', 'gemini-4-carbon': 'Gemini 4 · 가장 강한 추론 (유료 요금제)', 'gemini-3.8-flash': 'Gemini 3.8 Flash', 'gemini-3.5-flash-lite': 'Gemini 3.5 Flash-Lite · 가장 빠름' },
    tierPage: 'https://ai.dev/rate-limit',
    ttsModels: { 'gemini-3.8-flash-tts': '최신 (130개 넘는 언어)', 'gemini-3.8-flash-lite-tts': '가볍고 빠름' },
    voices: ['Kore', 'Zephyr', 'Puck', 'Charon', 'Fenrir', 'Leda', 'Orus', 'Aoede', 'Callirrhoe', 'Autonoe', 'Enceladus', 'Iapetus', 'Umbriel', 'Algieba', 'Despina', 'Erinome', 'Algenib', 'Rasalgethi', 'Laomedeia', 'Achernar', 'Alnilam', 'Schedar', 'Gacrux', 'Pulcherrima', 'Achird', 'Zubenelgenubi', 'Vindemiatrix', 'Sadachbia', 'Sadaltager', 'Sulafat']
};
const LANGUAGE_NAMES = { ko: '한국어', en: 'English', ja: '日本語', zh: '中文' };
const geminiHeaders = (apiKey) => ({ 'Content-Type': 'application/json', 'x-goog-api-key': apiKey });
const needGeminiKey = () => ({ error: `Gemini 키가 없습니다. ${GEMINI.keyPage} 에서 만든 키를 설정의 Gemini 칸에 넣고 저장하세요.` });

/** 키 확인: 모델 목록을 읽어 본다 (GET /v1beta/models). */
function buildGeminiKeyCheck(apiKey, base = GEMINI.base) {
    if (!apiKey) return needGeminiKey();
    return { url: `${base}/models`, headers: { 'x-goog-api-key': apiKey } };
}

/** 받아쓰기: Gemini 4 모델에 녹음(WAV)을 주고 들은 말만 그대로 적게 한다. */
function buildGeminiTranscription(settings, wav, apiKey, base = GEMINI.base) {
    if (!apiKey) return needGeminiKey();
    const lang = LANGUAGE_NAMES[settings.language];
    const ask = `이 녹음에서 사람이 한 말을 ${lang ? lang + '로 ' : ''}들은 그대로 받아 적으세요. 설명 · 따옴표 · 번역 없이 받아 적은 글만 답합니다. 말소리가 없으면 아무것도 쓰지 마세요.`;
    return {
        url: `${base}/interactions`, headers: geminiHeaders(apiKey),
        body: { model: settings.geminiModel, store: false, input: [{ type: 'text', text: ask }, { type: 'audio', data: Buffer.from(wav).toString('base64'), mime_type: 'audio/wav' }], generation_config: { thinking_level: 'low', max_output_tokens: 1000 } }
    };
}

/** 대화: 지침은 system_instruction, 지난 말은 user_input · model_output 단계로 싣는다. */
function buildGeminiChat(settings, history, apiKey, base = GEMINI.base) {
    if (!apiKey) return needGeminiKey();
    const steps = trimHistory(history, 12000).map(m => ({ type: m.role === 'assistant' ? 'model_output' : 'user_input', content: [{ type: 'text', text: m.content }] }));
    if (!steps.length) return { error: '보낼 말이 없습니다.' };
    return { url: `${base}/interactions`, headers: geminiHeaders(apiKey), body: { model: settings.geminiModel, store: false, system_instruction: SYSTEM_PROMPT, input: steps, generation_config: { thinking_level: 'low', max_output_tokens: 1200 } } };
}

/** 읽어 주기: TTS 모델이 WAV(24kHz 모노)로 돌려준다. */
function buildGeminiTts(settings, text, apiKey, base = GEMINI.base) {
    if (!apiKey) return needGeminiKey();
    const t = String(text || '').trim();
    if (!t) return { error: '읽을 글이 없습니다.' };
    return {
        url: `${base}/interactions`, headers: geminiHeaders(apiKey),
        body: { model: settings.geminiTtsModel, store: false, input: [{ type: 'user_input', content: [{ type: 'text', text: t.slice(0, 2000), annotations: [{ type: 'speech_metadata', style: '자연스럽고 친근한 대화체로, 또박또박' }] }] }], response_format: { type: 'audio', mime_type: 'audio/wav' }, generation_config: { speech_config: [{ voice: settings.geminiVoice }] } }
    };
}

/** Interactions 응답에서 모델이 낸 글과 소리를 꺼낸다: steps[] 중 type 이 model_output 인 단계의 content[]. */
function parseGeminiOutput(json) {
    const out = { text: '', audio: '', mime: '' };
    if (Array.isArray(json)) json = json.find(x => x && Array.isArray(x.steps)) || json[json.length - 1];
    if (!json || typeof json !== 'object') return out;
    if (typeof json.output_text === 'string') out.text = json.output_text;
    const steps = Array.isArray(json.steps) ? json.steps : Array.isArray(json.outputs) ? json.outputs : [];
    const texts = [];
    for (const step of steps) {
        if (!step || (step.type && step.type !== 'model_output')) continue;
        for (const part of Array.isArray(step.content) ? step.content : []) {
            if (!part) continue;
            if (part.type === 'text' && typeof part.text === 'string') texts.push(part.text);
            if (part.type === 'audio' && typeof part.data === 'string') { out.audio = part.data; out.mime = part.mime_type || ''; }
        }
    }
    if (texts.length) out.text = texts.join('');
    out.text = out.text.replace(/<think>[\s\S]*?<\/think>/g, '').trim();
    return out;
}

/**
 * Gemini 오류를 사람이 읽을 말로.
 * 실제 응답(2026-12 확인)은 문서와 다르다: 틀린 키가 401 이 아니라 400 + details[].reason "API_KEY_INVALID" 로 오고,
 * /interactions 는 오류를 배열([{error}])로 감싸 보낸다. 문서의 {error:{code:"authentication"}} 모양도 함께 받는다.
 */
function geminiErrorText(status, json, retryAfter = 0) {
    const body = Array.isArray(json) ? json[0] : json;
    const e = body && body.error ? body.error : {};
    const reasons = (Array.isArray(e.details) ? e.details : []).map(d => (d && d.reason) || '').join(' ');
    const code = `${e.code || ''} ${e.status || ''} ${reasons}`, msg = String(e.message || '').replace(/\s+/g, ' ').slice(0, 160);
    if (status === 401 || /authentication|API_KEY_INVALID|API key not valid|API_KEY_EXPIRED/i.test(code + ' ' + msg)) return `Gemini 키가 맞지 않거나 만료됐습니다. ${GEMINI.keyPage} 에서 키를 확인하세요.`;
    if (status === 403) return `이 Gemini 키로는 쓸 수 없습니다 (권한 · 프로젝트 제한). ${msg}`;
    // 한도가 0 이면 기다려도 풀리지 않는다: 그 모델은 지금 요금제에서 쓸 수 없다
    if (status === 429 && /limit:\s*0\b/i.test(msg)) { const m = /model\s+([\w.-]+)/i.exec(msg); return `${m ? m[1] : '이 모델'} 은(는) 지금 요금제(${/Free Tier/i.test(msg) ? '무료' : '현재'})에서 쓸 수 없습니다. 설정에서 다른 모델(예: gemini-3.5-flash-lite)을 고르거나 ${GEMINI.tierPage} 에서 요금제를 올리세요.`; }
    if (status === 429) return `Gemini 사용 한도에 걸렸습니다${/quota_exceeded|PerDay/i.test(code + ' ' + msg) ? ' (하루 한도)' : ''}.${retryAfter ? ` ${waitText(retryAfter)} 뒤에 다시 할 수 있습니다.` : ' 잠시 뒤 다시 하세요.'}`;
    if (status === 404) return `Gemini 모델을 찾지 못했습니다. 설정에서 다른 모델을 고르세요. ${msg}`;
    return `Gemini 가 답하지 못했습니다 (${status}). ${msg}`;
}

const SYSTEM_PROMPT = [
    '당신은 HyperAgent Studio 의 음성 대화 어시스턴트입니다. 사용자는 말로 묻고, 당신의 답은 소리로 읽힙니다.',
    '- 사용자가 쓴 언어로, 말하듯 짧게 답합니다 (보통 두세 문장). 길게 설명해야 하면 핵심부터 말하고 더 들을지 묻습니다.',
    '- 소리로 읽기 어려운 것은 쓰지 않습니다: 마크다운, 표, 목록 기호, 코드 블록, 주소.',
    '- 음성 인식이 틀렸을 수 있습니다. 말이 이상하면 짐작해서 답하지 말고 다시 물어봅니다.',
    '- 파일을 만들거나 고치는 일은 직접 하지 못합니다. 그런 요청은 "스튜디오에 넣기"로 코딩 에이전트에게 시키라고 안내합니다.'
].join('\n');

/** 대화 기록을 한도(글자 수) 안으로 줄인다: 최근 것부터 남긴다. */
function trimHistory(history, maxChars = 6000) {
    const kept = [];
    let used = 0;
    for (let i = history.length - 1; i >= 0; i--) {
        const m = history[i];
        if (!m || (m.role !== 'user' && m.role !== 'assistant') || typeof m.content !== 'string' || !m.content.trim()) continue;
        used += m.content.length;
        if (used > maxChars && kept.length) break;
        kept.unshift({ role: m.role, content: m.content.slice(0, maxChars) });
    }
    return kept;
}

/** LLM 요청. @returns {{ url, headers, body } | { error }} */
function buildChatRequest(settings, history, apiKey = '') {
    const preset = LLM_PRESETS[settings.llm] || LLM_PRESETS['zero-key'];
    const url = settings.llm === 'custom' ? (settings.llmUrl || preset.url) : preset.url;
    const model = settings.llmModel || preset.model;
    if (!isHttpUrl(url)) return { error: 'LLM 주소가 올바르지 않습니다 (https 주소이거나 이 PC 의 주소여야 합니다).' };
    if (!model) return { error: settings.llm === 'ollama' ? 'Ollama 모델을 고르세요. (설치된 모델이 없으면 터미널에서 ollama pull 로 받습니다.)' : '모델 이름을 적어 주세요.' };
    if (preset.needsKey && !apiKey) return { error: '이 LLM 은 키가 필요합니다. 설정에 키를 넣어 주세요.' };
    const headers = { 'Content-Type': 'application/json' };
    if (apiKey && settings.llm !== 'zero-key' && settings.llm !== 'ollama') headers.Authorization = `Bearer ${apiKey}`;
    const messages = [{ role: 'system', content: SYSTEM_PROMPT }, ...trimHistory(history, settings.llm === 'zero-key' ? 6000 : 12000)];
    return { url, headers, body: { model, messages, stream: false, temperature: 0.6, max_tokens: 400 } };
}

/** LLM 답에서 글만 꺼낸다 (OpenAI 호환). */
function parseChatReply(json) {
    const choice = json && Array.isArray(json.choices) ? json.choices[0] : null;
    let content = choice && choice.message ? choice.message.content : '';
    if (Array.isArray(content)) content = content.map(part => (part && typeof part.text === 'string' ? part.text : '')).join('');
    return String(content || '').replace(/<think>[\s\S]*?<\/think>/g, '').trim();
}

/** 소리로 읽을 글: 마크다운 · 코드 · 주소 · 그림 문자를 걷어 낸다. */
function speakable(text) {
    return String(text || '')
        .replace(/```[\s\S]*?```/g, ' (코드는 화면에서 보세요) ')
        .replace(/`([^`]*)`/g, '$1')
        .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
        .replace(/https?:\/\/\S+/g, ' ')
        .replace(/^\s{0,3}(#{1,6}|[-*+]|\d+\.)\s+/gm, '')
        .replace(/[*_~|>#]/g, '')
        .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, '')
        .replace(/[ \t]+/g, ' ').split('\n').map(line => line.trim()).filter(Boolean).join('\n');
}

/** 클라우드 음성 인식 요청 (multipart/form-data 를 직접 만든다). @returns {{ url, headers, body: Buffer } | { error }} */
function buildTranscriptionRequest(settings, wav, apiKey = '', boundary = `----hyperagent${Date.now().toString(16)}`) {
    const preset = STT_PRESETS[settings.cloudStt] || STT_PRESETS.groq;
    const url = settings.cloudSttUrl || preset.url;
    const model = settings.cloudSttModel || preset.model;
    if (!isHttpUrl(url)) return { error: '클라우드 음성 인식 주소가 올바르지 않습니다.' };
    if (!model) return { error: '클라우드 음성 인식 모델 이름을 적어 주세요.' };
    if (!apiKey) return { error: '클라우드 음성 인식은 본인 키가 필요합니다. 설정에 키를 넣거나 "PC 안에서"로 바꾸세요.' };
    const fields = { model, response_format: 'json', ...(settings.language && settings.language !== 'auto' ? { language: settings.language } : {}) };
    const parts = [];
    for (const [name, value] of Object.entries(fields)) parts.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`));
    parts.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="speech.wav"\r\nContent-Type: audio/wav\r\n\r\n`), wav, Buffer.from(`\r\n--${boundary}--\r\n`));
    return { url, headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': `multipart/form-data; boundary=${boundary}` }, body: Buffer.concat(parts) };
}

/**
 * 음성으로 넘긴 코딩 작업이 끝났을 때 음성 창이 보여 주고 읽어 줄 요약. run 은 엔진의 실행 기록(engineTrace.run).
 * LLM 을 다시 부르지 않고 실행 기록의 사실만 말한다: 끝난 모양, 걸린 시간, 바뀐 파일 수, 멈춘 까닭.
 * 반환: { text(화면), speech(읽을 말) } · 끝나지 않은 실행이면 null.
 */
function agentRunSummary(run) {
    if (!run || !['done', 'stopped', 'error'].includes(run.status)) return null;
    const secs = Math.max(1, Math.round(((run.endedAt || Date.now()) - (run.startedAt || Date.now())) / 1000));
    const took = rateLimit.waitText(secs);
    const files = Array.isArray(run.files) ? run.files.length : 0;
    const changed = files ? `파일 ${files}개를 바꿨습니다.` : '바꾼 파일은 없습니다.';
    const note = String(run.statusNote || '').replace(/\s+/g, ' ').trim().slice(0, 120);
    if (run.status === 'done') {
        const reply = String(run.reply || '').replace(/\s+/g, ' ').trim();
        return { text: `코딩 작업이 끝났습니다 (${took}). ${changed}${reply ? `\n${reply.slice(0, 300)}` : ''}`, speech: `코딩 작업이 끝났습니다. ${changed}` };
    }
    const head = run.status === 'stopped' ? '코딩 작업이 멈췄습니다' : '코딩 작업이 오류로 끝났습니다';
    return { text: `${head} (${took}). ${changed}${note ? `\n${note}` : ''}`, speech: `${head}. ${changed} 스튜디오에서 내용을 확인하세요.` };
}

/** Retry-After 머리말(초 또는 HTTP 날짜) → 기다릴 초, 기다릴 시간을 말로. 코딩 엔진과 같은 공용 모듈. */
const retryAfterSeconds = rateLimit.retryAfterHeaderSeconds;
const waitText = rateLimit.waitText;

/** Whisper 가 무음에서 지어내는 말(자막 문구 등)과 빈 결과를 거른다. */
function cleanTranscript(text) {
    const t = String(text || '').replace(/\[[^\]]*\]|\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim();
    if (!t || /^[.…。!?,\s]*$/.test(t)) return '';
    if (/^(시청해\s*주셔서\s*감사합니다|구독과\s*좋아요|thanks? for watching|thank you\.?|you)[.!\s]*$/i.test(t)) return '';
    return t;
}

module.exports = { LLM_PRESETS, STT_PRESETS, DEFAULTS, SYSTEM_PROMPT, FISH_DEFAULT_URL, FISH_CLOUD, GEMINI, buildGeminiKeyCheck, buildGeminiTranscription, buildGeminiChat, buildGeminiTts, parseGeminiOutput, geminiErrorText, normalizeSettings, isHttpUrl, isLanHttpUrl, buildFishTtsRequest, fishHealthUrl, trimHistory, buildChatRequest, parseChatReply, speakable, buildTranscriptionRequest, cleanTranscript, retryAfterSeconds, waitText, classifyLimit: rateLimit.classifyLimit, agentRunSummary };
