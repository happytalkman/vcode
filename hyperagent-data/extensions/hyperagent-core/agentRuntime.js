/**
 * AgentRuntime - 에이전트 루프의 신뢰성 계층 (순수 함수 · vscode 비의존 · 단위 테스트 가능)
 *
 *  - 도구 인자 파싱/복구/검증          parseToolArguments, validateToolArguments
 *  - 편집 엔진 (유일성 검사, $ 안전)     applyEdit
 *  - 파일 상태 추적 (외부 변경 감지)     FileStateTracker
 *  - 대화 무결성/압축                   sanitizeToolPairs, compactMessages
 *  - 도구 출력 절단                     truncateMiddle
 *  - 반복 호출(doom loop) 감지          DoomLoopDetector
 *  - 재시도 (지수 백오프, Retry-After)   fetchWithRetry
 *  - 프로젝트 규칙 로딩                  loadProjectRules
 *  - 작업 목록                          TodoList
 *  - 파일 탐색                          globToRegExp, walkFiles
 *  - 다중 파일 패치 (*** Begin Patch)    parsePatch, applyPatch
 *  - 가벼운 문법 검사 (JSON/XML/Java)    quickSyntaxCheck
 *  - 편집 실패 누적 / 검증 추적          EditFailureTracker, VerificationTracker
 *  - Anthropic SSE → OpenAI 메시지       AnthropicStreamAccumulator
 */

const fs = require('fs');
const path = require('path');

// ───────────────────────────── 크기 추정 / 절단 ─────────────────────────────

/** 토큰 수 근사치. ASCII 는 4자당 1토큰, 한글 등 비 ASCII 는 글자당 약 1토큰으로 본다. */
function estimateTokens(text) {
    const s = String(text || '');
    let ascii = 0;
    let wide = 0;
    for (let i = 0; i < s.length; i++) {
        if (s.charCodeAt(i) < 128) ascii++;
        else wide++;
    }
    return Math.ceil(ascii / 4 + wide);
}

function messageChars(msg) {
    if (!msg) return 0;
    let n = typeof msg.content === 'string' ? msg.content.length : (msg.content ? JSON.stringify(msg.content).length : 0);
    if (Array.isArray(msg.tool_calls)) {
        for (const tc of msg.tool_calls) {
            const fn = tc && tc.function ? tc.function : {};
            n += String(fn.name || '').length + (typeof fn.arguments === 'string' ? fn.arguments.length : JSON.stringify(fn.arguments || {}).length);
        }
    }
    return n;
}

function totalChars(messages) {
    return messages.reduce((sum, m) => sum + messageChars(m), 0);
}

/** 긴 출력의 앞·뒤를 남기고 가운데를 잘라낸다 (오류는 대개 끝에, 맥락은 앞에 있다). */
function truncateMiddle(text, maxChars = 30000, label = 'output') {
    const s = String(text === undefined || text === null ? '' : text);
    if (!maxChars || s.length <= maxChars) return s;
    const head = Math.floor(maxChars * 0.6);
    const tail = maxChars - head;
    const omitted = s.length - head - tail;
    return `${s.slice(0, head)}\n\n... [${omitted} chars of ${label} omitted] ...\n\n${s.slice(s.length - tail)}`;
}

// ───────────────────────────── 도구 인자 ─────────────────────────────

/**
 * 모델이 보낸 도구 인자를 객체로 만든다. 깨진 JSON 은 흔한 형태만 복구하고,
 * 복구할 수 없으면 빈 객체로 실행하지 않고 오류를 돌려준다.
 */
function parseToolArguments(raw) {
    if (raw === undefined || raw === null || raw === '') return { ok: true, args: {} };
    if (typeof raw === 'object') {
        return Array.isArray(raw) ? { ok: false, args: {}, error: 'Tool arguments must be a JSON object, not an array.' } : { ok: true, args: raw };
    }
    const text = String(raw).trim();
    if (!text) return { ok: true, args: {} };

    const attempts = [text];
    const fenced = text.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
    if (fenced) attempts.push(fenced[1]);
    const first = text.indexOf('{');
    const last = text.lastIndexOf('}');
    if (first >= 0 && last > first) attempts.push(text.slice(first, last + 1));
    for (const a of attempts.slice()) attempts.push(a.replace(/,\s*([}\]])/g, '$1'));

    let lastError = '';
    for (const candidate of attempts) {
        try {
            const parsed = JSON.parse(candidate);
            if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return { ok: true, args: parsed };
            if (typeof parsed === 'string') {
                // 이중 인코딩된 JSON 문자열
                const inner = parseToolArguments(parsed);
                if (inner.ok) return inner;
            }
        } catch (e) {
            lastError = e.message;
        }
    }
    return { ok: false, args: {}, error: `Arguments are not valid JSON (${lastError || 'expected an object'}). The output may have been cut off.` };
}

/** 스키마의 required 누락을 잡고, 문자열로 온 숫자/불리언/배열을 스키마 타입에 맞춘다. */
function validateToolArguments(schema, args) {
    const out = { ...(args || {}) };
    if (!schema || typeof schema !== 'object') return { ok: true, args: out };
    const props = schema.properties || {};

    for (const [key, def] of Object.entries(props)) {
        const v = out[key];
        if (v === undefined || v === null || !def || typeof def !== 'object') continue;
        if ((def.type === 'number' || def.type === 'integer') && typeof v === 'string' && v.trim() !== '' && !Number.isNaN(Number(v))) {
            out[key] = Number(v);
        } else if (def.type === 'boolean' && typeof v === 'string' && /^(true|false)$/i.test(v.trim())) {
            out[key] = v.trim().toLowerCase() === 'true';
        } else if ((def.type === 'array' || def.type === 'object') && typeof v === 'string') {
            try {
                const parsed = JSON.parse(v);
                if (parsed && typeof parsed === 'object' && Array.isArray(parsed) === (def.type === 'array')) out[key] = parsed;
            } catch (e) { /* 그대로 둔다 */ }
        }
    }

    const missing = (Array.isArray(schema.required) ? schema.required : []).filter(k => out[k] === undefined || out[k] === null);
    if (missing.length > 0) {
        return { ok: false, args: out, error: `Missing required parameter(s): ${missing.join(', ')}. Expected: ${Object.keys(props).join(', ') || '(none)'}.` };
    }
    return { ok: true, args: out };
}

// ───────────────────────────── 편집 엔진 ─────────────────────────────

function countOccurrences(haystack, needle) {
    if (!needle) return 0;
    let count = 0;
    let idx = haystack.indexOf(needle);
    while (idx !== -1) {
        count++;
        idx = haystack.indexOf(needle, idx + needle.length);
    }
    return count;
}

function lineNumbersOf(haystack, needle, limit = 5) {
    const lines = [];
    let idx = haystack.indexOf(needle);
    while (idx !== -1 && lines.length < limit) {
        lines.push(haystack.slice(0, idx).split('\n').length);
        idx = haystack.indexOf(needle, idx + needle.length);
    }
    return lines;
}

/** 검색 블록을 찾지 못했을 때, 가장 비슷한 위치를 알려 모델이 다시 읽고 고칠 수 있게 한다. */
function describeNearestMatch(normContent, normSearch) {
    const anchor = normSearch.split('\n').map(l => l.trim()).find(l => l.length >= 4);
    if (!anchor) return '';
    const lines = normContent.split('\n');
    let idx = lines.findIndex(l => l.trim() === anchor);
    if (idx === -1) idx = lines.findIndex(l => l.includes(anchor));
    if (idx === -1) {
        const lower = anchor.toLowerCase();
        idx = lines.findIndex(l => l.toLowerCase().includes(lower));
    }
    if (idx === -1) return '';
    const from = Math.max(0, idx - 1);
    const to = Math.min(lines.length, idx + 3);
    const snippet = lines.slice(from, to).map((l, i) => `${from + i + 1}| ${l}`).join('\n');
    return `\nThe first line of the search block resembles line ${idx + 1}, but the full block differs. Actual file content there:\n${snippet}`;
}

/**
 * search → replace 편집.
 *  - 빈 검색어, 동일한 치환은 거부한다.
 *  - 여러 곳이 일치하면 replaceAll 이 아닌 한 거부한다 (엉뚱한 곳을 고치지 않는다).
 *  - 치환 문자열의 `$&`, `$1`, `$$` 를 특수 패턴으로 해석하지 않는다.
 *  - 정확 일치 → 줄바꿈 정규화 → 들여쓰기 무시 순으로 시도한다.
 */
function applyEdit(content, search, replace, options = {}) {
    const replaceAll = Boolean(options.replaceAll);
    if (typeof search !== 'string' || search.length === 0) {
        return { matched: false, newContent: content, error: 'search must be a non-empty string. To create or fully rewrite a file use write_file.' };
    }
    if (typeof replace !== 'string') {
        return { matched: false, newContent: content, error: 'replace must be a string (use an empty string to delete the block).' };
    }
    if (search === replace) {
        return { matched: false, newContent: content, error: 'search and replace are identical; nothing to change.' };
    }

    const ambiguous = (count, lines) => ({
        matched: false,
        newContent: content,
        ambiguous: true,
        count,
        error: `search block matches ${count} locations (lines ${lines.join(', ')}${count > lines.length ? ', …' : ''}). Add surrounding lines to make it unique, or set replace_all to true.`
    });

    // 1) 정확 일치
    const exactCount = countOccurrences(content, search);
    if (exactCount > 0) {
        if (exactCount > 1 && !replaceAll) return ambiguous(exactCount, lineNumbersOf(content, search));
        const newContent = replaceAll
            ? content.split(search).join(replace)
            : content.slice(0, content.indexOf(search)) + replace + content.slice(content.indexOf(search) + search.length);
        return { matched: true, newContent, strategy: 'exact', count: replaceAll ? exactCount : 1 };
    }

    // 2) 줄바꿈 정규화 (CRLF ↔ LF)
    const isCrLf = content.includes('\r\n');
    const restore = (s) => (isCrLf ? s.replace(/\n/g, '\r\n') : s);
    const normContent = content.replace(/\r\n/g, '\n');
    const normSearch = search.replace(/\r\n/g, '\n');
    const normReplace = replace.replace(/\r\n/g, '\n');

    const normCount = countOccurrences(normContent, normSearch);
    if (normCount > 0) {
        if (normCount > 1 && !replaceAll) return ambiguous(normCount, lineNumbersOf(normContent, normSearch));
        const at = normContent.indexOf(normSearch);
        const updated = replaceAll
            ? normContent.split(normSearch).join(normReplace)
            : normContent.slice(0, at) + normReplace + normContent.slice(at + normSearch.length);
        return { matched: true, newContent: restore(updated), strategy: 'line-ending-normalized', count: replaceAll ? normCount : 1 };
    }

    // 3) 줄 단위 비교 (앞뒤 공백 무시)
    const contentLines = normContent.split('\n');
    const searchLines = normSearch.split('\n').map(l => l.trim());
    // 검색 블록 앞뒤에서 떼어 낸 빈 줄 수만큼 치환 블록에서도 떼어 낸다.
    // (둘 다 개행으로 끝나는 흔한 경우에 치환 뒤에 빈 줄이 하나 더 생기지 않게 한다.)
    let trimmedTail = 0;
    let trimmedHead = 0;
    while (searchLines.length > 1 && searchLines[searchLines.length - 1] === '') { searchLines.pop(); trimmedTail++; }
    while (searchLines.length > 1 && searchLines[0] === '') { searchLines.shift(); trimmedHead++; }
    const replacementFor = (rawFirst, fileFirstLine) => {
        const lines = normReplace.split('\n');
        for (let k = 0; k < trimmedHead && lines.length > 0 && lines[0].trim() === ''; k++) lines.shift();
        for (let k = 0; k < trimmedTail && lines.length > 0 && lines[lines.length - 1].trim() === ''; k++) lines.pop();
        return lines.length === 0 ? [] : [reindentReplacement(lines.join('\n'), rawFirst, fileFirstLine)];
    };

    if (searchLines.some(l => l !== '') && searchLines.length <= contentLines.length) {
        const starts = [];
        for (let i = 0; i <= contentLines.length - searchLines.length; i++) {
            let allMatch = true;
            for (let j = 0; j < searchLines.length; j++) {
                if (contentLines[i + j].trim() !== searchLines[j]) { allMatch = false; break; }
            }
            if (allMatch) {
                starts.push(i);
                i += searchLines.length - 1; // 겹치는 일치는 세지 않는다
            }
        }
        if (starts.length > 1 && !replaceAll) return ambiguous(starts.length, starts.slice(0, 5).map(s => s + 1));
        if (starts.length > 0) {
            const outLines = contentLines.slice();
            const rawFirst = normSearch.split('\n').find(l => l.trim() !== '') || '';
            for (const start of starts.slice().reverse()) {
                outLines.splice(start, searchLines.length, ...replacementFor(rawFirst, contentLines[start]));
            }
            return { matched: true, newContent: restore(outLines.join('\n')), strategy: 'whitespace-fuzzy', count: starts.length };
        }

        // 4) 블록 앵커: 첫 줄·끝 줄이 일치하고 가운데가 충분히 비슷한 유일한 구간
        const anchored = findBlockAnchorMatches(contentLines, searchLines);
        if (anchored.length === 1) {
            const start = anchored[0];
            const rawFirst = normSearch.split('\n').find(l => l.trim() !== '') || '';
            const outLines = contentLines.slice();
            outLines.splice(start, searchLines.length, ...replacementFor(rawFirst, contentLines[start]));
            return { matched: true, newContent: restore(outLines.join('\n')), strategy: 'block-anchor', count: 1, approximate: true };
        }
    }

    return {
        matched: false,
        newContent: content,
        error: `search block not found.${describeNearestMatch(normContent, normSearch)}\nRe-read the file with read_file and copy the exact current text into search.`
    };
}

// ───────────────────────────── 파일 상태 추적 ─────────────────────────────

/**
 * 에이전트가 마지막으로 본 파일 상태(mtime/size)를 기억한다.
 * 읽은 뒤 사용자가 에디터에서 고친 파일을 낡은 내용 기준으로 덮어쓰는 사고를 막는다.
 */
class FileStateTracker {
    constructor() {
        this.seen = new Map();
    }

    _stat(absPath) {
        try {
            const st = fs.statSync(absPath);
            return { mtimeMs: st.mtimeMs, size: st.size };
        } catch (e) {
            return null;
        }
    }

    _key(absPath) {
        return process.platform === 'win32' ? absPath.toLowerCase() : absPath;
    }

    /** 읽기·쓰기 직후 호출한다. */
    mark(absPath) {
        const st = this._stat(absPath);
        if (st) this.seen.set(this._key(absPath), { ...st, path: absPath });
        else this.seen.delete(this._key(absPath));
    }

    /** 에이전트가 본 이후 파일이 바깥에서 바뀌었으면 true. 본 적 없는 파일은 false. */
    isStale(absPath) {
        const prev = this.seen.get(this._key(absPath));
        if (!prev) return false;
        const cur = this._stat(absPath);
        if (!cur) return false;
        return cur.mtimeMs !== prev.mtimeMs || cur.size !== prev.size;
    }

    /** 에이전트가 읽거나 쓴 파일 경로 목록. */
    paths() {
        return Array.from(this.seen.values()).map(v => v.path).filter(Boolean);
    }

    reset() {
        this.seen.clear();
    }
}

// ───────────────────────────── 대화 무결성 / 압축 ─────────────────────────────

const DROPPED_RESULT = '[Tool result unavailable: removed during context compaction or the run was interrupted.]';

/**
 * tool_call ↔ tool 결과 짝을 맞춘다.
 *  - 대응하는 assistant tool_call 이 없는 tool 메시지는 버린다.
 *  - 결과가 없는 tool_call 에는 자리 표시 결과를 넣는다.
 * 짝이 깨진 대화는 OpenAI/Anthropic 모두 400 으로 거절한다.
 */
function sanitizeToolPairs(messages) {
    const out = [];
    let pending = [];
    const flush = () => {
        for (const id of pending) out.push({ role: 'tool', tool_call_id: id, content: DROPPED_RESULT });
        pending = [];
    };

    for (const msg of messages || []) {
        if (!msg || !msg.role) continue;
        if (msg.role === 'tool') {
            const at = pending.indexOf(msg.tool_call_id);
            if (at === -1) continue;
            pending.splice(at, 1);
            out.push(msg);
            continue;
        }
        flush();
        out.push(msg);
        if (msg.role === 'assistant' && Array.isArray(msg.tool_calls) && msg.tool_calls.length > 0) {
            pending = msg.tool_calls.map(tc => tc.id).filter(Boolean);
        }
    }
    flush();
    return out;
}

/** 메시지를 "함께 움직여야 하는 묶음"으로 나눈다: assistant(tool_calls) + 그 결과들이 한 묶음. */
function groupIntoUnits(messages) {
    const units = [];
    for (const msg of messages) {
        const lastUnit = units[units.length - 1];
        if (msg.role === 'tool' && lastUnit && lastUnit[0].role === 'assistant' && Array.isArray(lastUnit[0].tool_calls)) {
            lastUnit.push(msg);
        } else {
            units.push([msg]);
        }
    }
    return units;
}

/**
 * 컨텍스트 압축 (동기, LLM 호출 없음).
 *  1) 최근 묶음을 뺀 나머지의 긴 도구 결과/본문을 줄인다.
 *  2) 그래도 넘치면 오래된 묶음부터 버린다. 시스템 프롬프트, 현재 사용자 요청, 최근 묶음은 지킨다.
 * 반환: { messages, dropped } — dropped 는 버려진 메시지(요약 생성용).
 */
function compactMessages(messages, maxChars, options = {}) {
    if (!Array.isArray(messages) || messages.length <= 3 || !maxChars || totalChars(messages) <= maxChars) {
        return { messages, dropped: [] };
    }
    const keepRecentUnits = options.keepRecentUnits || 3;
    const toolKeep = options.toolResultKeepChars || 1200;
    const textKeep = options.textKeepChars || 2500;

    const hasSystem = messages[0].role === 'system';
    const system = hasSystem ? [messages[0]] : [];
    const body = hasSystem ? messages.slice(1) : messages.slice();
    const units = groupIntoUnits(body);

    let pinnedUnit = -1;
    for (let i = units.length - 1; i >= 0; i--) {
        if (units[i][0].role === 'user') { pinnedUnit = i; break; }
    }
    const firstRecent = Math.max(0, units.length - keepRecentUnits);
    const isProtected = (i) => i === pinnedUnit || i >= firstRecent;
    const size = () => totalChars(system) + units.reduce((s, u) => s + totalChars(u), 0);

    // 1단계: 오래된 묶음의 긴 내용 줄이기
    for (let i = 0; i < units.length; i++) {
        if (isProtected(i)) continue;
        units[i] = units[i].map(msg => {
            if (typeof msg.content !== 'string') return msg;
            const limit = msg.role === 'tool' ? toolKeep : textKeep;
            if (msg.content.length <= limit) return msg;
            return { ...msg, content: truncateMiddle(msg.content, limit, msg.role === 'tool' ? `tool ${msg.name || 'output'} (auto-compacted)` : 'message (auto-compacted)') };
        });
    }
    if (size() <= maxChars) return { messages: [...system, ...units.flat()], dropped: [] };

    // 2단계: 오래된 묶음부터 버리기
    const dropped = [];
    let i = 0;
    while (size() > maxChars && i < units.length) {
        const recentStart = Math.max(0, units.length - keepRecentUnits);
        if (i === pinnedUnit || i >= recentStart) { i++; continue; }
        dropped.push(...units[i]);
        units.splice(i, 1);
        if (pinnedUnit > i) pinnedUnit--;
    }

    // 3단계: 보호된 묶음만 남았는데도 넘치면 그 안의 도구 결과를 줄인다
    if (size() > maxChars) {
        const perMsg = Math.max(800, Math.floor(maxChars / Math.max(1, units.flat().length + 1)));
        for (let u = 0; u < units.length; u++) {
            units[u] = units[u].map(msg => (typeof msg.content === 'string' && msg.content.length > perMsg && msg.role !== 'user')
                ? { ...msg, content: truncateMiddle(msg.content, perMsg, 'content (auto-compacted)') }
                : msg);
        }
    }

    return { messages: [...system, ...units.flat()], dropped };
}

/** 버려진 메시지를 요약 요청용 텍스트로 만든다. */
function renderTranscript(messages, maxChars = 24000) {
    const parts = [];
    for (const m of messages) {
        if (m.role === 'user') parts.push(`USER: ${truncateMiddle(m.content, 1500)}`);
        else if (m.role === 'assistant') {
            if (m.content) parts.push(`ASSISTANT: ${truncateMiddle(m.content, 1500)}`);
            for (const tc of m.tool_calls || []) {
                parts.push(`TOOL_CALL ${tc.function && tc.function.name}: ${truncateMiddle(tc.function && tc.function.arguments, 400)}`);
            }
        } else if (m.role === 'tool') parts.push(`TOOL_RESULT ${m.name || ''}: ${truncateMiddle(m.content, 600)}`);
    }
    return truncateMiddle(parts.join('\n'), maxChars, 'transcript');
}

/** 요약(또는 생략 안내)을 고정된 사용자 메시지 바로 앞에 끼워 넣는다. */
function insertSummary(messages, summaryText) {
    if (!summaryText) return messages;
    const note = { role: 'user', content: `[Summary of earlier conversation that was compacted to save context]\n${summaryText}` };
    const start = messages[0] && messages[0].role === 'system' ? 1 : 0;
    return [...messages.slice(0, start), note, ...messages.slice(start)];
}

// ───────────────────────────── 반복 호출 감지 ─────────────────────────────

/** 같은 도구를 같은 인자로 연속 호출하는 헛바퀴를 잡는다. */
class DoomLoopDetector {
    constructor(warnAt = 3, abortAt = 6) {
        this.warnAt = warnAt;
        this.abortAt = abortAt;
        this.lastKey = '';
        this.streak = 0;
        this.recent = [];
        this.alternations = 0;
        this.pattern = ''; // 'repeat' (A A A) | 'alternate' (A B A B)
    }

    /** 반환: 'ok' | 'warn' | 'abort' */
    record(name, args) {
        let key;
        try { key = `${name}:${JSON.stringify(args)}`; } catch (e) { key = `${name}:?`; }
        if (key === this.lastKey) this.streak++;
        else { this.lastKey = key; this.streak = 1; }

        // 두 호출을 번갈아 반복 (A B A B …): 직전 두 개와 같은 짝이 이어지는 횟수를 센다
        const r = this.recent;
        r.push(key);
        if (r.length > 4) r.shift();
        const n = r.length;
        if (n >= 3 && r[n - 1] === r[n - 3] && r[n - 1] !== r[n - 2]) this.alternations++;
        else this.alternations = 0;

        this.pattern = '';
        if (this.streak >= this.warnAt) this.pattern = 'repeat';
        else if (this.alternations >= 4) this.pattern = 'alternate';

        if (this.streak >= this.abortAt || this.alternations >= 8) return 'abort';
        if (this.pattern) return 'warn';
        return 'ok';
    }
}

// ───────────────────────────── 재시도 ─────────────────────────────

function abortableSleep(ms, signal) {
    return new Promise((resolve, reject) => {
        if (signal && signal.aborted) return reject(new Error('Operation cancelled by user.'));
        const onAbort = () => { clearTimeout(timer); reject(new Error('Operation cancelled by user.')); };
        const timer = setTimeout(() => {
            if (signal) signal.removeEventListener('abort', onAbort);
            resolve();
        }, ms);
        if (signal) signal.addEventListener('abort', onAbort, { once: true });
    });
}

function retryDelayMs(response, attempt, baseMs, maxMs) {
    const header = response && response.headers && typeof response.headers.get === 'function' ? response.headers.get('retry-after') : null;
    if (header) {
        const secs = Number(header);
        if (!Number.isNaN(secs) && secs >= 0) return Math.min(maxMs, secs * 1000);
        const date = Date.parse(header);
        if (!Number.isNaN(date)) return Math.max(0, Math.min(maxMs, date - Date.now()));
    }
    const exp = baseMs * Math.pow(2, attempt);
    return Math.min(maxMs, exp + Math.floor(Math.random() * baseMs));
}

/**
 * 402 응답이 "결제 필요"가 아니라 무료 요금제의 요청 간격 제한인지 본문으로 가린다. 맞으면 기다릴 밀리초, 아니면 0.
 * 근거(실제 실행 기록 .hyperagent/runs, 2026-12-06): Zero-Key(text.pollinations.ai)는 간격 제한을 429 가 아니라
 *   402 {"error":{"code":"FREE_LIMIT","message":"Free limit reached: 1 reply every 45 seconds per IP. Retry after 19s, ..."}}
 * 로 보낸다. 이것을 영구 실패로 보고 멈추면, 도구가 45초 안에 끝난 다음 턴에서 작업이 까닭 없이 끊긴다.
 */
async function freeLimitWaitMs(response, maxWaitMs) {
    let text = '';
    try { text = await response.clone().text(); } catch (e) { return 0; }
    if (!/FREE_LIMIT|free limit|rate.?limit/i.test(text)) return 0;
    const secs = retryAfterInText(text) || 45;
    return Math.min(maxWaitMs, (secs + 1) * 1000);      // 1초 여유: 경계에서 다시 거절되지 않게
}

/** 본문의 "Retry after Ns" 안내(초). 없으면 0. */
function retryAfterInText(text) { const m = /retry after\s*(\d+)\s*s/i.exec(String(text || '')); return m ? Number(m[1]) : 0; }

/**
 * 429 · 5xx 에 Retry-After 머리말이 없을 때 본문의 "Retry after Ns" 를 기다릴 시간으로 쓴다. 없으면 0.
 * 근거(실제 실행 기록, 2026-12-06): Zero-Key 는 503 {"error":{"code":"SERVICE_UNAVAILABLE","message":"The Classic API is at
 * its limit right now. Retry after 10s, ..."}} 처럼 기다릴 시간을 본문에만 적는다. 지수 백오프(1~3초)로는 재시도를 금방 다 써서 멈췄다.
 */
async function bodyRetryWaitMs(response, maxWaitMs) {
    if (response.headers && typeof response.headers.get === 'function' && response.headers.get('retry-after')) return 0;
    let text = '';
    try { text = await response.clone().text(); } catch (e) { return 0; }
    const secs = retryAfterInText(text);
    return secs ? Math.min(maxWaitMs, (secs + 1) * 1000) : 0;
}

/**
 * 일시적 오류(429, 5xx, 네트워크 실패)를 지수 백오프로 재시도한다.
 * 402 는 결제 필요라 다시 해도 같아서 재시도하지 않는다. 단, 본문이 무료 요금제의 간격 제한(FREE_LIMIT, "Retry after Ns")이면
 * 알려 준 시간만큼(최대 maxRateWaitMs, 기본 60초) 기다렸다 다시 한다. 429 · 5xx 도 Retry-After 머리말이 없고 본문에
 * "Retry after Ns" 가 있으면 그 시간을 쓴다. 413(요청 과대) 등은 재시도하지 않는다.
 * 재시도를 다 쓰면 마지막 응답을 그대로 돌려주어 호출부가 우회/오류 처리를 하게 한다.
 */
async function fetchWithRetry(doFetch, options = {}) {
    const retries = options.retries === undefined ? 2 : options.retries;
    const baseMs = options.baseDelayMs === undefined ? 1000 : options.baseDelayMs;
    const maxMs = options.maxDelayMs === undefined ? 20000 : options.maxDelayMs;
    const maxRateWaitMs = options.maxRateWaitMs === undefined ? 60000 : options.maxRateWaitMs;
    const signal = options.signal;
    const retryable = (status) => status === 408 || status === 429 || status === 500 || status === 502 || status === 503 || status === 504 || status === 529;

    for (let attempt = 0; ; attempt++) {
        let response;
        try {
            response = await doFetch();
        } catch (err) {
            const aborted = (signal && signal.aborted) || (err && err.name === 'AbortError');
            if (aborted || attempt >= retries) throw err;
            const wait = retryDelayMs(null, attempt, baseMs, maxMs);
            if (options.onRetry) options.onRetry({ attempt: attempt + 1, retries, waitMs: wait, reason: err.message });
            await abortableSleep(wait, signal);
            continue;
        }
        if (response.ok || attempt >= retries) return response;
        let wait = 0, reason = `HTTP ${response.status}`;
        if (response.status === 402) {
            wait = await freeLimitWaitMs(response, maxRateWaitMs);
            if (!wait) return response;                     // 진짜 결제 필요: 재시도하지 않는다
            reason = '무료 한도 — 요청 간격 제한';
        } else if (!retryable(response.status)) return response;
        else wait = (await bodyRetryWaitMs(response, maxRateWaitMs)) || retryDelayMs(response, attempt, baseMs, maxMs);
        if (options.onRetry) options.onRetry({ attempt: attempt + 1, retries, waitMs: wait, reason });
        try { if (response.body && typeof response.body.cancel === 'function') await response.body.cancel(); } catch (e) { /* 무시 */ }
        await abortableSleep(wait, signal);
    }
}

// ───────────────────────────── 프로젝트 규칙 ─────────────────────────────

const RULE_FILES = ['AGENTS.md', 'CLAUDE.md', '.hyperagent/rules.md', '.clinerules', '.cursorrules', '.github/copilot-instructions.md'];
const rulesCache = new Map();

/**
 * 워크스페이스의 에이전트 지침 파일을 읽어 시스템 프롬프트에 넣을 텍스트로 만든다.
 * AGENTS.md(업계 공통), CLAUDE.md, .hyperagent/rules.md, .hyperagent/rules/*.md, .clinerules, .cursorrules 를 지원한다.
 */
function loadProjectRules(workspaceRoot, maxChars = 12000) {
    if (!workspaceRoot) return '';
    const candidates = RULE_FILES.map(f => path.join(workspaceRoot, f));
    try {
        const dir = path.join(workspaceRoot, '.hyperagent', 'rules');
        if (fs.statSync(dir).isDirectory()) {
            for (const name of fs.readdirSync(dir).sort()) {
                if (/\.(md|txt)$/i.test(name)) candidates.push(path.join(dir, name));
            }
        }
    } catch (e) { /* 규칙 폴더 없음 */ }

    const present = [];
    for (const file of candidates) {
        try {
            const st = fs.statSync(file);
            if (st.isFile() && st.size > 0) present.push({ file, stamp: `${st.mtimeMs}:${st.size}` });
        } catch (e) { /* 없음 */ }
    }
    if (present.length === 0) return '';

    const cacheKey = `${workspaceRoot}|${maxChars}`;
    const signature = present.map(p => `${p.file}@${p.stamp}`).join('|');
    const cached = rulesCache.get(cacheKey);
    if (cached && cached.signature === signature) return cached.text;

    const blocks = [];
    let remaining = maxChars;
    for (const { file } of present) {
        if (remaining <= 200) break;
        try {
            let text = fs.readFileSync(file, 'utf8').replace(/^﻿/, '').trim();
            if (!text) continue;
            if (text.length > remaining) text = text.slice(0, remaining) + '\n… (truncated)';
            remaining -= text.length;
            blocks.push(`## ${path.relative(workspaceRoot, file).replace(/\\/g, '/')}\n${text}`);
        } catch (e) { /* 읽기 실패는 건너뛴다 */ }
    }
    const text = blocks.join('\n\n');
    rulesCache.set(cacheKey, { signature, text });
    return text;
}

// ───────────────────────────── 작업 목록 ─────────────────────────────

const TODO_STATUSES = ['pending', 'in_progress', 'completed'];

/** 여러 단계 작업의 계획과 진행 상태. 모델이 통째로 갱신한다. */
class TodoList {
    constructor() {
        this.items = [];
    }

    update(rawItems) {
        if (!Array.isArray(rawItems)) return { ok: false, error: 'todos must be an array of { content, status }.' };
        const items = [];
        for (const raw of rawItems) {
            const content = String((raw && (raw.content || raw.title || raw.task)) || '').trim();
            if (!content) continue;
            const status = TODO_STATUSES.includes(raw.status) ? raw.status : 'pending';
            items.push({ content: content.slice(0, 300), status });
        }
        this.items = items.slice(0, 50);
        return { ok: true, items: this.items };
    }

    isEmpty() {
        return this.items.length === 0;
    }

    hasOpenItems() {
        return this.items.some(i => i.status !== 'completed');
    }

    render() {
        if (this.items.length === 0) return '(empty)';
        const mark = { pending: '[ ]', in_progress: '[~]', completed: '[x]' };
        return this.items.map((i, idx) => `${idx + 1}. ${mark[i.status]} ${i.content}`).join('\n');
    }

    reset() {
        this.items = [];
    }
}

// ───────────────────────────── 파일 탐색 ─────────────────────────────

const DEFAULT_IGNORED_DIRS = new Set([
    '.git', '.hg', '.svn', '.hyperagent', 'node_modules', 'vscodium', 'out', 'dist', 'build', 'target',
    '.gradle', '.idea', '.vscode-test', '__pycache__', '.venv', 'venv', '.next', '.nuxt', 'coverage', '.cache'
]);

const BINARY_EXT = /\.(png|jpe?g|gif|bmp|ico|webp|svgz|pdf|zip|gz|tgz|bz2|xz|7z|rar|jar|war|ear|class|exe|dll|so|dylib|bin|dat|db|sqlite|woff2?|ttf|eot|otf|mp[34]|wav|ogg|avi|mov|mkv|wasm|node|pyc|o|a|lib|obj|pdb|iso|dmg|msi|vsix|asar|lock)$/i;

/** glob 패턴을 정규식으로 바꾼다. `**`, `*`, `?`, `{a,b}` 를 지원한다. 구분자는 `/`. */
function globToRegExp(glob) {
    const pattern = String(glob || '').replace(/\\/g, '/').replace(/^\.\//, '');
    let re = '';
    let inBrace = 0;
    for (let i = 0; i < pattern.length; i++) {
        const c = pattern[i];
        if (c === '*') {
            if (pattern[i + 1] === '*') {
                i++;
                if (pattern[i + 1] === '/') { i++; re += '(?:.*/)?'; }
                else re += '.*';
            } else {
                re += '[^/]*';
            }
        } else if (c === '?') re += '[^/]';
        else if (c === '{') { inBrace++; re += '(?:'; }
        else if (c === '}' && inBrace > 0) { inBrace--; re += ')'; }
        else if (c === ',' && inBrace > 0) re += '|';
        else if ('.+^$()|[]\\'.includes(c)) re += '\\' + c;
        else re += c;
    }
    return new RegExp(`^${re}$`, process.platform === 'win32' ? 'i' : '');
}

/** 경로 구분자가 없는 패턴(`*.java`)은 어느 깊이의 파일 이름과도 맞춘다. */
function makeGlobMatcher(glob) {
    const pattern = String(glob || '').trim();
    if (!pattern) return () => true;
    const re = globToRegExp(pattern);
    const nameOnly = !pattern.replace(/\\/g, '/').includes('/');
    return (relPath) => re.test(nameOnly ? relPath.split('/').pop() : relPath);
}

/**
 * 무시 폴더를 건너뛰며 파일을 훑는다. visit(absPath, relPath) 가 false 를 돌려주면 멈춘다.
 * relPath 는 rootDir 기준, `/` 구분.
 */
function walkFiles(rootDir, visit, options = {}) {
    const maxDepth = options.maxDepth === undefined ? 16 : options.maxDepth;
    const maxFiles = options.maxFiles === undefined ? 50000 : options.maxFiles;
    const ignored = options.ignoredDirs || DEFAULT_IGNORED_DIRS;
    let seen = 0;
    let stopped = false;

    const walk = (dir, rel, depth) => {
        if (stopped || depth > maxDepth) return;
        let entries;
        try {
            entries = fs.readdirSync(dir, { withFileTypes: true });
        } catch (e) {
            return;
        }
        entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
        for (const entry of entries) {
            if (stopped) return;
            const childRel = rel ? `${rel}/${entry.name}` : entry.name;
            if (entry.isDirectory()) {
                if (ignored.has(entry.name)) continue;
                walk(path.join(dir, entry.name), childRel, depth + 1);
            } else if (entry.isFile()) {
                if (++seen > maxFiles) { stopped = true; return; }
                if (visit(path.join(dir, entry.name), childRel) === false) { stopped = true; return; }
            }
        }
    };
    walk(rootDir, '', 0);
    return { truncated: seen > maxFiles };
}

function looksBinary(buffer) {
    const len = Math.min(buffer.length, 4096);
    for (let i = 0; i < len; i++) {
        if (buffer[i] === 0) return true;
    }
    return false;
}

// ───────────────────────────── 줄 유사도 / 변경 구간 ─────────────────────────────

/** 두 문자열의 유사도 (0~1). 편집 거리 기반. 아주 긴 줄은 동일 여부만 본다. */
function similarity(a, b) {
    if (a === b) return 1;
    const la = a.length;
    const lb = b.length;
    if (la === 0 || lb === 0) return 0;
    if (la > 400 || lb > 400) return 0;
    let prev = new Array(lb + 1);
    for (let j = 0; j <= lb; j++) prev[j] = j;
    for (let i = 1; i <= la; i++) {
        const cur = [i];
        const ca = a.charCodeAt(i - 1);
        for (let j = 1; j <= lb; j++) {
            const cost = ca === b.charCodeAt(j - 1) ? 0 : 1;
            cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
        }
        prev = cur;
    }
    return 1 - prev[lb] / Math.max(la, lb);
}

function leadingWhitespace(line) {
    const m = /^[ \t]*/.exec(line);
    return m ? m[0] : '';
}

/**
 * 모델이 검색 블록과 치환 블록을 "같은 만큼" 잘못 들여쓴 경우, 치환 블록을 파일의 실제 들여쓰기에 맞춘다.
 * 검색과 치환의 첫 줄 들여쓰기가 서로 다르면(모델이 치환만 맞게 쓴 경우) 건드리지 않는다.
 */
function reindentReplacement(replaceText, searchFirstLine, fileFirstLine) {
    const fileIndent = leadingWhitespace(fileFirstLine);
    const searchIndent = leadingWhitespace(searchFirstLine);
    if (fileIndent === searchIndent) return replaceText;
    const lines = replaceText.split('\n');
    const firstReal = lines.find(l => l.trim() !== '');
    if (firstReal === undefined || leadingWhitespace(firstReal) !== searchIndent) return replaceText;
    if (fileIndent.startsWith(searchIndent)) {
        const add = fileIndent.slice(searchIndent.length);
        return lines.map(l => (l.trim() === '' ? l : add + l)).join('\n');
    }
    if (searchIndent.startsWith(fileIndent)) {
        const remove = searchIndent.slice(fileIndent.length);
        if (lines.every(l => l.trim() === '' || l.startsWith(remove))) {
            return lines.map(l => (l.trim() === '' ? l : l.slice(remove.length))).join('\n');
        }
    }
    return replaceText;
}

/**
 * 블록 앵커 일치: 첫 줄과 마지막 줄이 (공백 무시) 일치하고 가운데 줄들이 충분히 비슷한 유일한 구간을 찾는다.
 * 모델이 가운데 줄 일부를 조금 틀리게 옮겨 적은 경우를 구제한다. 3줄 이상 블록에만 쓴다.
 * 반환: 시작 줄 인덱스 배열.
 */
function findBlockAnchorMatches(contentLines, searchLines, threshold = 0.7) {
    const n = searchLines.length;
    if (n < 3) return [];
    const first = searchLines[0];
    const last = searchLines[n - 1];
    if (!first || !last) return [];
    const starts = [];
    for (let i = 0; i <= contentLines.length - n; i++) {
        if (contentLines[i].trim() !== first || contentLines[i + n - 1].trim() !== last) continue;
        let total = 0;
        for (let j = 1; j < n - 1; j++) total += similarity(contentLines[i + j].trim(), searchLines[j]);
        if (total / (n - 2) >= threshold) starts.push(i);
    }
    return starts;
}

/** 편집 전후를 비교해 바뀐 구간을 줄 번호와 함께 보여준다 (모델이 다시 읽지 않아도 되도록). */
function changedRegionSnippet(oldContent, newContent, context = 3, maxLines = 40) {
    const a = String(oldContent).replace(/\r\n/g, '\n').split('\n');
    const b = String(newContent).replace(/\r\n/g, '\n').split('\n');
    let pre = 0;
    while (pre < a.length && pre < b.length && a[pre] === b[pre]) pre++;
    if (pre === a.length && pre === b.length) return '';
    let suf = 0;
    while (suf < a.length - pre && suf < b.length - pre && a[a.length - 1 - suf] === b[b.length - 1 - suf]) suf++;
    const from = Math.max(0, pre - context);
    let to = Math.min(b.length, b.length - suf + context);
    let cut = 0;
    if (to - from > maxLines) { cut = to - from - maxLines; to = from + maxLines; }
    const body = b.slice(from, to).map((l, i) => `${from + i + 1}| ${l}`).join('\n');
    return body + (cut > 0 ? `\n… (${cut} more changed lines not shown)` : '');
}

// ───────────────────────────── 패치 엔진 (*** Begin Patch 형식) ─────────────────────────────

/**
 * 여러 파일을 한 번에 고치는 패치 형식을 해석한다.
 *
 *   *** Begin Patch
 *   *** Add File: path          (이후 모든 줄이 '+' 로 시작)
 *   *** Delete File: path
 *   *** Update File: path
 *   *** Move to: new/path       (선택)
 *   @@ 선택적 위치 표시(함수 선언 등 한 줄)
 *    문맥 줄 (공백 접두)
 *   -지울 줄
 *   +넣을 줄
 *   *** End Patch
 */
function parsePatch(text) {
    let src = String(text || '').replace(/\r\n/g, '\n');
    const fence = /^\s*```[a-z]*\n([\s\S]*?)\n```\s*$/.exec(src);
    if (fence) src = fence[1];
    const lines = src.split('\n');
    while (lines.length && lines[lines.length - 1].trim() === '') lines.pop();
    while (lines.length && lines[0].trim() === '') lines.shift();
    if (lines.length && lines[0].trim() === '*** Begin Patch') lines.shift();
    if (lines.length && lines[lines.length - 1].trim() === '*** End Patch') lines.pop();

    const ops = [];
    let op = null;
    let chunk = null;
    const fail = (msg, idx) => ({ ok: false, error: `Invalid patch (line ${idx + 1}): ${msg}`, ops: [] });

    for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        let m;
        if ((m = /^\*\*\* (Add|Delete|Update) File: (.+)$/.exec(line.trimEnd()))) {
            op = { type: m[1].toLowerCase(), path: m[2].trim(), moveTo: '', lines: [], chunks: [] };
            chunk = null;
            ops.push(op);
            continue;
        }
        if (!op) {
            if (line.trim() === '') continue;
            return fail('expected "*** Add File: <path>", "*** Update File: <path>" or "*** Delete File: <path>".', i);
        }
        if ((m = /^\*\*\* Move to: (.+)$/.exec(line.trimEnd()))) {
            if (op.type !== 'update' || op.chunks.length > 0) return fail('"*** Move to:" must directly follow "*** Update File:".', i);
            op.moveTo = m[1].trim();
            continue;
        }
        if (line.trimEnd() === '*** End of File') {
            if (chunk) chunk.eof = true;
            continue;
        }
        if (op.type === 'delete') {
            if (line.trim() === '') continue;
            return fail('"*** Delete File:" takes no body lines.', i);
        }
        if (op.type === 'add') {
            if (line.startsWith('+')) op.lines.push(line.slice(1));
            else if (line === '') op.lines.push('');
            else return fail('every line of an added file must start with "+".', i);
            continue;
        }
        // update
        if (line.startsWith('@@')) {
            chunk = { header: line.slice(2).replace(/@@\s*$/, '').trim(), oldLines: [], newLines: [], eof: false };
            op.chunks.push(chunk);
            continue;
        }
        if (!chunk) {
            chunk = { header: '', oldLines: [], newLines: [], eof: false };
            op.chunks.push(chunk);
        }
        if (line.startsWith('+')) chunk.newLines.push(line.slice(1));
        else if (line.startsWith('-')) chunk.oldLines.push(line.slice(1));
        else if (line.startsWith(' ')) { chunk.oldLines.push(line.slice(1)); chunk.newLines.push(line.slice(1)); }
        else if (line === '') { chunk.oldLines.push(''); chunk.newLines.push(''); }
        else return fail('lines inside "*** Update File:" must start with " " (context), "-" (remove) or "+" (add).', i);
    }

    if (ops.length === 0) return { ok: false, error: 'Invalid patch: no file operations found.', ops: [] };
    for (const o of ops) {
        if (o.type === 'update') {
            o.chunks = o.chunks.filter(c => c.oldLines.length > 0 || c.newLines.length > 0);
            if (o.chunks.length === 0 && !o.moveTo) return { ok: false, error: `Invalid patch: "*** Update File: ${o.path}" has no changes.`, ops: [] };
            for (const c of o.chunks) {
                if (c.oldLines.join('\n') === c.newLines.join('\n')) return { ok: false, error: `Invalid patch: a hunk for ${o.path} has no "-" or "+" lines.`, ops: [] };
            }
        }
    }
    return { ok: true, ops };
}

/** lines 안에서 pattern 줄 묶음을 start 부터 찾는다. 정확 → 줄 끝 공백 무시 → 앞뒤 공백 무시 순. */
function seekSequence(lines, pattern, start, eof) {
    if (pattern.length === 0) return start;
    if (pattern.length > lines.length) return -1;
    const modes = [(s) => s, (s) => s.trimEnd(), (s) => s.trim()];
    for (const norm of modes) {
        const pat = pattern.map(norm);
        const matchAt = (i) => {
            for (let j = 0; j < pat.length; j++) if (norm(lines[i + j]) !== pat[j]) return false;
            return true;
        };
        const lastStart = lines.length - pat.length;
        if (eof && lastStart >= start && matchAt(lastStart)) return lastStart;
        for (let i = start; i <= lastStart; i++) if (matchAt(i)) return i;
    }
    return -1;
}

function applyUpdateChunks(content, chunks, filePath) {
    const isCrLf = content.includes('\r\n');
    const lines = content.replace(/\r\n/g, '\n').split('\n');
    const hadTrailingNewline = lines.length > 1 && lines[lines.length - 1] === '';
    if (hadTrailingNewline) lines.pop();
    let cursor = 0;

    for (let c = 0; c < chunks.length; c++) {
        const chunk = chunks[c];
        const where = `hunk #${c + 1} of ${filePath}`;
        if (chunk.header) {
            let at = seekSequence(lines, [chunk.header], cursor, false);
            if (at === -1) at = seekSequence(lines, [chunk.header], 0, false);
            if (at === -1) return { ok: false, error: `${where}: the @@ line "${chunk.header}" was not found in the file.` };
            cursor = at + 1;
        }
        if (chunk.oldLines.length === 0) {
            const at = chunk.header ? cursor : lines.length;
            lines.splice(at, 0, ...chunk.newLines);
            cursor = at + chunk.newLines.length;
            continue;
        }
        let oldLines = chunk.oldLines;
        let newLines = chunk.newLines;
        let at = seekSequence(lines, oldLines, cursor, chunk.eof);
        if (at === -1 && oldLines[oldLines.length - 1] === '') {
            // 끝의 빈 문맥 줄은 파일 끝 개행을 가리키는 경우가 많다
            oldLines = oldLines.slice(0, -1);
            if (newLines[newLines.length - 1] === '') newLines = newLines.slice(0, -1);
            at = seekSequence(lines, oldLines, cursor, chunk.eof);
        }
        if (at === -1 && cursor > 0) at = seekSequence(lines, oldLines, 0, chunk.eof);
        if (at === -1) {
            const near = describeNearestMatch(lines.join('\n'), oldLines.join('\n'));
            return { ok: false, error: `${where}: the context/removed lines were not found in the file.${near}` };
        }
        lines.splice(at, oldLines.length, ...newLines);
        cursor = at + newLines.length;
    }

    let out = lines.join('\n');
    if (hadTrailingNewline || content === '') out += '\n';
    if (isCrLf) out = out.replace(/\n/g, '\r\n');
    return { ok: true, content: out };
}

/**
 * 패치를 메모리에서 적용한다 (디스크는 건드리지 않는다 → 호출자가 전부 성공했을 때만 기록).
 * readFile(path) 는 파일 내용 문자열, 없으면 null 을 돌려준다.
 * 반환: { ok, changes: [{ type: 'add'|'update'|'delete', path, moveTo, oldContent, newContent }], error }
 */
function applyPatch(patchText, readFile) {
    const parsed = parsePatch(patchText);
    if (!parsed.ok) return { ok: false, error: parsed.error, changes: [] };

    const virtual = new Map(); // path → 내용 (null = 삭제됨)
    const original = new Map();
    const read = (p) => {
        if (virtual.has(p)) return virtual.get(p);
        const v = readFile(p);
        const content = typeof v === 'string' ? v : null;
        original.set(p, content);
        return content;
    };
    const order = [];
    const touch = (p) => { if (!order.includes(p)) order.push(p); };

    // 같은 파일을 "a.txt" 와 "./a.txt" 처럼 다르게 적어도 한 파일로 다룬다 (아니면 뒤 수정이 앞 수정을 덮어쓴다).
    const normPath = (p) => String(p || '').replace(/\\/g, '/').replace(/^(?:\.\/)+/, '');
    for (const op of parsed.ops) {
        op.path = normPath(op.path);
        if (op.moveTo) op.moveTo = normPath(op.moveTo);
        const current = read(op.path);
        if (op.type === 'add') {
            if (current !== null) return { ok: false, error: `Cannot add ${op.path}: the file already exists. Use "*** Update File:" to change it.`, changes: [] };
            virtual.set(op.path, op.lines.join('\n') + (op.lines.length > 0 ? '\n' : ''));
            touch(op.path);
        } else if (op.type === 'delete') {
            if (current === null) return { ok: false, error: `Cannot delete ${op.path}: file not found.`, changes: [] };
            virtual.set(op.path, null);
            touch(op.path);
        } else {
            if (current === null) return { ok: false, error: `Cannot update ${op.path}: file not found. Use "*** Add File:" to create it.`, changes: [] };
            const res = applyUpdateChunks(current, op.chunks, op.path);
            if (!res.ok) return { ok: false, error: res.error, changes: [] };
            if (op.moveTo && op.moveTo !== op.path) {
                if (read(op.moveTo) !== null) return { ok: false, error: `Cannot move ${op.path} to ${op.moveTo}: the destination already exists.`, changes: [] };
                virtual.set(op.path, null);
                virtual.set(op.moveTo, res.content);
                touch(op.path);
                touch(op.moveTo);
            } else {
                virtual.set(op.path, res.content);
                touch(op.path);
            }
        }
    }

    const changes = [];
    for (const p of order) {
        const before = original.has(p) ? original.get(p) : null;
        const after = virtual.get(p);
        if (before === after) continue;
        changes.push({
            type: before === null ? 'add' : (after === null ? 'delete' : 'update'),
            path: p,
            oldContent: before,
            newContent: after
        });
    }
    if (changes.length === 0) return { ok: false, error: 'The patch changes nothing.', changes: [] };
    return { ok: true, changes };
}

// ───────────────────────────── 가벼운 문법 검사 (LSP 없이 동작) ─────────────────────────────

/** XML 정형성 검사 (pom.xml, MyBatis 매퍼, Spring 설정). 문제가 없으면 null. */
function checkXmlWellFormed(text) {
    const s = String(text || '');
    const lineOf = (idx) => s.slice(0, idx).split('\n').length;
    const stack = [];
    let i = 0;
    while (i < s.length) {
        const lt = s.indexOf('<', i);
        if (lt === -1) break;
        if (s.startsWith('<!--', lt)) {
            const end = s.indexOf('-->', lt + 4);
            if (end === -1) return `line ${lineOf(lt)}: comment is not closed (missing "-->")`;
            i = end + 3;
            continue;
        }
        if (s.startsWith('<![CDATA[', lt)) {
            const end = s.indexOf(']]>', lt + 9);
            if (end === -1) return `line ${lineOf(lt)}: CDATA section is not closed (missing "]]>")`;
            i = end + 3;
            continue;
        }
        if (s.startsWith('<?', lt)) {
            const end = s.indexOf('?>', lt + 2);
            if (end === -1) return `line ${lineOf(lt)}: processing instruction is not closed (missing "?>")`;
            i = end + 2;
            continue;
        }
        if (s.startsWith('<!', lt)) {
            // DOCTYPE (내부 서브셋 [ ... ] 포함 가능)
            let depth = 0;
            let j = lt + 2;
            for (; j < s.length; j++) {
                const ch = s[j];
                if (ch === '[') depth++;
                else if (ch === ']') depth--;
                else if (ch === '>' && depth <= 0) break;
            }
            if (j >= s.length) return `line ${lineOf(lt)}: declaration is not closed`;
            i = j + 1;
            continue;
        }
        const closing = s[lt + 1] === '/';
        const nameStart = lt + (closing ? 2 : 1);
        const nm = /^[A-Za-z_][\w:.\-]*/.exec(s.slice(nameStart, nameStart + 200));
        if (!nm) {
            return `line ${lineOf(lt)}: unescaped "<" in text (write &lt; or wrap the text in <![CDATA[ ... ]]>)`;
        }
        const name = nm[0];
        // 따옴표 안의 '>' 는 건너뛰며 태그 끝을 찾는다
        let j = nameStart + name.length;
        let quote = '';
        for (; j < s.length; j++) {
            const ch = s[j];
            if (quote) { if (ch === quote) quote = ''; }
            else if (ch === '"' || ch === '\'') quote = ch;
            else if (ch === '>') break;
            else if (ch === '<') return `line ${lineOf(lt)}: tag <${closing ? '/' : ''}${name}> is not closed before the next "<"`;
        }
        if (j >= s.length) return `line ${lineOf(lt)}: tag <${closing ? '/' : ''}${name}> is not closed${quote ? ' (unterminated attribute quote)' : ''}`;
        const selfClosing = s[j - 1] === '/';
        if (closing) {
            const top = stack.pop();
            if (!top) return `line ${lineOf(lt)}: closing tag </${name}> has no matching opening tag`;
            if (top.name !== name) return `line ${lineOf(lt)}: closing tag </${name}> does not match <${top.name}> opened at line ${top.line}`;
        } else if (!selfClosing) {
            stack.push({ name, line: lineOf(lt) });
        }
        i = j + 1;
    }
    if (stack.length > 0) {
        const top = stack[stack.length - 1];
        return `line ${top.line}: <${top.name}> is never closed`;
    }
    return null;
}

/** Java/C 계열 소스의 괄호 짝 검사 (문자열·문자·텍스트 블록·주석은 건너뛴다). 문제가 없으면 null. */
function checkBracketBalance(code) {
    const s = String(code || '');
    const pairs = { ')': '(', ']': '[', '}': '{' };
    const stack = [];
    let line = 1;
    for (let i = 0; i < s.length; i++) {
        const ch = s[i];
        if (ch === '\n') { line++; continue; }
        if (ch === '/' && s[i + 1] === '/') {
            const end = s.indexOf('\n', i);
            if (end === -1) break;
            i = end - 1;
            continue;
        }
        if (ch === '/' && s[i + 1] === '*') {
            const end = s.indexOf('*/', i + 2);
            if (end === -1) return `line ${line}: block comment is not closed`;
            line += s.slice(i, end).split('\n').length - 1;
            i = end + 1;
            continue;
        }
        if (ch === '"' && s.startsWith('"""', i)) {
            const end = s.indexOf('"""', i + 3);
            if (end === -1) return `line ${line}: text block is not closed`;
            line += s.slice(i, end).split('\n').length - 1;
            i = end + 2;
            continue;
        }
        if (ch === '"' || ch === '\'') {
            const startLine = line;
            let j = i + 1;
            for (; j < s.length; j++) {
                if (s[j] === '\\') { j++; continue; }
                if (s[j] === ch || s[j] === '\n') break;
            }
            if (j >= s.length || s[j] === '\n') return `line ${startLine}: string literal is not closed`;
            i = j;
            continue;
        }
        if (ch === '(' || ch === '[' || ch === '{') stack.push({ ch, line });
        else if (pairs[ch]) {
            const top = stack.pop();
            if (!top) return `line ${line}: unexpected "${ch}" with no matching "${pairs[ch]}"`;
            if (top.ch !== pairs[ch]) return `line ${line}: "${ch}" does not match "${top.ch}" opened at line ${top.line}`;
        }
    }
    if (stack.length > 0) {
        const top = stack[stack.length - 1];
        return `line ${top.line}: "${top.ch}" is never closed`;
    }
    return null;
}

/**
 * 확장자에 맞는 빠른 문법 검사. 반환: 오류 문자열 배열 (없으면 빈 배열).
 * 컴파일러/LSP 를 대체하지 않는다. 깨진 파일을 다음 단계로 넘기지 않기 위한 1차 방어선이다.
 */
function quickSyntaxCheck(filePath, content) {
    const p = String(filePath || '').toLowerCase();
    const text = String(content || '');
    const issues = [];
    if (/\.json$/.test(p) && !/(^|[\\/])(tsconfig|jsconfig)[^\\/]*\.json$|\.vscode[\\/]/.test(p)) {
        if (text.trim() !== '') {
            try { JSON.parse(text.replace(/^﻿/, '')); } catch (e) { issues.push(`JSON: ${e.message}`); }
        }
    } else if (/\.(xml|xsd|xsl|xslt|pom)$/.test(p)) {
        const err = checkXmlWellFormed(text);
        if (err) issues.push(`XML: ${err}`);
    } else if (/\.java$/.test(p)) {
        const err = checkBracketBalance(text);
        if (err) issues.push(`Java: ${err}`);
    }
    return issues;
}

// ───────────────────────────── Anthropic 스트리밍 누적기 ─────────────────────────────

/**
 * Anthropic Messages API 의 SSE 이벤트를 받아 OpenAI 형식 assistant 메시지로 조립한다.
 *   feed(event) 를 이벤트마다 호출하고, 끝나면 result() 를 읽는다.
 * handlers: { onText(chunk, full), onThinking(chunk, full) }
 * 스트림 중 error 이벤트가 오면 feed 가 예외를 던진다 (상위 재시도/우회 로직이 처리).
 */
class AnthropicStreamAccumulator {
    constructor(handlers = {}) {
        this.handlers = handlers;
        this.blocks = new Map(); // index → { type, text, id, name, json }
        this.usage = {};
        this.stopReason = '';
        this.text = '';
        this.thinking = '';
    }

    feed(event) {
        if (!event || typeof event.type !== 'string') return;
        switch (event.type) {
            case 'message_start': {
                const usage = event.message && event.message.usage;
                if (usage) this.usage = { ...this.usage, ...usage };
                break;
            }
            case 'content_block_start': {
                const cb = event.content_block || {};
                const block = { type: cb.type, text: '', id: cb.id || '', name: cb.name || '', json: '' };
                this.blocks.set(event.index, block);
                if (cb.type === 'text') {
                    // 텍스트 블록이 여러 개면 줄바꿈으로 잇는다 (비스트리밍 변환과 같은 규칙)
                    if (this.text) this.text += '\n';
                    if (cb.text) this._text(block, cb.text);
                }
                break;
            }
            case 'content_block_delta': {
                const block = this.blocks.get(event.index);
                const delta = event.delta || {};
                if (!block) break;
                if (delta.type === 'text_delta' && delta.text) this._text(block, delta.text);
                else if (delta.type === 'input_json_delta' && typeof delta.partial_json === 'string') block.json += delta.partial_json;
                else if (delta.type === 'thinking_delta' && delta.thinking) {
                    block.text += delta.thinking;
                    this.thinking += delta.thinking;
                    if (this.handlers.onThinking) this.handlers.onThinking(delta.thinking, this.thinking);
                }
                break;
            }
            case 'message_delta': {
                if (event.delta && event.delta.stop_reason) this.stopReason = event.delta.stop_reason;
                if (event.usage) this.usage = { ...this.usage, ...event.usage };
                break;
            }
            case 'error': {
                const err = event.error || {};
                const status = err.type === 'overloaded_error' ? 529 : (err.type === 'rate_limit_error' ? 429 : 500);
                throw new Error(`API error (${status}): ${err.type || 'error'}: ${err.message || 'stream error'}`);
            }
            default:
                break; // ping, content_block_stop, message_stop
        }
    }

    _text(block, chunk) {
        block.text += chunk;
        this.text += chunk;
        if (this.handlers.onText) this.handlers.onText(chunk, this.text);
    }

    result() {
        const toolCalls = [];
        const indexes = Array.from(this.blocks.keys()).sort((a, b) => a - b);
        for (const idx of indexes) {
            const b = this.blocks.get(idx);
            if (b.type !== 'tool_use') continue;
            toolCalls.push({
                id: b.id || `call_${idx}_${Date.now()}`,
                type: 'function',
                function: { name: b.name, arguments: b.json.trim() === '' ? '{}' : b.json }
            });
        }
        return {
            role: 'assistant',
            content: this.text,
            reasoning_content: this.thinking,
            tool_calls: toolCalls.length > 0 ? toolCalls : undefined,
            truncated: this.stopReason === 'max_tokens',
            usage: Object.keys(this.usage).length > 0 ? this.usage : null
        };
    }
}

// ───────────────────────────── 편집 실패 누적 / 검증 추적 ─────────────────────────────

/** 같은 파일에서 편집이 연달아 실패하면 점점 강한 안내를 붙인다. */
class EditFailureTracker {
    constructor() {
        this.failures = new Map();
    }

    /** 반환: 결과 뒤에 붙일 안내문 (없으면 ''). */
    record(filePath, succeeded) {
        const key = String(filePath || '').replace(/\\/g, '/').toLowerCase();
        if (!key) return '';
        if (succeeded) { this.failures.delete(key); return ''; }
        const n = (this.failures.get(key) || 0) + 1;
        this.failures.set(key, n);
        if (n === 2) {
            return `\n[hint] This is the 2nd failed edit of ${filePath} in a row. Your copy of the file is out of date: call read_file on it now and build the next edit from the text you get back.`;
        }
        if (n >= 3) {
            return `\n[hint] ${n} failed edits of ${filePath} in a row. Stop retrying the same kind of edit. Re-read the file, then either use a much smaller search block (2-4 distinctive lines) or rewrite the whole file with write_file.`;
        }
        return '';
    }

    reset() {
        this.failures.clear();
    }
}

/** 코드 파일을 고친 뒤 검증(빌드·테스트·진단)을 했는지 추적한다. */
class VerificationTracker {
    constructor() {
        this.unverified = new Set();
    }

    static isCodeFile(filePath) {
        return !/\.(md|markdown|txt|log|csv|svg|png|jpe?g|gif|ico|pdf|lock)$/i.test(String(filePath || ''));
    }

    edited(filePath) {
        if (filePath && VerificationTracker.isCodeFile(filePath)) this.unverified.add(String(filePath).replace(/\\/g, '/'));
    }

    verified() {
        this.unverified.clear();
    }

    pending() {
        return Array.from(this.unverified);
    }
}

module.exports = {
    similarity,
    reindentReplacement,
    changedRegionSnippet,
    parsePatch,
    applyPatch,
    checkXmlWellFormed,
    checkBracketBalance,
    quickSyntaxCheck,
    EditFailureTracker,
    VerificationTracker,
    AnthropicStreamAccumulator,
    estimateTokens,
    messageChars,
    totalChars,
    truncateMiddle,
    parseToolArguments,
    validateToolArguments,
    applyEdit,
    FileStateTracker,
    sanitizeToolPairs,
    compactMessages,
    renderTranscript,
    insertSummary,
    DoomLoopDetector,
    fetchWithRetry,
    abortableSleep,
    loadProjectRules,
    TodoList,
    globToRegExp,
    makeGlobMatcher,
    walkFiles,
    looksBinary,
    BINARY_EXT,
    DEFAULT_IGNORED_DIRS,
    DROPPED_RESULT
};
