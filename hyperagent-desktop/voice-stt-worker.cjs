/**
 * PC 안 음성 인식을 돌리는 작업 스레드 (voice-main.cjs 가 띄운다).
 * 모델을 한 번 불러 두고 요청을 차례로 처리한다. 창을 닫으면 띄운 쪽이 이 스레드를 끝내 메모리를 돌려준다.
 */
const { parentPort } = require('worker_threads');
const stt = require('./voice-stt-local.cjs');

let chain = Promise.resolve();
parentPort.on('message', (msg) => {
    if (!msg) return;
    if (msg.type === 'load') {      // 모델만 받아 두고 불러 둔다 (미리 받기)
        chain = chain.then(async () => {
            const began = Date.now();
            let lastSent = 0;
            try {
                await stt.load({ model: msg.model, cacheDir: msg.cacheDir, onProgress: (p) => { const now = Date.now(); if (now - lastSent < 300 && p.loaded < p.total) return; lastSent = now; parentPort.postMessage({ type: 'progress', id: msg.id, file: p.file, loaded: p.loaded, total: p.total }); } });
                parentPort.postMessage({ type: 'result', id: msg.id, text: '', ms: Date.now() - began });
            } catch (err) { parentPort.postMessage({ type: 'result', id: msg.id, error: String((err && err.message) || err).slice(0, 400) }); }
        });
        return;
    }
    if (msg.type !== 'transcribe') return;
    chain = chain.then(async () => {
        try {
            const samples = msg.samples instanceof Float32Array ? msg.samples : new Float32Array(msg.samples);
            let lastSent = 0;
            const result = await stt.transcribe(samples, {
                model: msg.model, language: msg.language, cacheDir: msg.cacheDir,
                onProgress: (p) => { const now = Date.now(); if (now - lastSent < 300 && p.loaded < p.total) return; lastSent = now; parentPort.postMessage({ type: 'progress', id: msg.id, file: p.file, loaded: p.loaded, total: p.total }); }
            });
            parentPort.postMessage({ type: 'result', id: msg.id, text: result.text, ms: result.ms });
        } catch (err) {
            parentPort.postMessage({ type: 'result', id: msg.id, error: String((err && err.message) || err).slice(0, 400) });
        }
    });
});
