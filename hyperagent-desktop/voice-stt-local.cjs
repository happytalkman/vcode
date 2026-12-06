/**
 * PC 안에서 하는 음성 인식 (Whisper, transformers.js + onnxruntime).
 * 모델은 처음 쓸 때 한 번 내려받아 cacheDir 에 두고, 그 뒤로는 네트워크 없이 돈다. 소리는 밖으로 나가지 않는다.
 * 무거운 작업이라 작업 스레드(voice-stt-worker.cjs)에서 부른다.
 */
const MODELS = {
    // 이름: [저장소, 대략의 내려받기 크기(MB), 설명]
    tiny: ['onnx-community/whisper-tiny', 45, '가장 가볍고 빠르지만 한국어는 자주 틀립니다'],
    base: ['onnx-community/whisper-base', 80, '가볍고 쓸 만합니다 (기본값)'],
    small: ['onnx-community/whisper-small', 250, '더 정확하지만 느리고 메모리를 많이 씁니다']
};
const LANGUAGES = { ko: 'korean', en: 'english', ja: 'japanese', zh: 'chinese' };

let loaded = null;      // { key, asr }

/** 모델을 이미 받아 두었는지 (파일이 다 있는지만 본다). */
function isDownloaded(model, cacheDir) {
    const entry = MODELS[model] || MODELS.base;
    if (!cacheDir) return false;
    const dir = require('path').join(cacheDir, ...entry[0].split('/'));
    const need = ['config.json', 'generation_config.json', 'preprocessor_config.json', 'tokenizer.json', 'tokenizer_config.json', 'onnx/encoder_model_quantized.onnx', 'onnx/decoder_model_merged_quantized.onnx'];
    return need.every(f => { try { return require('fs').statSync(require('path').join(dir, f)).size > 0; } catch (e) { return false; } });
}

async function load({ model = 'base', cacheDir, onProgress } = {}) {
    const entry = MODELS[model] || MODELS.base;
    const key = `${entry[0]}|${cacheDir || ''}`;
    if (loaded && loaded.key === key) return loaded.asr;
    const tf = require('@huggingface/transformers');
    if (cacheDir) tf.env.cacheDir = cacheDir;
    tf.env.allowLocalModels = false;
    const asr = await tf.pipeline('automatic-speech-recognition', entry[0], {
        dtype: 'q8',
        progress_callback: (p) => { if (onProgress && p && p.status === 'progress' && p.total) onProgress({ file: p.file, loaded: p.loaded, total: p.total }); }
    });
    loaded = { key, asr };
    return asr;
}

/**
 * @param {Float32Array} samples 16kHz 모노
 * @returns {Promise<{ text: string, ms: number }>}
 */
async function transcribe(samples, options = {}) {
    const began = Date.now();
    const asr = await load(options);
    const language = LANGUAGES[options.language] || (options.language === 'auto' ? undefined : 'korean');
    const out = await asr(samples, { ...(language ? { language } : {}), task: 'transcribe', chunk_length_s: 30 });
    const text = String((Array.isArray(out) ? out[0] && out[0].text : out && out.text) || '').trim();
    return { text, ms: Date.now() - began };
}

module.exports = { MODELS, LANGUAGES, load, transcribe, isDownloaded };
