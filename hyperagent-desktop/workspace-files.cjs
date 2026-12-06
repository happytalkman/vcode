/**
 * 작업 폴더의 파일 나열 · 글롭 · 내용 검색. Electron 없이 동작한다 (메인 프로세스와 vscode 대역이 같이 쓴다).
 */
const fs = require('fs');
const path = require('path');

const IGNORE_DIRS = new Set(['.git', 'node_modules', '.hyperagent', 'dist', 'build', 'out', 'target', '.gradle', '.idea', '__pycache__', '.next', '.venv', 'venv', 'coverage', '.cache']);

/** 작업 폴더의 파일을 상대 경로('/' 구분)로 나열한다. 무시 폴더는 건너뛰고, 개수 · 시간 한도에서 멈춘다. */
function listFiles(root, options = {}) {
    const max = options.max || 20000;
    const deadline = Date.now() + (options.timeBudgetMs || 4000);
    const files = [];
    const queue = [''];
    let truncated = false;
    while (queue.length) {
        const rel = queue.shift();
        let entries;
        try { entries = fs.readdirSync(path.join(root, rel), { withFileTypes: true }); } catch (e) { continue; }
        for (const entry of entries) {
            if (entry.isSymbolicLink()) continue;
            const child = rel ? `${rel}/${entry.name}` : entry.name;
            if (entry.isDirectory()) { if (!IGNORE_DIRS.has(entry.name)) queue.push(child); }
            else if (entry.isFile()) {
                files.push(child);
                if (files.length >= max) { truncated = true; break; }
            }
        }
        if (truncated) break;
        if (Date.now() > deadline) { truncated = queue.length > 0; break; }
    }
    return { files, truncated };
}

/** VS Code 식 글롭을 정규식으로 바꾼다. 지원: ** , * , ? , {a,b} */
function globToRegExp(glob) {
    let out = '';
    const g = String(glob).replace(/\\/g, '/');
    for (let i = 0; i < g.length; i++) {
        const c = g[i];
        if (c === '*') {
            if (g[i + 1] === '*') {
                i++;
                if (g[i + 1] === '/') { i++; out += '(?:.*/)?'; } else out += '.*';
            } else out += '[^/]*';
        } else if (c === '?') out += '[^/]';
        else if (c === '{') {
            const end = g.indexOf('}', i);
            if (end < 0) { out += '\\{'; continue; }
            out += '(?:' + g.slice(i + 1, end).split(',').map(part => globToRegExp(part).source.slice(1, -1)).join('|') + ')';
            i = end;
        } else out += /[.+^$()|[\]\\]/.test(c) ? '\\' + c : c;
    }
    return new RegExp('^' + out + '$');
}

/** include 글롭에 맞고 exclude 글롭에 맞지 않는 파일의 절대 경로. */
function findFiles(root, include, exclude, maxResults) {
    const inc = include ? globToRegExp(typeof include === 'string' ? include : include.pattern) : null;
    const exc = exclude ? globToRegExp(typeof exclude === 'string' ? exclude : exclude.pattern) : null;
    const out = [];
    for (const rel of listFiles(root).files) {
        if (inc && !inc.test(rel)) continue;
        if (exc && exc.test(rel)) continue;
        out.push(path.join(root, rel));
        if (maxResults && out.length >= maxResults) break;
    }
    return out;
}

/**
 * 찾을 문자열과 선택(대소문자 구분 · 단어 단위 · 정규식)으로 정규식을 만든다.
 * @returns {{ re: RegExp } | { error: string }}
 */
function buildSearchPattern(query, options = {}) {
    const q = String(query || '');
    let source = options.regex ? q : q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (options.wholeWord) source = `\\b(?:${source})\\b`;
    let re;
    try { re = new RegExp(source, options.caseSensitive ? 'gm' : 'gim'); } catch (e) { return { error: `정규식이 올바르지 않습니다: ${e.message}` }; }
    if (re.test('')) return { error: '빈 문자열과도 일치하는 정규식입니다. 찾을 내용을 더 적어 주세요.' };
    return { re };
}

/** 파일 내용에서 문자열을 찾는다. 이진 · 큰 파일은 건너뛰고, 결과 수 · 시간 한도에서 멈춘다. 줄마다 첫 일치만 돌려준다. */
async function searchFiles(root, query, options = {}) {
    const q = String(query || '');
    if (!q) return { matches: [], files: 0, truncated: false };
    const maxMatches = options.maxMatches || 500;
    const deadline = Date.now() + (options.timeBudgetMs || 8000);
    const pattern = buildSearchPattern(q, options);
    if (pattern.error) return { matches: [], files: 0, truncated: false, error: pattern.error };
    const re = pattern.re;
    const listing = listFiles(root, { max: options.maxFiles || 20000 });
    const matches = [];
    let filesWithMatch = 0;
    let truncated = listing.truncated;
    for (let i = 0; i < listing.files.length; i++) {
        if (matches.length >= maxMatches || Date.now() > deadline) { truncated = true; break; }
        const rel = listing.files[i];
        const abs = path.join(root, rel);
        let text;
        try {
            const st = await fs.promises.stat(abs);
            if (st.size > 1024 * 1024 || st.size === 0) continue;
            const buf = await fs.promises.readFile(abs);
            if (buf.subarray(0, 4000).includes(0)) continue;
            text = buf.toString('utf8');
        } catch (e) { continue; }
        re.lastIndex = 0;
        let m = re.exec(text);
        let perFile = 0;
        while (m && matches.length < maxMatches && perFile < 50) {
            const idx = m.index;
            if (m[0].length === 0) { if (idx >= text.length) break; re.lastIndex = idx + 1; m = re.exec(text); continue; }      // 길이 0 일치(앞보기 등)는 건너뛴다
            if (perFile === 0) filesWithMatch++;
            const lineStart = text.lastIndexOf('\n', idx - 1) + 1;
            let lineEnd = text.indexOf('\n', idx);
            if (lineEnd < 0) lineEnd = text.length;
            const line = text.slice(0, lineStart).split('\n').length - 1;
            matches.push({ file: abs, rel, line, character: idx - lineStart, length: Math.min(m[0].length, lineEnd - idx), text: text.slice(lineStart, lineEnd).replace(/\r$/, '').slice(0, 240) });
            perFile++;
            re.lastIndex = lineEnd;
            m = re.exec(text);
        }
    }
    return { matches, files: filesWithMatch, truncated };
}

/**
 * `git status --porcelain=v1 -b` 의 첫 줄("## main...origin/main [ahead 1, behind 2]")을 읽는다.
 * @returns {{ branch: string, upstream: string, ahead: number, behind: number, detached: boolean } | null}
 */
function parseBranchLine(line) {
    const text = String(line || '');
    if (!text.startsWith('## ')) return null;
    let rest = text.slice(3).trim();
    if (/^HEAD \(no branch\)/.test(rest)) return { branch: '', upstream: '', ahead: 0, behind: 0, detached: true };
    rest = rest.replace(/^No commits yet on /, '').replace(/^Initial commit on /, '');
    let ahead = 0, behind = 0;
    const track = /\s\[([^\]]*)\]$/.exec(rest);
    if (track) {
        rest = rest.slice(0, track.index);
        const a = /ahead (\d+)/.exec(track[1]), b = /behind (\d+)/.exec(track[1]);
        ahead = a ? Number(a[1]) : 0; behind = b ? Number(b[1]) : 0;
    }
    const dots = rest.indexOf('...');
    return { branch: dots >= 0 ? rest.slice(0, dots) : rest, upstream: dots >= 0 ? rest.slice(dots + 3) : '', ahead, behind, detached: false };
}

module.exports = { listFiles, globToRegExp, findFiles, searchFiles, buildSearchPattern, parseBranchLine, IGNORE_DIRS };
