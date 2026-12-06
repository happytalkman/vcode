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

function createVoice({ BrowserWindow, ipcMain, session, shell, state, log, appDir, dataDir, icon, zoomFactor, parentWindow, putStudioPrompt, version }) {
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
            return { status: res.status, ok: res.ok, json, text };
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

    async function transcribe(buffer) {
        const s = settings();
        const samples = asFloat32(buffer);
        if (!samples.length) return { text: '' };
        if (samples.length > audio.TARGET_RATE * MAX_SECONDS) return { error: `한 번에 ${MAX_SECONDS}초까지만 인식합니다.` };
        const level = audio.loudness(samples);
        if (level.peak < 0.01) return { text: '', quiet: true };      // 거의 무음: 인식에 넘기면 없는 말을 지어낸다
        const res = s.stt === 'cloud' ? await cloudTranscribe(samples, s) : await localTranscribe(samples, s);
        if (res.error) { log(`voice: recognition failed (${s.stt}): ${res.error}`); return res; }
        log(`voice: recognized ${(samples.length / audio.TARGET_RATE).toFixed(1)}s in ${res.ms}ms (${s.stt}${s.stt === 'local' ? ' ' + s.localModel : ''})`);
        return { text: engine.cleanTranscript(res.text), ms: res.ms };
    }

    async function chat(history) {
        const s = settings();
        const req = engine.buildChatRequest(s, Array.isArray(history) ? history.slice(-40) : [], key('llm'));
        if (req.error) return { error: req.error };
        const began = Date.now();
        const res = await request(req.url, { method: 'POST', headers: req.headers, body: JSON.stringify(req.body) }, 90000);
        if (res.failure) return { error: s.llm === 'ollama' ? `Ollama 에 ${res.failure} Ollama 가 켜져 있는지 확인하세요.` : `LLM 에 ${res.failure}` };
        if (!res.ok) {
            log(`voice: llm ${s.llm} answered ${res.status}`);
            if (s.llm === 'zero-key' && (res.status === 402 || res.status === 429)) return { error: '무료 한도에 걸렸습니다 (요청 사이 간격 또는 하루 횟수). 잠시 뒤 다시 하거나, 설정에서 Ollama 로 바꾸세요.' };
            if (res.status === 401 || res.status === 403) return { error: 'LLM 키가 맞지 않습니다.' };
            return { error: `LLM 이 답하지 못했습니다 (${res.status}). ${errorDetail(res)}` };
        }
        const reply = engine.parseChatReply(res.json);
        if (!reply) return { error: 'LLM 이 빈 답을 보냈습니다.' };
        log(`voice: llm ${s.llm} replied in ${Date.now() - began}ms`);
        return { reply, speech: engine.speakable(reply) };
    }

    async function ollamaModels() {
        const res = await request('http://127.0.0.1:11434/api/tags', { method: 'GET' }, 4000);
        if (!res.ok || !res.json || !Array.isArray(res.json.models)) return { models: [], error: res.failure ? 'Ollama 가 켜져 있지 않습니다.' : 'Ollama 의 모델 목록을 읽지 못했습니다.' };
        return { models: res.json.models.map(m => String(m && m.name || '')).filter(Boolean).slice(0, 100) };
    }

    const publicState = () => ({
        version, settings: settings(), hasLlmKey: Boolean(key('llm')), hasSttKey: Boolean(key('stt')),
        llmPresets: Object.fromEntries(Object.entries(engine.LLM_PRESETS).map(([k, v]) => [k, { label: v.label, note: v.note, needsKey: v.needsKey, url: v.url, model: v.model }])),
        sttPresets: Object.fromEntries(Object.entries(engine.STT_PRESETS).map(([k, v]) => [k, { label: v.label, url: v.url, model: v.model }])),
        localModels: Object.fromEntries(Object.entries(require('./voice-stt-local.cjs').MODELS).map(([k, v]) => [k, { mb: v[1], note: v[2] }]))
    });

    ipcMain.handle('voice:init', (e) => (fromVoice(e) ? publicState() : null));
    ipcMain.handle('voice:save', (e, next, keys) => {
        if (!fromVoice(e)) return null;
        const before = settings();
        state.set('voice', engine.normalizeSettings({ ...before, ...(next && typeof next === 'object' ? next : {}) }));
        for (const name of ['llm', 'stt']) { const v = keys && keys[name]; if (typeof v === 'string') state.set(`secret:voice.${name}`, v.trim().slice(0, 400)); }
        const after = settings();
        if (after.stt !== 'local' || after.localModel !== before.localModel) stopWorker();      // 모델을 바꾸면 앞의 것은 메모리에서 내린다
        return publicState();
    });
    ipcMain.handle('voice:transcribe', (e, buffer) => (fromVoice(e) ? transcribe(buffer) : { error: '허용되지 않은 요청입니다.' }));
    ipcMain.handle('voice:chat', (e, history) => (fromVoice(e) ? chat(history) : { error: '허용되지 않은 요청입니다.' }));
    ipcMain.handle('voice:ollama-models', (e) => (fromVoice(e) ? ollamaModels() : { models: [] }));
    ipcMain.handle('voice:studio', (e, text) => (fromVoice(e) ? putStudioPrompt(text) : false));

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

    return { show, transcribe, chat, get window() { return win; }, dispose: stopWorker };
}

module.exports = { createVoice, asFloat32 };
