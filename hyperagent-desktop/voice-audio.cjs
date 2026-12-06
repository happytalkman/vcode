/**
 * 음성 대화용 소리 다루기 (의존성 없음): 16비트 PCM WAV 읽기 · 쓰기, 16kHz 모노로 맞추기, 소리 크기 재기.
 * 음성 인식(Whisper)은 16kHz 모노 Float32 를 받고, 클라우드 인식에는 WAV 파일로 보낸다.
 */

const TARGET_RATE = 16000;

/** 여러 채널 · 임의 표본율의 Float32 를 16kHz 모노로 바꾼다 (선형 보간). */
function toMono16k(samples, sampleRate, channels = 1) {
    const frames = Math.floor(samples.length / channels);
    let mono = samples;
    if (channels > 1) {
        mono = new Float32Array(frames);
        for (let i = 0; i < frames; i++) { let sum = 0; for (let c = 0; c < channels; c++) sum += samples[i * channels + c]; mono[i] = sum / channels; }
    }
    if (sampleRate === TARGET_RATE) return mono instanceof Float32Array ? mono : Float32Array.from(mono);
    const ratio = sampleRate / TARGET_RATE;
    const out = new Float32Array(Math.max(0, Math.floor(frames / ratio)));
    for (let i = 0; i < out.length; i++) {
        const pos = i * ratio, left = Math.floor(pos), right = Math.min(left + 1, frames - 1), frac = pos - left;
        out[i] = mono[left] * (1 - frac) + mono[right] * frac;
    }
    return out;
}

/** 16비트 PCM WAV(Buffer) → { samples: Float32Array(16kHz 모노), sampleRate, channels, seconds }. 다른 형식이면 오류. */
function decodeWav(buffer) {
    const buf = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);
    if (buf.length < 44 || buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WAVE') throw new Error('WAV 파일이 아닙니다.');
    let offset = 12, fmt = null, data = null;
    while (offset + 8 <= buf.length) {
        const id = buf.toString('ascii', offset, offset + 4), size = buf.readUInt32LE(offset + 4), start = offset + 8;
        if (id === 'fmt ') fmt = { format: buf.readUInt16LE(start), channels: buf.readUInt16LE(start + 2), sampleRate: buf.readUInt32LE(start + 4), bits: buf.readUInt16LE(start + 14) };
        else if (id === 'data') { data = buf.subarray(start, Math.min(start + size, buf.length)); break; }
        offset = start + size + (size % 2);
    }
    if (!fmt || !data) throw new Error('WAV 의 형식 정보나 소리 데이터가 없습니다.');
    if (fmt.format !== 1 || fmt.bits !== 16) throw new Error(`16비트 PCM WAV 만 읽을 수 있습니다 (형식 ${fmt.format}, ${fmt.bits}비트).`);
    const count = Math.floor(data.length / 2);
    const raw = new Float32Array(count);
    for (let i = 0; i < count; i++) raw[i] = data.readInt16LE(i * 2) / 32768;
    const samples = toMono16k(raw, fmt.sampleRate, fmt.channels);
    return { samples, sampleRate: fmt.sampleRate, channels: fmt.channels, seconds: samples.length / TARGET_RATE };
}

/** 16kHz 모노 Float32 → 16비트 PCM WAV(Buffer). */
function encodeWav(samples, sampleRate = TARGET_RATE) {
    const buf = Buffer.alloc(44 + samples.length * 2);
    buf.write('RIFF', 0, 'ascii'); buf.writeUInt32LE(36 + samples.length * 2, 4); buf.write('WAVE', 8, 'ascii');
    buf.write('fmt ', 12, 'ascii'); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22);
    buf.writeUInt32LE(sampleRate, 24); buf.writeUInt32LE(sampleRate * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34);
    buf.write('data', 36, 'ascii'); buf.writeUInt32LE(samples.length * 2, 40);
    for (let i = 0; i < samples.length; i++) buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, samples[i])) * 32767), 44 + i * 2);
    return buf;
}

/** 소리 크기(RMS, 0~1)와 가장 큰 값. 거의 무음인 녹음을 인식에 넘기지 않으려고 쓴다. */
function loudness(samples) {
    let sum = 0, peak = 0;
    for (let i = 0; i < samples.length; i++) { const v = Math.abs(samples[i]); sum += v * v; if (v > peak) peak = v; }
    return { rms: samples.length ? Math.sqrt(sum / samples.length) : 0, peak };
}

module.exports = { TARGET_RATE, toMono16k, decodeWav, encodeWav, loudness };
