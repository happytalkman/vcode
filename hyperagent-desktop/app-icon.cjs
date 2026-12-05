/**
 * 앱 아이콘(PNG)을 코드로 그린다: 어두운 둥근 사각형 위의 번개. 그림 파일 · 외부 도구 없이 만든다.
 * 창 · 작업 표시줄 아이콘으로 쓴다 (실행 파일 자체의 아이콘은 바꾸지 못한다).
 */
const zlib = require('zlib');

const CRC_TABLE = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(buf) { let c = 0xffffffff; for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
function chunk(type, data) {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body));
    return Buffer.concat([len, body, crc]);
}

// 번개 모양 (0..1 좌표)
const BOLT = [[0.60, 0.10], [0.26, 0.56], [0.47, 0.56], [0.38, 0.90], [0.75, 0.42], [0.53, 0.42]];
function inPolygon(x, y, poly) {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const [xi, yi] = poly[i], [xj, yj] = poly[j];
        if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
}
function inRoundedSquare(x, y, r) {
    const dx = Math.max(r - x, 0, x - (1 - r)), dy = Math.max(r - y, 0, y - (1 - r));
    return dx * dx + dy * dy <= r * r;
}

/** size×size RGBA 화소 (위에서 아래로, 한 화소 4바이트). 가장자리는 4×4 표본으로 부드럽게 한다. */
function renderRgba(size) {
    const raw = Buffer.alloc(size * 4 * size);
    const S = 4;
    for (let y = 0; y < size; y++) {
        const row = y * size * 4;
        for (let x = 0; x < size; x++) {
            let bg = 0, bolt = 0;
            for (let sy = 0; sy < S; sy++) for (let sx = 0; sx < S; sx++) {
                const px = (x + (sx + 0.5) / S) / size, py = (y + (sy + 0.5) / S) / size;
                if (inRoundedSquare(px, py, 0.2)) { bg++; if (inPolygon(px, py, BOLT)) bolt++; }
            }
            const n = S * S, a = bg / n, f = bg ? bolt / bg : 0;
            const shade = y / size;                                   // 위에서 아래로 살짝 어두워지는 바탕
            const base = [Math.round(22 - 8 * shade), Math.round(34 - 10 * shade), Math.round(66 - 20 * shade)];
            const gold = [255, Math.round(205 - 40 * shade), 60];
            const o = row + x * 4;
            raw[o] = Math.round(base[0] * (1 - f) + gold[0] * f);
            raw[o + 1] = Math.round(base[1] * (1 - f) + gold[1] * f);
            raw[o + 2] = Math.round(base[2] * (1 - f) + gold[2] * f);
            raw[o + 3] = Math.round(255 * a);
        }
    }
    return raw;
}

/** size×size RGBA PNG 버퍼. */
function makeIconPng(size = 256) {
    const rgba = renderRgba(size);
    const raw = Buffer.alloc((size * 4 + 1) * size);
    for (let y = 0; y < size; y++) { raw[y * (size * 4 + 1)] = 0; rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4); }
    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
    ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
    return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

/**
 * Windows 아이콘(.ico): 16 · 32 · 48 은 32비트 비트맵, 256 은 PNG 로 넣는다 (설치 프로그램 · 바로 가기용).
 */
function makeIconIco() {
    const images = [16, 32, 48].map(size => {
        const rgba = renderRgba(size);
        const header = Buffer.alloc(40);
        header.writeUInt32LE(40, 0); header.writeInt32LE(size, 4); header.writeInt32LE(size * 2, 8);   // 높이는 색 + 마스크라 두 배
        header.writeUInt16LE(1, 12); header.writeUInt16LE(32, 14); header.writeUInt32LE(size * size * 4, 20);
        const pixels = Buffer.alloc(size * size * 4);
        for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
            const src = (y * size + x) * 4, dst = ((size - 1 - y) * size + x) * 4;                    // 아래에서 위로, BGRA
            pixels[dst] = rgba[src + 2]; pixels[dst + 1] = rgba[src + 1]; pixels[dst + 2] = rgba[src]; pixels[dst + 3] = rgba[src + 3];
        }
        const mask = Buffer.alloc(Math.ceil(size / 32) * 4 * size);                                   // 투명도는 알파가 맡으므로 마스크는 0
        return { size, data: Buffer.concat([header, pixels, mask]) };
    });
    images.push({ size: 256, data: makeIconPng(256) });
    const dir = Buffer.alloc(6 + images.length * 16);
    dir.writeUInt16LE(0, 0); dir.writeUInt16LE(1, 2); dir.writeUInt16LE(images.length, 4);
    let offset = dir.length;
    images.forEach((img, i) => {
        const e = 6 + i * 16;
        dir[e] = img.size === 256 ? 0 : img.size; dir[e + 1] = img.size === 256 ? 0 : img.size;
        dir.writeUInt16LE(1, e + 4); dir.writeUInt16LE(32, e + 6);
        dir.writeUInt32LE(img.data.length, e + 8); dir.writeUInt32LE(offset, e + 12);
        offset += img.data.length;
    });
    return Buffer.concat([dir, ...images.map(img => img.data)]);
}

/** 24비트 BMP 로 포장한다 (투명도 없음). pixel(x, y) 는 [r, g, b] 를 돌려준다. */
function makeBmp(width, height, pixel) {
    const rowSize = Math.ceil((width * 3) / 4) * 4;
    const buf = Buffer.alloc(54 + rowSize * height);
    buf.write('BM', 0, 'ascii'); buf.writeUInt32LE(buf.length, 2); buf.writeUInt32LE(54, 10);
    buf.writeUInt32LE(40, 14); buf.writeInt32LE(width, 18); buf.writeInt32LE(height, 22);
    buf.writeUInt16LE(1, 26); buf.writeUInt16LE(24, 28); buf.writeUInt32LE(rowSize * height, 34);
    buf.writeInt32LE(3780, 38); buf.writeInt32LE(3780, 42);
    for (let y = 0; y < height; y++) {
        const row = 54 + (height - 1 - y) * rowSize;                 // 아래에서 위로
        for (let x = 0; x < width; x++) { const [r, g, b] = pixel(x, y); buf[row + x * 3] = b; buf[row + x * 3 + 1] = g; buf[row + x * 3 + 2] = r; }
    }
    return buf;
}

/**
 * 설치 마법사의 왼쪽 큰 그림 (기본 164×314, scale 배): 어두운 남색 바탕에 번개와 은은한 빛.
 */
function makeWizardImageBmp(scale = 1) {
    const w = 164 * scale, h = 314 * scale;
    const S = 3;
    const boltSize = w * 0.78, bx = (w - boltSize) / 2, by = h * 0.16;
    return makeBmp(w, h, (x, y) => {
        let acc = [0, 0, 0];
        for (let sy = 0; sy < S; sy++) for (let sx = 0; sx < S; sx++) {
            const px = x + (sx + 0.5) / S, py = y + (sy + 0.5) / S;
            const t = py / h;
            // 바탕: 위는 남색, 아래로 갈수록 어둡게 + 번개 뒤의 둥근 빛
            const dx = (px - w / 2) / w, dy = (py - (by + boltSize * 0.5)) / w;
            const glow = Math.max(0, 1 - Math.sqrt(dx * dx + dy * dy) / 0.62);
            let c = [16 + 26 * (1 - t) + 30 * glow * glow, 24 + 34 * (1 - t) + 38 * glow * glow, 48 + 62 * (1 - t) + 60 * glow * glow];
            // 아래쪽의 가는 사선 무늬
            if (t > 0.72 && Math.floor((px + py) / (7 * scale)) % 2 === 0) c = c.map(v => v + 5);
            const ux = (px - bx) / boltSize, uy = (py - by) / boltSize;
            if (ux >= 0 && ux <= 1 && uy >= 0 && uy <= 1 && inPolygon(ux, uy, BOLT)) c = [255, 205 - 40 * uy, 60];
            acc = acc.map((v, i) => v + c[i]);
        }
        return acc.map(v => Math.max(0, Math.min(255, Math.round(v / (S * S)))));
    });
}

/** 설치 마법사 오른쪽 위의 작은 그림 (기본 55×55, scale 배): 흰 바탕 위의 앱 아이콘. */
function makeWizardSmallImageBmp(scale = 1) {
    const size = 55 * scale;
    const rgba = renderRgba(size);
    return makeBmp(size, size, (x, y) => {
        const o = (y * size + x) * 4, a = rgba[o + 3] / 255;
        return [0, 1, 2].map(i => Math.round(rgba[o + i] * a + 255 * (1 - a)));
    });
}

module.exports = { makeIconPng, makeIconIco, makeBmp, makeWizardImageBmp, makeWizardSmallImageBmp, renderRgba, crc32 };
