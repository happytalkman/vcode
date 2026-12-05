/**
 * EngineHistory - 코딩 엔진 실행 기록 보관소 (vscode 비의존)
 *
 * 끝난 실행을 작업 폴더의 .hyperagent/runs/ 에 JSON 으로 남긴다. 지난 실행을 다시 보고(다이어그램 포함),
 * 여러 실행에 걸친 통계(성공률, 자주 실패하는 도구, 느린 도구, 자주 고친 파일)를 낸다.
 *
 * 디스크에 남기는 것: 요청문(400자까지), 턴 · 도구 이름 · 대상(경로/명령 한 조각) · 성공 여부 · 시간,
 *                    실패한 도구의 오류 메시지 앞부분, 작업 목록, 변경한 파일 경로, 토큰 수.
 * 남기지 않는 것:    도구 인자 전체와 도구 결과(파일 내용, 명령 출력). 키처럼 보이는 문자열은 가린다.
 *
 * 환경 변수 HYPERAGENT_RUN_HISTORY=0 이면 저장하지 않는다.
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DEFAULT_MAX_RUNS = 60;
const KEY_RE = /^[A-Za-z0-9_-]{1,80}$/;
const INDEX_FILE = 'index.json';

/** 비밀 값처럼 보이는 부분을 가린다 (완벽한 탐지가 아니라, 흔한 형태만 막는 안전장치). */
function redact(text) {
    return String(text === undefined || text === null ? '' : text)
        .replace(/\b(sk-|ghp_|gho_|github_pat_|xox[abp]-|AKIA|AIza)[A-Za-z0-9_\-]{8,}/g, '[가림]')
        .replace(/\b(Bearer)\s+[A-Za-z0-9._\-]{12,}/gi, '$1 [가림]')
        .replace(/\b((?:api[_-]?key|access[_-]?key|secret|token|passwd|password|pwd)["']?\s*[:=]\s*)["']?[^\s"',;]{4,}/gi, '$1[가림]');
}

/** 디스크에 남길 형태로 줄인다. 도구 인자 · 결과는 뺀다. */
function toStored(run) {
    return {
        id: run.id,
        prompt: redact(run.prompt),
        mode: run.mode || '',
        model: run.model || '',
        maxTurns: run.maxTurns || 0,
        startedAt: run.startedAt,
        endedAt: run.endedAt,
        status: run.status,
        statusNote: redact(run.statusNote),
        droppedTurns: run.droppedTurns || 0,
        tokensIn: run.tokensIn || 0,
        tokensOut: run.tokensOut || 0,
        reply: redact(run.reply),
        todos: (run.todos || []).map(t => ({ content: redact(t.content), status: t.status })),
        files: (run.files || []).slice(),
        turns: (run.turns || []).map(t => ({
            n: t.n,
            startedAt: t.startedAt,
            llmEndedAt: t.llmEndedAt,
            endedAt: t.endedAt,
            note: t.note || '',
            tokensIn: t.tokensIn || 0,
            tokensOut: t.tokensOut || 0,
            tools: (t.tools || []).map(x => ({
                id: x.id,
                name: x.name,
                hint: redact(x.hint),
                startedAt: x.startedAt,
                endedAt: x.endedAt,
                ok: x.ok,
                error: x.ok === false ? redact(x.error) : ''
            }))
        }))
    };
}

/** 목록 · 통계에 쓰는 한 줄 요약. */
function toEntry(key, run) {
    const tools = {};
    let calls = 0;
    let failed = 0;
    for (const turn of run.turns) {
        for (const x of turn.tools) {
            calls++;
            const t = tools[x.name] || (tools[x.name] = { n: 0, fail: 0, ms: 0 });
            t.n++;
            if (x.ok === false) { t.fail++; failed++; }
            t.ms += Math.max(0, (x.endedAt || run.endedAt || x.startedAt) - x.startedAt);
        }
    }
    return {
        key,
        prompt: run.prompt,
        status: run.status,
        statusNote: run.statusNote,
        mode: run.mode,
        model: run.model,
        startedAt: run.startedAt,
        endedAt: run.endedAt,
        turns: run.turns.length ? run.turns[run.turns.length - 1].n : 0,
        toolCalls: calls,
        failed,
        files: run.files.length,
        fileList: run.files.slice(0, 40),
        tokensIn: run.tokensIn || 0,
        tokensOut: run.tokensOut || 0,
        tools
    };
}

/** 여러 실행에 걸친 통계. entries 는 list() 의 결과. */
function computeInsights(entries) {
    const runs = entries.length;
    const out = {
        runs, done: 0, stopped: 0, error: 0, successRate: 0,
        avgDurationMs: 0, avgTurns: 0, avgToolCalls: 0, tokensIn: 0, tokensOut: 0,
        toolCalls: 0, failedToolCalls: 0,
        failingTools: [], slowTools: [], busyTools: [], hotFiles: [], recent: []
    };
    if (runs === 0) return out;
    const tools = {};
    const files = {};
    let duration = 0;
    let turns = 0;
    for (const e of entries) {
        if (e.status === 'done') out.done++; else if (e.status === 'error') out.error++; else out.stopped++;
        duration += Math.max(0, (e.endedAt || e.startedAt) - e.startedAt);
        turns += e.turns || 0;
        out.toolCalls += e.toolCalls || 0;
        out.failedToolCalls += e.failed || 0;
        out.tokensIn += e.tokensIn || 0;
        out.tokensOut += e.tokensOut || 0;
        for (const [name, t] of Object.entries(e.tools || {})) {
            const a = tools[name] || (tools[name] = { name, calls: 0, failed: 0, ms: 0 });
            a.calls += t.n; a.failed += t.fail; a.ms += t.ms;
        }
        for (const f of e.fileList || []) files[f] = (files[f] || 0) + 1;
    }
    out.successRate = out.done / runs;
    out.avgDurationMs = Math.round(duration / runs);
    out.avgTurns = Math.round(turns / runs * 10) / 10;
    out.avgToolCalls = Math.round(out.toolCalls / runs * 10) / 10;
    const all = Object.values(tools).map(t => ({ name: t.name, calls: t.calls, failed: t.failed, failRate: t.calls ? t.failed / t.calls : 0, avgMs: t.calls ? Math.round(t.ms / t.calls) : 0 }));
    out.failingTools = all.filter(t => t.failed > 0).sort((a, b) => b.failed - a.failed || b.failRate - a.failRate).slice(0, 5);
    out.slowTools = all.filter(t => t.calls >= 2).sort((a, b) => b.avgMs - a.avgMs).slice(0, 5);
    out.busyTools = all.slice().sort((a, b) => b.calls - a.calls).slice(0, 5);
    out.hotFiles = Object.entries(files).map(([file, n]) => ({ file, runs: n })).filter(f => f.runs >= 2).sort((a, b) => b.runs - a.runs).slice(0, 5);
    out.recent = entries.slice(0, 12).map(e => e.status);
    return out;
}

class EngineHistory {
    constructor(options = {}) {
        this.dir = options.dir;
        this.maxRuns = options.maxRuns || DEFAULT_MAX_RUNS;
        this.index = null; // 최신이 앞
        this.version = 0;  // 저장 · 삭제할 때마다 올라간다 (화면이 목록을 다시 받을지 정한다)
    }

    _file(key) { return path.join(this.dir, `${key}.json`); }

    _writeJson(file, value) {
        const tmp = `${file}.${process.pid}.tmp`;
        fs.writeFileSync(tmp, JSON.stringify(value), 'utf8');
        fs.renameSync(tmp, file);
    }

    /** 목록 파일을 읽는다. 없거나 깨졌으면 실행 파일들로 다시 만든다. */
    _loadIndex() {
        if (this.index) return this.index;
        let index = null;
        try {
            const parsed = JSON.parse(fs.readFileSync(path.join(this.dir, INDEX_FILE), 'utf8'));
            if (Array.isArray(parsed)) index = parsed.filter(e => e && KEY_RE.test(String(e.key)) && fs.existsSync(this._file(e.key)));
        } catch (e) { /* 아래에서 다시 만든다 */ }
        if (!index) {
            index = [];
            let names = [];
            try { names = fs.readdirSync(this.dir); } catch (e) { /* 폴더가 아직 없다 */ }
            for (const name of names) {
                if (!name.endsWith('.json') || name === INDEX_FILE) continue;
                const key = name.slice(0, -5);
                if (!KEY_RE.test(key)) continue;
                try { index.push(toEntry(key, JSON.parse(fs.readFileSync(this._file(key), 'utf8')))); } catch (e) { /* 깨진 파일은 건너뛴다 */ }
            }
            index.sort((a, b) => b.startedAt - a.startedAt);
        }
        this.index = index;
        return index;
    }

    /** 끝난 실행을 저장한다. 반환: 저장 키 (저장하지 못했으면 null). 저장 실패가 실행을 막지 않는다. */
    save(run) {
        if (!this.dir || !run || run.status === 'running' || !run.startedAt) return null;
        try {
            fs.mkdirSync(this.dir, { recursive: true });
            const stored = toStored(run);
            const key = `${run.startedAt}-${crypto.randomBytes(3).toString('hex')}`;
            // 목록을 먼저 읽는다: 목록 파일이 없으면 폴더를 훑어 다시 만드는데, 새 파일을 먼저 쓰면 두 번 들어간다
            const index = this._loadIndex();
            this._writeJson(this._file(key), stored);
            index.unshift(toEntry(key, stored));
            index.sort((a, b) => b.startedAt - a.startedAt);
            while (index.length > this.maxRuns) {
                const old = index.pop();
                try { fs.unlinkSync(this._file(old.key)); } catch (e) { /* 이미 없다 */ }
            }
            this._writeJson(path.join(this.dir, INDEX_FILE), index);
            this.version++;
            return key;
        } catch (e) {
            return null;
        }
    }

    /** 최신이 앞인 목록. */
    list(limit = 0) {
        if (!this.dir) return [];
        const index = this._loadIndex();
        return limit > 0 ? index.slice(0, limit) : index.slice();
    }

    /** 저장된 실행 하나. 다이어그램 · 스냅샷 함수에 그대로 넘길 수 있다. */
    load(key) {
        if (!this.dir || !KEY_RE.test(String(key))) return null;
        try {
            const run = JSON.parse(fs.readFileSync(this._file(key), 'utf8'));
            return run && Array.isArray(run.turns) ? run : null;
        } catch (e) {
            return null;
        }
    }

    insights() {
        return computeInsights(this.list());
    }

    /** 기록을 모두 지운다. 반환: 지운 개수. */
    clear() {
        if (!this.dir) return 0;
        const index = this._loadIndex();
        let removed = 0;
        for (const e of index) {
            try { fs.unlinkSync(this._file(e.key)); removed++; } catch (err) { /* 이미 없다 */ }
        }
        try { fs.unlinkSync(path.join(this.dir, INDEX_FILE)); } catch (err) { /* 없다 */ }
        this.index = [];
        this.version++;
        return removed;
    }
}

const byRoot = new Map();
/** 작업 폴더의 보관소. 저장이 꺼져 있거나 작업 폴더가 없으면 null. */
function getEngineHistory(workspaceRoot) {
    if (!workspaceRoot || process.env.HYPERAGENT_RUN_HISTORY === '0') return null;
    const root = path.resolve(workspaceRoot);
    if (!byRoot.has(root)) byRoot.set(root, new EngineHistory({ dir: path.join(root, '.hyperagent', 'runs') }));
    return byRoot.get(root);
}

module.exports = { EngineHistory, getEngineHistory, computeInsights, redact, toStored, toEntry };
