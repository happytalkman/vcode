/**
 * 음성 대화 어시스턴트의 설정과 요청 만들기 (의존성 없음, 네트워크는 부르는 쪽에서).
 *
 * 흐름: 마이크 → 음성 인식(PC 안 Whisper 또는 본인 키의 클라우드) → 무료 LLM → 음성 답변(Windows 음성, 또는 사용자가 띄운 Fish 음성 서버).
 * LLM 과 클라우드 인식은 모두 OpenAI 호환 API 로 부른다.
 */

/** 답을 만드는 LLM. 모두 무료로 쓸 수 있는 길이다. */
const LLM_PRESETS = {
    'zero-key': { label: 'Zero-Key (키 없이, 클라우드)', url: 'https://text.pollinations.ai/openai', model: 'openai', needsKey: false, note: '키가 필요 없습니다. 무료 한도가 작아 답이 늦거나 거절될 수 있습니다 (요청 사이 간격, 하루 횟수 제한). 말한 내용이 외부 서비스로 나갑니다.' },
    ollama: { label: 'Ollama (이 PC 안, 무료)', url: 'http://127.0.0.1:11434/v1/chat/completions', model: '', needsKey: false, note: 'PC 에 설치한 Ollama 의 모델을 씁니다. 내용이 밖으로 나가지 않습니다.' },
    custom: { label: '직접 입력 (OpenAI 호환, 본인 키)', url: 'https://openrouter.ai/api/v1/chat/completions', model: '', needsKey: true, note: '본인 키로 쓰는 OpenAI 호환 주소입니다. 예: OpenRouter 의 무료(:free) 모델.' }
};

/** 클라우드 음성 인식 (OpenAI 호환 /audio/transcriptions). 키 없이 되는 곳은 확인하지 못해 모두 본인 키가 필요하다. */
const STT_PRESETS = {
    groq: { label: 'Groq (무료 요금제, 본인 키)', url: 'https://api.groq.com/openai/v1/audio/transcriptions', model: 'whisper-large-v3-turbo' },
    pollinations: { label: 'Pollinations (본인 키)', url: 'https://gen.pollinations.ai/v1/audio/transcriptions', model: 'openai/whisper-large-v3-turbo' },
    custom: { label: '직접 입력 (OpenAI 호환)', url: '', model: '' }
};

const DEFAULTS = {
    stt: 'local',                 // local | cloud
    localModel: 'base',           // tiny | base | small
    language: 'ko',               // ko | en | ja | zh | auto
    cloudStt: 'groq', cloudSttUrl: '', cloudSttModel: '',
    llm: 'zero-key', llmUrl: '', llmModel: '',
    speak: true, voiceName: '', rate: 1.05,
    tts: 'windows',               // windows: Windows 에 설치된 음성 | fish: 사용자가 띄운 fish-speech 서버 (앱은 모델을 담지 않는다) | fish-cloud: Fish Audio 클라우드 (본인 키)
    fishUrl: '', fishReference: '',
    fishModel: 's3-pro-free',     // Fish Audio 클라우드 모델: s3-pro-free (무료, 공정 사용 한도) | s3-pro (유료, 최신 권장)
    fishCloudVoice: '',           // Fish Audio 음성 라이브러리의 목소리 ID (비우면 기본 목소리)
    handsFree: false,             // 답을 다 읽으면 다시 듣기 시작
    target: 'chat'                // chat: 어시스턴트와 대화 | studio: 받아쓴 말을 스튜디오 입력창에 넣기
};
const CHOICES = { stt: ['local', 'cloud'], localModel: ['tiny', 'base', 'small'], language: ['ko', 'en', 'ja', 'zh', 'auto'], cloudStt: Object.keys(STT_PRESETS), llm: Object.keys(LLM_PRESETS), target: ['chat', 'studio'], tts: ['windows', 'fish', 'fish-cloud'], fishModel: ['s3-pro-free', 's3-pro'] };

/** 저장된 설정을 읽어 모르는 값은 기본값으로 돌린다 (키는 여기에 넣지 않는다). */
function normalizeSettings(saved) {
    const s = { ...DEFAULTS };
    const src = saved && typeof saved === 'object' ? saved : {};
    for (const key of Object.keys(DEFAULTS)) {
        const v = src[key];
        if (CHOICES[key]) { if (CHOICES[key].includes(v)) s[key] = v; }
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

/** Retry-After 머리말(초 또는 HTTP 날짜) → 기다릴 초. 모르면 0. */
function retryAfterSeconds(value, now = Date.now()) {
    const text = String(value || '').trim();
    if (!text) return 0;
    if (/^\d+$/.test(text)) return Math.min(86400, Number(text));
    const at = Date.parse(text);
    return Number.isFinite(at) ? Math.max(0, Math.min(86400, Math.ceil((at - now) / 1000))) : 0;
}

/** 기다릴 시간을 말로 ("45초", "3분", "2시간"). */
function waitText(seconds) {
    if (seconds < 90) return `${seconds}초`;
    if (seconds < 5400) return `${Math.round(seconds / 60)}분`;
    return `${Math.round(seconds / 3600)}시간`;
}

/** Whisper 가 무음에서 지어내는 말(자막 문구 등)과 빈 결과를 거른다. */
function cleanTranscript(text) {
    const t = String(text || '').replace(/\[[^\]]*\]|\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim();
    if (!t || /^[.…。!?,\s]*$/.test(t)) return '';
    if (/^(시청해\s*주셔서\s*감사합니다|구독과\s*좋아요|thanks? for watching|thank you\.?|you)[.!\s]*$/i.test(t)) return '';
    return t;
}

module.exports = { LLM_PRESETS, STT_PRESETS, DEFAULTS, SYSTEM_PROMPT, FISH_DEFAULT_URL, FISH_CLOUD, normalizeSettings, isHttpUrl, isLanHttpUrl, buildFishTtsRequest, fishHealthUrl, trimHistory, buildChatRequest, parseChatReply, speakable, buildTranscriptionRequest, cleanTranscript, retryAfterSeconds, waitText };
