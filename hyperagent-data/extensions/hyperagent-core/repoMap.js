/**
 * RepoMap - 저장소 지도 (순수 Node · vscode 비의존 · 단위 테스트 가능)
 *
 * 소스 파일에서 정의(클래스·함수·메서드)를 뽑고, "어느 파일이 어느 파일의 정의를 참조하는가"로
 * 파일 그래프를 만들어 PageRank 로 중요도를 매긴 뒤, 문자 수 예산 안에서 상위 파일의 시그니처만 보여준다.
 * 모델이 저장소를 일일이 뒤지기 전에 전체 구조와 핵심 진입점을 알 수 있게 하는 것이 목적이다.
 *
 * 파일별 분석 결과는 mtime+size 로 캐시하므로, 바뀐 파일만 다시 읽는다.
 */

const fs = require('fs');
const path = require('path');
const cp = require('child_process');
const { walkFiles, DEFAULT_IGNORED_DIRS } = require('./agentRuntime');

const SOURCE_EXT = /\.(java|kt|cs|js|cjs|mjs|jsx|ts|tsx|py|go)$/i;
const SKIP_FILE = /(\.min\.(js|css)$|\.d\.ts$|\.bundle\.js$|-lock\.json$)/i;
const MAX_FILE_BYTES = 256 * 1024;
const IDENT_RE = /[A-Za-z_][A-Za-z0-9_]{3,}/g;
/** 캐시된 파일을 디스크와 다시 대조하는 간격 */
const RECHECK_MS = 5 * 60 * 1000;

const JS_KEYWORDS = new Set(['if', 'for', 'while', 'switch', 'catch', 'function', 'return', 'else', 'do', 'try', 'new', 'typeof', 'await', 'constructor', 'super', 'with', 'throw', 'delete', 'void', 'yield']);

/** 한 줄에서 정의 이름을 찾는다. 반환: 이름 또는 ''. */
function matchDefinition(line, lang) {
    let m;
    if (lang === 'java') {
        if ((m = /^\s*(?:(?:public|protected|private|static|final|abstract|sealed|open|internal|data|partial)\s+)*(?:class|interface|enum|record|object|struct)\s+([A-Za-z_]\w*)/.exec(line))) return m[1];
        if ((m = /^\s*(?:(?:public|protected|private|static|final|abstract|synchronized|override|internal|virtual|async|default)\s+)+(?:<[^>]+>\s+)?[\w<>\[\],.? ]+?\s+([A-Za-z_]\w*)\s*\([^;]*$/.exec(line)) && !JS_KEYWORDS.has(m[1])) return m[1];
        if ((m = /^\s*(?:(?:public|protected|private|internal|override|open|suspend)\s+)*fun\s+(?:<[^>]+>\s+)?(?:[\w.]+\.)?([A-Za-z_]\w*)\s*\(/.exec(line))) return m[1];
        return '';
    }
    if (lang === 'js') {
        if ((m = /^\s*(?:export\s+)?(?:default\s+)?(?:async\s+)?function(?:\s*\*\s*|\s+)([A-Za-z_$][\w$]*)\s*[(<]/.exec(line))) return m[1];
        if ((m = /^\s*(?:export\s+)?(?:default\s+)?(?:abstract\s+)?class\s+([A-Za-z_$][\w$]*)/.exec(line))) return m[1];
        if ((m = /^\s*(?:export\s+)?(?:declare\s+)?(?:interface|type|enum|namespace)\s+([A-Za-z_$][\w$]*)/.exec(line))) return m[1];
        if ((m = /^(?:export\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?(?:function\b|\([^)]*\)\s*(?::[^=]+)?=>|[A-Za-z_$][\w$]*\s*=>)/.exec(line))) return m[1];
        if ((m = /^\s{1,8}(?:(?:public|private|protected|static|async|readonly|override)\s+)*([A-Za-z_$][\w$]*)\s*\([^)]*\)\s*(?::\s*[^{]+)?\{\s*$/.exec(line)) && !JS_KEYWORDS.has(m[1])) return m[1];
        return '';
    }
    if (lang === 'py') {
        if ((m = /^\s*(?:async\s+)?def\s+([A-Za-z_]\w*)/.exec(line))) return m[1];
        if ((m = /^\s*class\s+([A-Za-z_]\w*)/.exec(line))) return m[1];
        return '';
    }
    if (lang === 'go') {
        if ((m = /^func\s+(?:\([^)]*\)\s*)?([A-Za-z_]\w*)/.exec(line))) return m[1];
        if ((m = /^type\s+([A-Za-z_]\w*)/.exec(line))) return m[1];
        return '';
    }
    return '';
}

function langOf(file) {
    const ext = path.extname(file).toLowerCase();
    if (ext === '.java' || ext === '.kt' || ext === '.cs') return 'java';
    if (ext === '.py') return 'py';
    if (ext === '.go') return 'go';
    return 'js';
}

/** 파일 하나를 분석한다. 반환: { defs: [{ name, line, text }], refs: Set<string> } */
function analyzeSource(file, content) {
    const lang = langOf(file);
    const defs = [];
    const lines = content.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        if (line.length > 400 || line.length < 6) continue;
        const name = matchDefinition(line, lang);
        if (name) {
            const text = line.trim().replace(/\s+/g, ' ').slice(0, 120);
            // 최상위 정의: 들여쓰기가 없거나 타입 선언(class/interface/enum …)
            const top = !/^\s/.test(line) || /\b(class|interface|enum|record|struct|object)\s+[A-Za-z_]/.test(text);
            defs.push({ name, line: i + 1, text, top });
        }
    }
    const refs = new Set(content.match(IDENT_RE) || []);
    return { defs, refs };
}

class RepoMap {
    constructor() {
        this.fileCache = new Map(); // abs → { mtimeMs, size, defs, refs }
        this.listCache = new Map(); // root → { at, files, partial }
        this.warming = new Map();   // root → 진행 중인 예열 Promise
        this.stopWarmUp = false;
        this.lastBuild = null;
    }

    /**
     * 소스 파일 후보 목록 (작업 폴더 기준 상대 경로).
     * git 저장소면 추적 중인 파일 목록을 쓴다 (디스크 전체를 훑지 않아 큰 저장소에서도 빠르다).
     * 아니면 디렉터리를 직접 훑는다. 목록은 30초 동안 재사용한다.
     */
    _listSourceFiles(rootDir, deadline) {
        const key = path.resolve(rootDir);
        const cached = this.listCache.get(key);
        if (cached && Date.now() - cached.at < 60000) return cached;

        const keep = (rel) => SOURCE_EXT.test(rel) && !SKIP_FILE.test(rel) && !rel.split('/').some(seg => DEFAULT_IGNORED_DIRS.has(seg));
        let files = null;
        let partial = false;
        try {
            // 추적 중인 파일 + 아직 추적하지 않는 새 파일 (.gitignore 대상은 제외)
            const out = cp.execFileSync('git', ['ls-files', '-z', '-c', '-o', '--exclude-standard'], { cwd: rootDir, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 8000, windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
            const listed = out.split('\0').filter(Boolean).filter(keep);
            if (listed.length > 0) files = listed;
        } catch (e) { /* git 이 없거나 저장소가 아니다 → 직접 훑는다 */ }
        if (!files) {
            files = [];
            walkFiles(rootDir, (full, rel) => {
                if (Date.now() > deadline) { partial = true; return false; }
                if (keep(rel)) files.push(rel);
                return true;
            }, { maxFiles: 200000 });
        }
        const entry = { at: Date.now(), files, partial };
        if (!partial) this.listCache.set(key, entry);
        return entry;
    }

    /**
     * 분석할 순서를 정한다: 요청에 언급된 경로 → 이미 분석해 둔 파일 → 나머지를 최상위 폴더별로 돌아가며(얕은 것부터).
     * 한 폴더가 파일 수 한도를 독차지하지 않게 한다.
     */
    _orderCandidates(rootDir, rels, focusTerms, extraFiles) {
        const seen = new Set();
        const ordered = [];
        const push = (rel) => { if (!seen.has(rel)) { seen.add(rel); ordered.push(rel); } };

        for (const rel of extraFiles) push(rel);
        if (focusTerms.length > 0) {
            for (const rel of rels) {
                const lower = rel.toLowerCase();
                if (focusTerms.some(t => lower.includes(t))) push(rel);
            }
        }
        for (const rel of rels) {
            if (this.fileCache.has(path.join(rootDir, rel))) push(rel);
        }
        const groups = new Map();
        for (const rel of rels) {
            if (seen.has(rel)) continue;
            const slash = rel.indexOf('/');
            const top = slash === -1 ? '' : rel.slice(0, slash);
            if (!groups.has(top)) groups.set(top, []);
            groups.get(top).push(rel);
        }
        const depth = (rel) => rel.split('/').length;
        const queues = Array.from(groups.values()).map(list => list.sort((a, b) => depth(a) - depth(b) || (a < b ? -1 : 1)));
        for (let i = 0; queues.some(q => i < q.length); i++) {
            for (const q of queues) if (i < q.length) push(q[i]);
        }
        return ordered;
    }

    /**
     * 파일별 분석 결과를 모은다. 바뀐 파일만 다시 읽고, 시간 예산을 넘으면 거기서 멈춘다.
     * 분석 결과는 캐시에 남으므로 큰 저장소는 실행을 거듭할수록 지도가 넓어진다.
     */
    _scan(rootDir, options, focusTerms) {
        const maxFiles = options.maxFiles || 2500;
        const budget = options.timeBudgetMs || 1500;
        const listing = this._listSourceFiles(rootDir, Date.now() + budget);
        // 파일 목록을 얻는 데(git ls-files) 시간을 다 써도, 분석할 시간은 따로 남겨 둔다.
        // 그러지 않으면 목록이 느린 날에는 파일을 하나도 읽지 못해 빈 지도가 나온다.
        const deadline = Date.now() + budget;
        const extra = (options.extraFiles || [])
            .map(f => path.relative(rootDir, path.resolve(rootDir, f)).replace(/\\/g, '/'))
            .filter(rel => rel && !rel.startsWith('..') && SOURCE_EXT.test(rel) && !SKIP_FILE.test(rel));
        const ordered = this._orderCandidates(rootDir, listing.files, focusTerms, extra);
        const extraSet = new Set(extra);

        const files = [];
        let truncated = listing.partial;
        for (const rel of ordered) {
            if (files.length >= maxFiles) { truncated = true; break; }
            const full = path.join(rootDir, rel);
            let entry = this.fileCache.get(full);
            // 시간이 다 되면 새 파일은 읽지 않고, 이미 분석해 둔 것만 쓴다
            if (!entry && Date.now() > deadline) { truncated = true; continue; }
            // 방금 확인한 파일은 다시 stat 하지 않는다 (느린 디스크에서 수천 번의 stat 이 수 초를 잡아먹는다).
            // 에이전트가 건드린 파일(extraFiles)은 항상 다시 확인하고, 나머지는 백그라운드 예열이 갱신한다.
            if (entry && !extraSet.has(rel) && Date.now() - entry.checkedAt < RECHECK_MS) {
                files.push({ rel, abs: full, defs: entry.defs, refs: entry.refs });
                continue;
            }
            let st;
            try { st = fs.statSync(full); } catch (e) { this.fileCache.delete(full); continue; }
            if (!st.isFile() || st.size === 0 || st.size > MAX_FILE_BYTES) continue;
            if (!entry || entry.mtimeMs !== st.mtimeMs || entry.size !== st.size) {
                let content;
                try { content = fs.readFileSync(full, 'utf8'); } catch (e) { continue; }
                const analyzed = analyzeSource(rel, content);
                entry = { mtimeMs: st.mtimeMs, size: st.size, defs: analyzed.defs, refs: analyzed.refs, checkedAt: 0 };
                this.fileCache.set(full, entry);
            }
            entry.checkedAt = Date.now();
            files.push({ rel, abs: full, defs: entry.defs, refs: entry.refs });
        }
        return { files, truncated, candidates: ordered.length };
    }

    /**
     * 백그라운드 예열: 이벤트 루프를 막지 않고 파일을 조금씩 분석해 캐시를 채운다.
     * 디스크가 느리거나 저장소가 커서 한 번의 시간 예산으로 다 못 읽을 때, 다음 지도부터 범위가 넓어진다.
     * 같은 폴더에 대해 동시에 한 번만 돈다. 반환: 분석한 파일 수 (Promise).
     */
    warmUp(rootDir, options = {}) {
        const key = path.resolve(rootDir || '.');
        if (!rootDir || !fs.existsSync(rootDir)) return Promise.resolve(0);
        this.stopWarmUp = false;
        if (this.warming.has(key)) return this.warming.get(key);
        const maxFiles = options.maxFiles || 2500;
        const run = (async () => {
            let analyzed = 0;
            try {
                // 목록 조회(git)는 동기 호출이라 한 박자 늦춰 실행 시작을 막지 않는다
                await new Promise(resolve => setImmediate(resolve));
                const listing = this._listSourceFiles(rootDir, Date.now() + 5000);
                const ordered = this._orderCandidates(rootDir, listing.files, [], []);
                let seen = 0;
                for (const rel of ordered) {
                    if (++seen > maxFiles || this.stopWarmUp) break;
                    const full = path.join(rootDir, rel);
                    const cached = this.fileCache.get(full);
                    if (cached && Date.now() - cached.checkedAt < RECHECK_MS) continue;
                    try {
                        const st = await fs.promises.stat(full);
                        if (!st.isFile() || st.size === 0 || st.size > MAX_FILE_BYTES) { this.fileCache.delete(full); continue; }
                        if (cached && cached.mtimeMs === st.mtimeMs && cached.size === st.size) { cached.checkedAt = Date.now(); continue; }
                        const content = await fs.promises.readFile(full, 'utf8');
                        const res = analyzeSource(rel, content);
                        this.fileCache.set(full, { mtimeMs: st.mtimeMs, size: st.size, defs: res.defs, refs: res.refs, checkedAt: Date.now() });
                        analyzed++;
                    } catch (e) { this.fileCache.delete(full); /* 지워졌거나 읽을 수 없다 */ }
                }
            } finally {
                this.warming.delete(key);
            }
            return analyzed;
        })();
        this.warming.set(key, run);
        return run;
    }

    /** 진행 중인 예열을 멈춘다 (실행이 끝났는데 프로세스를 붙잡지 않도록). */
    cancelWarmUp() {
        this.stopWarmUp = true;
    }

    /** 파일 그래프 PageRank. focus 에 걸리는 파일은 가중치를 높인다. */
    _rank(files, focusTerms) {
        const n = files.length;
        const definers = new Map(); // name → [fileIndex]
        files.forEach((f, idx) => {
            for (const name of new Set(f.defs.map(d => d.name))) {
                if (!definers.has(name)) definers.set(name, []);
                definers.get(name).push(idx);
            }
        });

        const out = files.map(() => new Map()); // 참조하는 파일 → (정의 파일 → 가중치)
        const symbolRefs = new Map(); // `${fileIndex}:${name}` → 참조 파일 수
        files.forEach((f, idx) => {
            for (const name of f.refs) {
                const defs = definers.get(name);
                if (!defs || defs.length > 5) continue; // 여러 곳에서 정의된 흔한 이름은 신호가 약하다
                const distinctive = name.length >= 8 && (/[a-z][A-Z]/.test(name) || name.includes('_'));
                const weight = (distinctive ? 2 : 1) / defs.length;
                for (const d of defs) {
                    if (d === idx) continue;
                    out[idx].set(d, (out[idx].get(d) || 0) + weight);
                    const key = `${d}:${name}`;
                    symbolRefs.set(key, (symbolRefs.get(key) || 0) + 1);
                }
            }
        });

        const personal = new Array(n).fill(1);
        if (focusTerms.length > 0) {
            files.forEach((f, idx) => {
                const relLower = f.rel.toLowerCase();
                for (const term of focusTerms) {
                    if (relLower.includes(term)) personal[idx] += 20;
                    else if (f.defs.some(d => d.name.toLowerCase() === term)) personal[idx] += 10;
                }
            });
        }
        const personalSum = personal.reduce((a, b) => a + b, 0) || 1;
        const outSum = out.map(m => { let s = 0; for (const w of m.values()) s += w; return s; });

        let rank = personal.map(p => p / personalSum);
        const damping = 0.85;
        for (let iter = 0; iter < 20; iter++) {
            const next = personal.map(p => (1 - damping) * p / personalSum);
            let dangling = 0;
            for (let i = 0; i < n; i++) {
                if (outSum[i] === 0) { dangling += rank[i]; continue; }
                for (const [to, w] of out[i]) next[to] += damping * rank[i] * (w / outSum[i]);
            }
            if (dangling > 0) {
                for (let i = 0; i < n; i++) next[i] += damping * dangling * personal[i] / personalSum;
            }
            rank = next;
        }
        // 요청에 직접 언급된 파일·심볼은 그래프 중요도와 무관하게 위로 올린다
        if (focusTerms.length > 0) {
            for (let i = 0; i < n; i++) {
                if (personal[i] >= 21) rank[i] *= 1000;      // 경로가 일치
                else if (personal[i] >= 11) rank[i] *= 100;  // 정의 이름이 일치
            }
        }
        return { rank, symbolRefs };
    }

    /**
     * 저장소 지도를 만든다.
     * options: { maxChars = 6000, focus = '' (요청 문장·경로·심볼), maxFiles = 2500, timeBudgetMs = 1500,
     *            maxSymbolsPerFile = 12, extraFiles = [] (git 이 추적하지 않는 새 파일 등 꼭 포함할 경로) }
     * 반환: { text, files (지도에 실린 파일 수), totalFiles, truncated }
     */
    build(rootDir, options = {}) {
        const maxChars = options.maxChars === undefined ? 6000 : options.maxChars;
        if (!rootDir || maxChars <= 0 || !fs.existsSync(rootDir)) return { text: '', files: 0, totalFiles: 0, truncated: false };
        const focusTerms = Array.from(new Set((String(options.focus || '').toLowerCase().match(/[a-z_][a-z0-9_./\\-]{3,}/g) || [])
            .map(t => t.replace(/\\/g, '/').replace(/^[./]+|[./]+$/g, ''))
            .filter(t => t.length >= 4))).slice(0, 40);

        const { files, truncated } = this._scan(rootDir, options, focusTerms);
        const withDefs = files.filter(f => f.defs.length > 0);
        if (withDefs.length === 0) return { text: '', files: 0, totalFiles: files.length, truncated };

        const { rank, symbolRefs } = this._rank(files, focusTerms);
        const order = files.map((f, idx) => idx).filter(idx => files[idx].defs.length > 0).sort((a, b) => rank[b] - rank[a] || (files[a].rel < files[b].rel ? -1 : 1));

        const maxSymbols = options.maxSymbolsPerFile || (maxChars < 3000 ? 6 : 12);
        const blocks = [];
        let used = 0;
        for (const idx of order) {
            const f = files[idx];
            // 많이 참조되는 심볼 위주로 고른 뒤 줄 순서로 보여준다
            // 최상위 정의(클래스·함수)와 요청에 언급된 이름을 먼저, 그다음 많이 참조되는 순
            const picked = f.defs
                .map(d => ({
                    d,
                    score: Math.min(symbolRefs.get(`${idx}:${d.name}`) || 0, 500)
                        + (d.top ? 1000 : 0)
                        + (focusTerms.includes(d.name.toLowerCase()) ? 5000 : 0)
                }))
                .sort((a, b) => b.score - a.score || a.d.line - b.d.line)
                .slice(0, maxSymbols)
                .map(x => x.d)
                .sort((a, b) => a.line - b.line);
            const more = f.defs.length - picked.length;
            const block = `${f.rel}\n${picked.map(d => `  ${d.line}| ${d.text}`).join('\n')}${more > 0 ? `\n  … ${more} more definitions` : ''}`;
            if (used + block.length + 1 > maxChars) {
                if (blocks.length === 0) blocks.push(block.slice(0, maxChars));
                break;
            }
            blocks.push(block);
            used += block.length + 1;
        }
        this.lastBuild = { at: Date.now(), totalFiles: files.length, shown: blocks.length, truncated };
        return { text: blocks.join('\n'), files: blocks.length, totalFiles: files.length, truncated };
    }
}

module.exports = { RepoMap, analyzeSource, matchDefinition };
