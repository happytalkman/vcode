/**
 * 음성 대화 어시스턴트: 메인 프로세스 쪽 (창, 설정 · 키 보관, 음성 인식, LLM 호출).
 *
 * 창(voice.html)은 마이크로 녹음한 소리(16kHz 모노)를 보내고, 여기서 글로 바꾼 뒤 LLM 의 답을 돌려준다.
 * 답을 소리로 읽는 것은 창이 한다 (Windows 에 설치된 음성, 네트워크 없음).
 * 키는 운영체제의 보호 저장소로 암호화해 둔다 (state 의 'secret:' 항목).
 */
const path = require('path');
const { Worker } = require('worker_threads');
const engine = require('./voice-engine.cjs');
const audio = require('./voice-audio.cjs');

const MAX_SECONDS = 60;

/** 창에서 온 소리 데이터를 Float32Array 로 읽는다 (ArrayBuffer · 바이트 배열 어느 쪽으로 와도 같은 값이 되게). */
function asFloat32(data) {
    if (data instanceof Float32Array) return data;
    if (data instanceof ArrayBuffer) return new Float32Array(data, 0, Math.floor(data.byteLength / 4));
    if (ArrayBuffer.isView(data)) { const copy = new Uint8Array(data.buffer, data.byteOffset, data.byteLength).slice(); return new Float32Array(copy.buffer, 0, Math.floor(copy.byteLength / 4)); }
    return new Float32Array(0);
}

// electron 은 넘겨받는다: 이 모듈을 맨 위에서 require('electron') 하면 Electron 없이(점검 · CI) 불러올 수 없다
function createVoice({ BrowserWindow, ipcMain, session, shell, clipboard = require('electron').clipboard, state, log, appDir, dataDir, icon, zoomFactor, parentWindow, putStudioPrompt, version }) {
    let win = null, worker = null, seq = 0;
    const waiting = new Map();      // id → resolve

    const settings = () => engine.normalizeSettings(state.get('voice', null));
    const key = (name) => { const v = state.get(`secret:voice.${name}`, ''); return typeof v === 'string' ? v : ''; };
    const modelDir = () => process.env.HYPERAGENT_VOICE_MODELS || path.join(dataDir, 'voice-models');
    const fromVoice = (e) => Boolean(win && !win.isDestroyed() && e.sender === win.webContents);
    const toWindow = (channel, payload) => { if (win && !win.isDestroyed()) win.webContents.send(channel, payload); };

    function stopWorker() {
        if (!worker) return;
        const w = worker; worker = null;
        for (const resolve of waiting.values()) resolve({ error: '음성 인식을 멈췄습니다.' });
        waiting.clear();
        w.terminate().catch(() => {});
    }
    function ensureWorker() {
        if (worker) return worker;
        worker = new Worker(path.join(appDir, 'voice-stt-worker.cjs'));
        worker.on('message', (msg) => {
            if (!msg) return;
            if (msg.type === 'progress') { toWindow('voice:progress', { file: msg.file, loaded: msg.loaded, total: msg.total }); return; }
            const resolve = waiting.get(msg.id);
            if (resolve) { waiting.delete(msg.id); resolve(msg.error ? { error: msg.error } : { text: msg.text, ms: msg.ms }); }
        });
        worker.on('error', (err) => { log(`voice: recognition worker failed: ${err && err.message}`); const w = worker; worker = null; for (const resolve of waiting.values()) resolve({ error: `음성 인식을 시작하지 못했습니다: ${err && err.message}` }); waiting.clear(); if (w) w.terminate().catch(() => {}); });
        return worker;
    }
    const prepareModel = (model) => new Promise((resolve) => {
        const id = ++seq;
        waiting.set(id, resolve);
        try { ensureWorker().postMessage({ type: 'load', id, model, cacheDir: modelDir() }); }
        catch (err) { waiting.delete(id); resolve({ error: `음성 인식 모델을 불러오지 못했습니다: ${err && err.message}` }); }
    });
    const localTranscribe = (samples, s) => new Promise((resolve) => {
        const id = ++seq;
        waiting.set(id, resolve);
        try { ensureWorker().postMessage({ type: 'transcribe', id, samples, model: s.localModel, language: s.language, cacheDir: modelDir() }); }
        catch (err) { waiting.delete(id); resolve({ error: `음성 인식을 시작하지 못했습니다: ${err && err.message}` }); }
    });

    async function request(url, init, timeoutMs) {
        const ctl = new AbortController();
        const timer = setTimeout(() => ctl.abort(), timeoutMs);
        try {
            const res = await fetch(url, { ...init, signal: ctl.signal });
            const text = await res.text();
            let json = null;
            try { json = JSON.parse(text); } catch (e) { /* JSON 이 아님 */ }
            // 기다릴 시간은 머리말이 없으면 본문의 "Retry after Ns" 에서도 읽는다 (Zero-Key 는 본문에만 적는다)
            const limit = res.ok ? { kind: '', waitSeconds: 0 } : engine.classifyLimit(res.status, res.headers.get('retry-after'), text);
            return { status: res.status, ok: res.ok, json, text, retryAfter: limit.waitSeconds, limit: limit.kind };
        } catch (err) {
            return { status: 0, ok: false, json: null, text: '', failure: err && err.name === 'AbortError' ? '응답이 너무 늦어 멈췄습니다.' : `연결하지 못했습니다 (${(err && err.cause && err.cause.code) || (err && err.message) || '알 수 없는 오류'}).` };
        } finally { clearTimeout(timer); }
    }
    const errorDetail = (res) => { const e = res.json && res.json.error; return String((e && (e.message || e)) || res.text || '').replace(/\s+/g, ' ').slice(0, 200); };

    async function cloudTranscribe(samples, s) {
        const req = engine.buildTranscriptionRequest(s, audio.encodeWav(samples), key('stt'));
        if (req.error) return { error: req.error };
        const began = Date.now();
        const res = await request(req.url, { method: 'POST', headers: req.headers, body: req.body }, 60000);
        if (res.failure) return { error: `클라우드 음성 인식: ${res.failure}` };
        if (!res.ok) return { error: res.status === 401 || res.status === 403 ? '클라우드 음성 인식: 키가 맞지 않습니다.' : `클라우드 음성 인식이 실패했습니다 (${res.status}). ${errorDetail(res)}` };
        return { text: String((res.json && res.json.text) || '').trim(), ms: Date.now() - began };
    }

    // ── Gemini (Google AI Studio 키): 받아쓰기 · 답 · 읽어 주기 ──
    // 주소는 점검에서만 가짜 서버로 바꾼다
    const geminiBase = () => process.env.HYPERAGENT_GEMINI_BASE || engine.GEMINI.base;
    async function geminiCall(kind, req, timeoutMs) {
        if (req.error) return { error: req.error };
        const began = Date.now();
        const res = await request(req.url, { method: req.body ? 'POST' : 'GET', headers: req.headers, body: req.body ? JSON.stringify(req.body) : undefined }, timeoutMs);
        if (res.failure) { log(`voice: gemini ${kind} unreachable: ${res.failure}`); return { error: `Gemini 에 ${res.failure}` }; }
        if (!res.ok) {
            const body = Array.isArray(res.json) ? res.json[0] : res.json;
            const e = body && body.error ? body.error : {};
            const reason = (Array.isArray(e.details) ? e.details : []).map(d => d && d.reason).filter(Boolean).join(',');
            // Google 의 설명(message)도 남긴다: 429 가 분당 한도인지, 요금제에 그 모델이 없는 것인지 로그로 가리기 위해 (키는 담기지 않는다)
            const why = String(e.message || '').replace(/\s+/g, ' ').slice(0, 200);
            log(`voice: gemini ${kind} answered ${res.status}${e.status || e.code ? ' ' + (e.status || e.code) : ''}${reason ? ' ' + reason : ''}${res.retryAfter ? ` retry-after ${res.retryAfter}s` : ''}${why ? ': ' + why : ''}`);
            return { error: engine.geminiErrorText(res.status, res.json, res.retryAfter), status: res.status, retryAfter: res.retryAfter };
        }
        return { json: res.json, ms: Date.now() - began };
    }
    async function geminiTranscribe(samples, s) {
        const r = await geminiCall('stt', engine.buildGeminiTranscription(s, audio.encodeWav(samples), key('gemini'), geminiBase()), 60000);
        if (r.error) return r;
        return { text: engine.parseGeminiOutput(r.json).text, ms: r.ms };
    }
    async function geminiChat(history, s) {
        const r = await geminiCall('chat', engine.buildGeminiChat(s, history, key('gemini'), geminiBase()), 90000);
        if (r.error) return r;
        const reply = engine.parseGeminiOutput(r.json).text;
        if (!reply) return { error: 'Gemini 가 빈 답을 보냈습니다.' };
        log(`voice: gemini chat ${s.geminiModel} replied in ${r.ms}ms`);
        return { reply, speech: engine.speakable(reply) };
    }
    async function geminiSpeak(text) {
        const s = settings();
        const r = await geminiCall('tts', engine.buildGeminiTts(s, text, key('gemini'), geminiBase()), 120000);
        if (r.error) return r;
        const out = engine.parseGeminiOutput(r.json);
        let buf = out.audio ? Buffer.from(out.audio, 'base64') : Buffer.alloc(0);
        // WAV 를 청했지만 머리말 없는 PCM(audio/l16, 24kHz 모노)으로 오면 WAV 머리말을 붙인다
        if (buf.length && buf.toString('ascii', 0, 4) !== 'RIFF') { const pcm = new Int16Array(buf.buffer, buf.byteOffset, Math.floor(buf.length / 2)); const f = new Float32Array(pcm.length); for (let i = 0; i < pcm.length; i++) f[i] = pcm[i] / 32768; buf = audio.encodeWav(f, 24000); }
        if (buf.length < 44) return { error: 'Gemini 가 소리를 보내지 않았습니다.' };
        log(`voice: gemini tts ${s.geminiTtsModel} ${String(text).length} chars in ${r.ms}ms`);
        return { audio: buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), ms: r.ms };
    }
    async function geminiCheck() {
        const r = await geminiCall('key', engine.buildGeminiKeyCheck(key('gemini'), geminiBase()), 10000);
        if (r.error) return r;
        const names = (r.json && Array.isArray(r.json.models) ? r.json.models : []).map(m => String(m && m.name || '').replace(/^models\//, ''));
        const s = settings();
        const missing = [s.geminiModel, s.geminiTtsModel].filter(m => names.length && !names.includes(m));
        return { ok: true, ms: r.ms, models: names.length, missing };
    }

    /**
     * 처음부터 끝까지 시험 (마이크 없이): ① 키 확인 → ② 시험 문장을 TTS 로 소리 내기 → ③ 그 소리를 Gemini 가 받아쓰기
     * → ④ 받아쓴 말에 Gemini 가 답하기 → ⑤ 답을 TTS 로 읽기. 단계마다 걸린 시간과 결과를 돌려준다.
     */
    async function geminiTest() {
        const s = settings(), steps = [];
        const step = (name, r, detail) => { steps.push({ name, ok: !r.error, ms: r.ms || 0, detail: r.error || detail || '' }); return !r.error; };
        const sentence = s.language === 'en' ? 'Hello, this is a test. What is the weather like today?' : '안녕하세요, 시험입니다. 오늘 날씨 어때요?';
        const k = await geminiCheck();
        if (!step('키 확인', k, k.ok ? `모델 ${k.models}개${k.missing && k.missing.length ? ` · 이 키로 보이지 않는 모델: ${k.missing.join(', ')}` : ''}` : '')) return { steps };
        const said = await geminiSpeak(sentence);
        if (!step('시험 문장 소리 내기 (TTS)', said, `"${sentence}"`)) return { steps };
        let samples;
        try { samples = audio.decodeWav(Buffer.from(said.audio)).samples; } catch (err) { step('받아쓰기 (STT)', { error: `TTS 소리를 읽지 못했습니다: ${err.message}` }); return { steps }; }
        const heard = await geminiTranscribe(samples, s);
        const heardText = heard.error ? '' : engine.cleanTranscript(heard.text);
        if (!step('받아쓰기 (STT)', heard.error ? heard : heardText ? heard : { error: '받아쓴 글이 비었습니다.' }, `"${heardText}"`)) return { steps };
        const began = Date.now();
        const reply = await geminiChat([{ role: 'user', content: heardText }], s);
        if (!step('답 만들기 (LLM)', reply.error ? reply : { ms: Date.now() - began }, reply.reply ? `"${reply.reply.slice(0, 120)}"` : '')) return { steps };
        const spoken = await geminiSpeak(reply.speech || reply.reply);
        if (!step('답 읽기 (TTS)', spoken, s.geminiVoice)) return { steps };
        log(`voice: gemini test passed (${steps.map(x => x.ms).join('/')}ms)`);
        return { ok: true, steps, heard: heardText, reply: reply.reply, audio: spoken.audio };
    }

    async function transcribe(buffer) {
        const s = settings();
        const samples = asFloat32(buffer);
        if (!samples.length) return { text: '' };
        if (samples.length > audio.TARGET_RATE * MAX_SECONDS) return { error: `한 번에 ${MAX_SECONDS}초까지만 인식합니다.` };
        const level = audio.loudness(samples);
        if (level.peak < 0.01) return { text: '', quiet: true };      // 거의 무음: 인식에 넘기면 없는 말을 지어낸다
        const res = s.stt === 'gemini' ? await geminiTranscribe(samples, s) : s.stt === 'cloud' ? await cloudTranscribe(samples, s) : await localTranscribe(samples, s);
        if (res.error) { log(`voice: recognition failed (${s.stt}): ${res.error}`); return res; }
        log(`voice: recognized ${(samples.length / audio.TARGET_RATE).toFixed(1)}s in ${res.ms}ms (${s.stt}${s.stt === 'local' ? ' ' + s.localModel : s.stt === 'gemini' ? ' ' + s.geminiModel : ''})`);
        return { text: engine.cleanTranscript(res.text), ms: res.ms };
    }

    async function chat(history) {
        const s = settings();
        if (s.llm === 'gemini') return geminiChat(Array.isArray(history) ? history.slice(-40) : [], s);
        const req = engine.buildChatRequest(s, Array.isArray(history) ? history.slice(-40) : [], key('llm'));
        if (req.error) return { error: req.error };
        const began = Date.now();
        const res = await request(req.url, { method: 'POST', headers: req.headers, body: JSON.stringify(req.body) }, 90000);
        if (res.failure) return { error: s.llm === 'ollama' ? `Ollama 에 ${res.failure} Ollama 가 켜져 있는지 확인하세요.` : `LLM 에 ${res.failure}` };
        if (!res.ok) {
            log(`voice: llm ${s.llm} answered ${res.status}`);
            // 402 라도 무료 간격 제한이 아니면 결제 필요다: 기다려도 풀리지 않으니 기다리라고 하지 않는다
            if (res.limit === 'payment') return { error: `LLM 이 결제가 필요하다고 답했습니다 (402). 키의 크레딧을 확인하거나 설정에서 다른 LLM 으로 바꾸세요. ${errorDetail(res)}`.trim() };
            if (res.status === 402 || res.status === 429) {
                const wait = res.retryAfter ? ` ${engine.waitText(res.retryAfter)} 뒤에 다시 할 수 있습니다.` : ' 잠시 뒤 다시 하세요.';
                if (s.llm !== 'zero-key') return { error: '요청 한도에 걸렸습니다.' + wait, retryAfter: res.retryAfter };
                // 이 PC 에 Ollama 가 켜져 있고 모델이 있으면, 기다리는 대신 바로 바꿔 쓸 수 있게 창에 제안한다 (바꾸는 것은 사용자가 누를 때만)
                const local = await ollamaModels();
                const offer = local.models.length ? { llm: 'ollama', llmModel: local.models[0] } : null;
                return { error: '무료 한도에 걸렸습니다 (요청 사이 간격 또는 하루 횟수).' + wait + (offer ? ` 이 PC 의 Ollama(${offer.llmModel})로 바꾸면 기다리지 않아도 됩니다.` : ' 자주 쓰려면 설정에서 Ollama 로 바꾸세요.'), retryAfter: res.retryAfter, offer };
            }
            if (res.status === 401 || res.status === 403) return { error: 'LLM 키가 맞지 않습니다.' };
            return { error: `LLM 이 답하지 못했습니다 (${res.status}). ${errorDetail(res)}` };
        }
        const reply = engine.parseChatReply(res.json);
        if (!reply) return { error: 'LLM 이 빈 답을 보냈습니다.' };
        log(`voice: llm ${s.llm} replied in ${Date.now() - began}ms`);
        return { reply, speech: engine.speakable(reply) };
    }

    /** Fish 음성 서버에 읽어 달라고 해 WAV 를 받는다. 창은 받은 소리를 그대로 튼다. 실패하면 창이 Windows 음성으로 읽는다. */
    // 클라우드 주소는 점검에서만 가짜 서버로 바꾼다
    const fishCloudUrl = () => process.env.HYPERAGENT_FISH_CLOUD_URL || engine.FISH_CLOUD.url;
    async function fishSpeak(text) {
        const s = settings();
        const cloud = s.tts === 'fish-cloud';
        const who = cloud ? 'Fish Audio 클라우드' : 'Fish 음성 서버';
        const req = engine.buildFishTtsRequest(s, text, key(cloud ? 'fishCloud' : 'fish'), fishCloudUrl());
        if (req.error) return { error: req.error };
        const ctl = new AbortController();
        const timer = setTimeout(() => ctl.abort(), 120000);      // GPU 에서도 긴 답은 수십 초 걸린다
        const began = Date.now();
        try {
            const res = await fetch(req.url, { method: 'POST', headers: req.headers, body: JSON.stringify(req.body), signal: ctl.signal });
            const buf = Buffer.from(await res.arrayBuffer());
            if (!res.ok) {
                // 거절 이유(서버의 message)를 함께 남긴다: 403 이 키 권한 · 모델 · 요금제 중 무엇 때문인지 로그만으로 가리기 위해. 키는 남기지 않는다.
                let reason = ''; try { const j = JSON.parse(buf.toString('utf8')); reason = String(j.message || j.code || '').replace(/\s+/g, ' ').slice(0, 160); } catch (e) { /* JSON 이 아님 */ }
                log(`voice: fish tts${cloud ? ' (cloud ' + s.fishModel + ')' : ''} answered ${res.status}${reason ? ': ' + reason : ''}`);
                // 403 은 키가 틀린 것이 아니라 권한(scope)이 모자란 경우가 있다: 실제 키로 확인한 응답 "does not have the required scope for this endpoint"
                if (cloud && res.status === 403 && /scope/i.test(buf.toString('utf8'))) return { error: `이 Fish Audio 키에는 음성 합성(TTS) 권한이 없습니다. ${engine.FISH_CLOUD.keyPage} 에서 TTS 권한을 준 키를 새로 만들어 넣으세요.` };
                if (res.status === 401 || res.status === 403) return { error: cloud ? `Fish Audio 클라우드 키가 맞지 않습니다. ${engine.FISH_CLOUD.keyPage} 에서 키를 확인하세요.` : 'Fish 음성 서버의 키가 맞지 않습니다.' };
                if (cloud && res.status === 402) return { error: `Fish Audio 크레딧이 부족합니다. 무료(s3-pro-free) 모델로 바꾸거나 ${engine.FISH_CLOUD.billingPage} 에서 충전하세요.` };
                if (cloud && res.status === 429) return { error: 'Fish Audio 요청 한도에 걸렸습니다. 잠시 뒤 다시 하세요.' };
                return { error: `${who}가 읽지 못했습니다 (${res.status}). ${buf.toString('utf8').replace(/\s+/g, ' ').slice(0, 200)}` };
            }
            // WAV 머리말(RIFF....WAVE)이 아니면 틀 수 없다: 주소가 Fish 서버가 아닌 경우 등
            if (buf.length < 44 || buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WAVE') return { error: `${who}가 WAV 소리를 보내지 않았습니다. 주소를 확인하세요.` };
            log(`voice: fish tts${cloud ? ' (cloud ' + s.fishModel + ')' : ''} ${req.body.text.length} chars in ${Date.now() - began}ms`);
            return { audio: buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), ms: Date.now() - began };
        } catch (err) {
            const why = err && err.name === 'AbortError' ? '응답이 너무 늦어 멈췄습니다.' : `연결하지 못했습니다 (${(err && err.cause && err.cause.code) || (err && err.message) || '알 수 없는 오류'}).`;
            log(`voice: fish tts unavailable: ${why}`);      // Windows 음성으로 대신 읽는 회복 가능한 상황이라 failed 로 남기지 않는다
            return { error: cloud ? `Fish Audio 클라우드에 ${why} 인터넷 연결을 확인하세요.` : `Fish 음성 서버에 ${why} 서버가 켜져 있는지 확인하세요.` };
        } finally { clearTimeout(timer); }
    }
    async function fishCheck() {
        // 클라우드에는 상태 확인 주소가 없어 짧은 낱말 하나를 읽혀 본다 (키 · 크레딧 · 목소리 ID 를 한 번에 확인)
        if (settings().tts === 'fish-cloud') { const r = await fishSpeak('안녕하세요.'); return r.error ? { error: r.error } : { ok: true, ms: r.ms }; }
        const url = engine.fishHealthUrl(settings());
        if (!url) return { error: 'Fish 음성 서버 주소가 올바르지 않습니다.' };
        const began = Date.now();
        const res = await request(url, { method: 'GET', headers: key('fish') ? { Authorization: `Bearer ${key('fish')}` } : {} }, 5000);
        if (res.failure) return { error: `Fish 음성 서버에 ${res.failure}` };
        if (res.status === 401 || res.status === 403) return { error: 'Fish 음성 서버의 키가 맞지 않습니다.' };
        if (!res.ok || !res.json || res.json.status !== 'ok') return { error: `Fish 음성 서버가 아닌 것 같습니다 (${res.status}).` };
        return { ok: true, ms: Date.now() - began };
    }

    async function ollamaModels() {
        const res = await request('http://127.0.0.1:11434/api/tags', { method: 'GET' }, 4000);
        if (!res.ok || !res.json || !Array.isArray(res.json.models)) return { models: [], error: res.failure ? 'Ollama 가 켜져 있지 않습니다.' : 'Ollama 의 모델 목록을 읽지 못했습니다.' };
        return { models: res.json.models.map(m => String(m && m.name || '')).filter(Boolean).slice(0, 100) };
    }

    const publicState = () => ({
        version, settings: settings(), hasLlmKey: Boolean(key('llm')), hasSttKey: Boolean(key('stt')), hasFishKey: Boolean(key('fish')), hasFishCloudKey: Boolean(key('fishCloud')), hasGeminiKey: Boolean(key('gemini')), gemini: { keyPage: engine.GEMINI.keyPage, models: engine.GEMINI.models, ttsModels: engine.GEMINI.ttsModels, voices: engine.GEMINI.voices }, fishDefaultUrl: engine.FISH_DEFAULT_URL, fishCloud: engine.FISH_CLOUD,
        llmPresets: Object.fromEntries(Object.entries(engine.LLM_PRESETS).map(([k, v]) => [k, { label: v.label, note: v.note, needsKey: v.needsKey, url: v.url, model: v.model }])),
        sttPresets: Object.fromEntries(Object.entries(engine.STT_PRESETS).map(([k, v]) => [k, { label: v.label, url: v.url, model: v.model }])),
        localModels: Object.fromEntries(Object.entries(require('./voice-stt-local.cjs').MODELS).map(([k, v]) => [k, { mb: v[1], note: v[2] }]))
    });

    ipcMain.handle('voice:init', (e) => (fromVoice(e) ? publicState() : null));
    ipcMain.handle('voice:save', (e, next, keys) => {
        if (!fromVoice(e)) return null;
        const before = settings();
        state.set('voice', engine.normalizeSettings({ ...before, ...(next && typeof next === 'object' ? next : {}) }));
        for (const name of ['llm', 'stt', 'fish', 'fishCloud', 'gemini']) { const v = keys && keys[name]; if (typeof v === 'string') state.set(`secret:voice.${name}`, v.trim().slice(0, 400)); }
        const after = settings();
        if (after.stt !== 'local' || after.localModel !== before.localModel) stopWorker();      // 모델을 바꾸면 앞의 것은 메모리에서 내린다
        return publicState();
    });
    ipcMain.handle('voice:transcribe', (e, buffer) => (fromVoice(e) ? transcribe(buffer) : { error: '허용되지 않은 요청입니다.' }));
    ipcMain.handle('voice:chat', (e, history) => (fromVoice(e) ? chat(history) : { error: '허용되지 않은 요청입니다.' }));
    ipcMain.handle('voice:ollama-models', (e) => (fromVoice(e) ? ollamaModels() : { models: [] }));
    // 스튜디오로 넘긴 뒤 시작된 코딩 작업이 끝나면 음성 창에 결과를 알린다 (agentRunEnded). 넘긴 지 30분이 지나면 기다리지 않는다.
    let handedAt = 0;
    ipcMain.handle('voice:studio', async (e, text) => {
        if (!fromVoice(e)) return false;
        const ok = await putStudioPrompt(text);
        if (ok) handedAt = Date.now();
        return ok;
    });
    /** main.cjs 가 에이전트 실행이 끝날 때 부른다. 음성에서 넘긴 뒤 시작한 실행일 때만 한 번 알린다. */
    function agentRunEnded(run) {
        if (handedAt && Date.now() - handedAt > 30 * 60 * 1000) handedAt = 0;
        if (!handedAt || !run || !(run.startedAt >= handedAt)) return false;
        const summary = engine.agentRunSummary(run);
        if (!summary) return false;
        handedAt = 0;
        toWindow('voice:agent-done', summary);
        log(`voice: told the window the coding run ended (${run.status})`);
        return true;
    }
    ipcMain.handle('voice:fish-speak', (e, text) => (fromVoice(e) ? fishSpeak(text) : { error: '허용되지 않은 요청입니다.' }));
    ipcMain.handle('voice:fish-check', (e) => (fromVoice(e) ? fishCheck() : { error: '허용되지 않은 요청입니다.' }));
    ipcMain.handle('voice:gemini-speak', (e, text) => (fromVoice(e) ? geminiSpeak(text) : { error: '허용되지 않은 요청입니다.' }));
    ipcMain.handle('voice:gemini-test', (e) => (fromVoice(e) ? geminiTest() : { error: '허용되지 않은 요청입니다.' }));
    ipcMain.handle('voice:gemini-check', (e) => (fromVoice(e) ? geminiCheck() : { error: '허용되지 않은 요청입니다.' }));
    // 키 붙여넣기: 창은 sandbox 라 클립보드를 직접 못 읽는다. 키처럼 보이는 한 줄만 돌려준다.
    ipcMain.handle('voice:paste', (e) => { if (!fromVoice(e)) return ''; const t = String(clipboard.readText() || '').trim(); return /^\S{10,400}$/.test(t) ? t : ''; });
    // 저장된 키 지우기 (gemini · fishCloud 등)
    ipcMain.handle('voice:forget-key', (e, name) => { if (!fromVoice(e) || !['llm', 'stt', 'fish', 'fishCloud', 'gemini'].includes(name)) return null; state.set(`secret:voice.${name}`, ''); log(`voice: ${name} key removed`); return publicState(); });
    const stt = require('./voice-stt-local.cjs');
    ipcMain.handle('voice:model-status', (e, model) => (fromVoice(e) ? { downloaded: stt.isDownloaded(stt.MODELS[model] ? model : settings().localModel, modelDir()) } : null));
    ipcMain.handle('voice:prepare-model', async (e, model) => {
        if (!fromVoice(e)) return { error: '허용되지 않은 요청입니다.' };
        const name = stt.MODELS[model] ? model : settings().localModel;
        const res = await prepareModel(name);
        log(res.error ? `voice: model ${name} not ready: ${res.error}` : `voice: model ${name} ready in ${res.ms}ms`);
        return res.error ? { error: res.error } : { ok: true, ms: res.ms, downloaded: stt.isDownloaded(name, modelDir()) };
    });
    // LLM 연결 시험: 저장된 설정으로 짧은 질문 하나를 보낸다
    ipcMain.handle('voice:test-llm', async (e) => {
        if (!fromVoice(e)) return { error: '허용되지 않은 요청입니다.' };
        const began = Date.now();
        const res = await chat([{ role: 'user', content: '연결 시험입니다. "잘 들립니다" 한 마디로만 답하세요.' }]);
        return res.error ? res : { ok: true, reply: res.reply, ms: Date.now() - began };
    });

    // 마이크는 음성 대화 창에만 내준다 (스튜디오 · 패널 · 작업대에는 주지 않는다). 다른 권한 요청은 지금까지처럼 둔다.
    session.defaultSession.setPermissionRequestHandler((contents, permission, callback) => {
        if (permission === 'media') { const ok = Boolean(win && !win.isDestroyed() && contents === win.webContents); if (!ok) log('voice: microphone request from another view denied'); callback(ok); return; }
        callback(true);
    });

    function show() {
        if (win && !win.isDestroyed()) { if (win.isMinimized()) win.restore(); win.focus(); return; }
        const parent = parentWindow();
        win = new BrowserWindow({
            width: Math.round(440 * zoomFactor()), height: Math.round(680 * zoomFactor()), minWidth: 360, minHeight: 480,
            title: '음성 대화 — HyperAgent Studio', backgroundColor: '#0f172b', autoHideMenuBar: true, parent: parent || undefined, modal: false, icon: icon(),
            webPreferences: { preload: path.join(appDir, 'preload-voice.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true }
        });
        win.setMenuBarVisibility(false);
        win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
        win.webContents.on('will-navigate', (e) => e.preventDefault());
        win.on('closed', () => { win = null; stopWorker(); log('voice: window closed'); });
        win.loadFile(path.join(appDir, 'voice.html'));
        log('voice: window opened');
    }

    return { show, transcribe, chat, fishSpeak, fishCheck, geminiSpeak, geminiCheck, agentRunEnded, get window() { return win; }, dispose: stopWorker };
}

module.exports = { createVoice, asFloat32 };
