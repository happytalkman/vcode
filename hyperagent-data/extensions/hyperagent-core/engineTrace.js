/**
 * EngineTrace - 코딩 엔진 실행 기록과 다이어그램 명세 (순수 · vscode 비의존 · 단위 테스트 가능)
 *
 * 에이전트 루프가 진행 상황을 여기에 기록한다:
 *   startRun → turnStart → llmEnd → toolStart/toolEnd … → finish
 * 기록은 Archify(https://github.com/tt-a1i/archify) 의 JSON 명세로 바꿔 다이어그램으로 그린다.
 *   toWorkflowSpec(run)   최근 턴과 도구 실행의 흐름도 (workflow)
 *   toWaterfallSpec(run)  LLM 응답·도구 호출의 소요 시간 (waterfall)
 *
 * 변경될 때마다 version 이 올라가므로, 화면은 version 만 보고 다시 그릴지 정한다.
 */

const MAX_TURNS_KEPT = 200;
const MAX_FILES_KEPT = 200;
/** workflow 명세의 열은 0~5 (6개) 까지다 */
const FLOW_MAX_COL = 5;

const clip = (text, max) => {
    const s = String(text === undefined || text === null ? '' : text).replace(/\s+/g, ' ').trim();
    return s.length > max ? s.slice(0, Math.max(1, max - 1)) + '…' : s;
};

/** 줄바꿈을 살린 채로 자른다 (도구 결과 미리보기용). */
const clipRaw = (text, max) => {
    const s = String(text === undefined || text === null ? '' : text).replace(/\r\n/g, '\n').trim();
    return s.length > max ? s.slice(0, max) + '\n… (' + (s.length - max) + '자 더 있음)' : s;
};

const seconds = (ms) => {
    if (!Number.isFinite(ms) || ms < 0) return '';
    if (ms < 1000) return `${Math.round(ms)}ms`;
    if (ms < 60000) return `${(ms / 1000).toFixed(1)}초`;
    return `${Math.floor(ms / 60000)}분 ${Math.round((ms % 60000) / 1000)}초`;
};

/** 도구 인자에서 사람이 알아볼 한 조각을 고른다 (파일 경로, 명령, 검색어 등). */
function safeJson(value) {
    if (value === undefined || value === null) return '';
    if (typeof value === 'string') return value;
    try { return JSON.stringify(value, null, 1); } catch (e) { return String(value); }
}

function argHint(args) {
    if (!args || typeof args !== 'object') return '';
    for (const key of ['file_path', 'path', 'command', 'query', 'pattern', 'domain_name', 'project_dir', 'target_dir', 'dir_path', 'sub_path', 'task', 'url']) {
        const v = args[key];
        if (typeof v === 'string' && v.trim()) return clip(v, 60);
    }
    return '';
}

/** 도구 결과가 실패인지 본다 (도구들은 실패를 "Error…", "[…실패]" 같은 문자열로 돌려준다). */
function looksFailed(result) {
    const text = String(result === undefined || result === null ? '' : result).trimStart().slice(0, 200);
    return /^(Error\b|SECURITY WARNING|Blocked by|Loop detected|\[[^\]]*실패)/.test(text);
}

class EngineTrace {
    constructor() {
        this.run = null;
        this.version = 0;
        this.listeners = new Set();
        this.runCounter = 0;
    }

    _touch() {
        this.version++;
        for (const fn of this.listeners) {
            try { fn(this.version); } catch (e) { /* 화면 쪽 오류가 실행을 막지 않게 한다 */ }
        }
    }

    /** 변경 알림을 받는다. 반환한 함수를 부르면 해제된다. */
    onChange(fn) {
        this.listeners.add(fn);
        return () => this.listeners.delete(fn);
    }

    startRun(info = {}) {
        this.run = {
            id: `run_${++this.runCounter}`,
            prompt: clip(info.prompt, 400),
            mode: info.mode || '',
            model: info.model || '',
            selection: info.selection || '',   // 사용자가 고른 엔진 항목 (예: zero-key/openai). model 은 그 항목이 실제로 부른 모델 이름이다
            notice: '',                         // 고른 엔진 대신 다른 엔진으로 돈 까닭 (예: 키가 없어 Zero-Key 로 대신 실행)
            maxTurns: Number(info.maxTurns) || 0,
            startedAt: Date.now(),
            endedAt: 0,
            status: 'running', // running | done | stopped | error
            statusNote: '',
            turns: [],
            droppedTurns: 0,
            todos: [],
            files: [],
            reply: '',
            tokensIn: 0,
            tokensOut: 0
        };
        this._touch();
        return this.run.id;
    }

    /** 이번 턴에 부른 모델과, 그 모델을 고른 엔진 항목(selection). 둘은 늘 함께 바뀐다. */
    setModel(model, selection) {
        if (!this.run || !model) return;
        const sel = selection ? String(selection) : this.run.selection;
        if (this.run.model === String(model) && this.run.selection === sel) return;
        this.run.model = String(model);
        this.run.selection = sel || '';
        this._touch();
    }

    /** 이번 턴에 고른 엔진 대신 다른 엔진이 돌았다면 그 알림. 빈 값이면 지운다 (키를 넣고 이어 가면 사라진다). */
    setNotice(text) {
        if (!this.run) return;
        const next = clip(text || '', 200);
        if (this.run.notice === next) return;
        this.run.notice = next;
        this._touch();
    }

    _turn(n) {
        const run = this.run;
        if (!run) return null;
        let turn = run.turns.find(t => t.n === n);
        if (!turn) {
            turn = { n, startedAt: Date.now(), llmEndedAt: 0, endedAt: 0, note: '', tokensIn: 0, tokensOut: 0, tools: [] };
            run.turns.push(turn);
            if (run.turns.length > MAX_TURNS_KEPT) { run.turns.shift(); run.droppedTurns++; }
        }
        return turn;
    }

    turnStart(n) {
        if (!this.run || this.run.status !== 'running') return;
        const prev = this.run.turns[this.run.turns.length - 1];
        if (prev && !prev.endedAt) prev.endedAt = Date.now();
        this._turn(n);
        this._touch();
    }

    /** LLM 응답을 받았다. note 는 '최종 답변' 같은 짧은 설명. */
    llmEnd(n, info = {}) {
        const turn = this._turn(n);
        if (!turn) return;
        turn.llmEndedAt = Date.now();
        if (info.note) turn.note = clip(info.note, 40);
        // usage: 이 턴의 LLM 호출이 쓴 토큰 { promptTokens, completionTokens }
        if (info.usage) {
            const tin = Math.max(0, Number(info.usage.promptTokens) || 0);
            const tout = Math.max(0, Number(info.usage.completionTokens) || 0);
            this.run.tokensIn += tin - turn.tokensIn;
            this.run.tokensOut += tout - turn.tokensOut;
            turn.tokensIn = tin;
            turn.tokensOut = tout;
        }
        this._touch();
    }

    toolStart(n, call = {}) {
        const turn = this._turn(n);
        if (!turn) return;
        turn.tools.push({
            id: String(call.id || `call_${turn.tools.length + 1}`),
            name: clip(call.name || 'unknown', 48),
            hint: argHint(call.args),
            args: clipRaw(safeJson(call.args), 600),
            startedAt: Date.now(),
            endedAt: 0,
            ok: null,
            preview: '',
            error: ''
        });
        this._touch();
    }

    toolEnd(n, callId, result) {
        const turn = this._turn(n);
        if (!turn) return;
        const tool = turn.tools.find(t => t.id === String(callId) && !t.endedAt);
        if (!tool) return;
        tool.endedAt = Date.now();
        tool.ok = !looksFailed(result);
        tool.preview = clipRaw(result, 800);
        if (!tool.ok) tool.error = clip(result, 240);
        this._touch();
    }

    setTodos(items) {
        if (!this.run) return;
        this.run.todos = (Array.isArray(items) ? items : []).slice(0, 50).map(i => ({ content: clip(i && i.content, 120), status: (i && i.status) || 'pending' }));
        this._touch();
    }

    fileEdited(relPath) {
        if (!this.run || !relPath) return;
        const p = String(relPath).replace(/\\/g, '/');
        if (this.run.files.includes(p)) return;
        this.run.files.push(p);
        if (this.run.files.length > MAX_FILES_KEPT) this.run.files.shift();
        this._touch();
    }

    finish(status = 'done', info = {}) {
        const run = this.run;
        if (!run || run.status !== 'running') return;
        const now = Date.now();
        run.status = status;
        run.statusNote = clip(info.note, 160);
        run.reply = clip(info.reply, 400);
        run.endedAt = now;
        for (const turn of run.turns) {
            if (!turn.endedAt) turn.endedAt = now;
            // 끝나지 못한 도구 호출은 성공·실패 없이(미완료) 닫는다
            for (const tool of turn.tools) if (!tool.endedAt) tool.endedAt = now;
        }
        this._touch();
    }

    /** 화면(사이드바 · 에디터 패널)에 그대로 보내는 현재 상태. */
    snapshot(options = {}) {
        return snapshotOf(this.run, this.version, options);
    }

    /** 화면이 폴링하는 요약. */
    summary() {
        return summaryOf(this.run, this.version);
    }

    /** 도구 호출 하나의 상세 (인자 · 결과 미리보기). 진행 중인 실행의 것만 메모리에 있다. */
    toolDetail(turnN, index) {
        return toolDetailOf(this.run, turnN, index);
    }
}

/** 실행 하나의 요약. run 이 없으면 hasRun: false. */
function summaryOf(run, version = 0) {
    if (!run) return { version, hasRun: false };
    const tools = run.turns.reduce((n, t) => n + t.tools.length, 0);
    const failed = run.turns.reduce((n, t) => n + t.tools.filter(x => x.ok === false).length, 0);
    return {
        version,
        hasRun: true,
        runId: run.id,
        status: run.status,
        statusNote: run.statusNote,
        prompt: run.prompt,
        turn: run.turns.length ? run.turns[run.turns.length - 1].n : 0,
        maxTurns: run.maxTurns,
        toolCalls: tools,
        failedToolCalls: failed,
        filesChanged: run.files.length,
        tokensIn: run.tokensIn || 0,
        tokensOut: run.tokensOut || 0,
        elapsedMs: (run.endedAt || Date.now()) - run.startedAt
    };
}

/**
 * 요약 + 최근 턴 · 작업 목록 · 변경 파일. 메시지로 자주 보내므로 크기를 제한한다
 * (최근 maxTurns 턴, 파일 30개; 도구의 인자 · 결과는 넣지 않고 따로 요청해서 받는다).
 */
function snapshotOf(run, version = 0, options = {}) {
    const base = summaryOf(run, version);
    if (!run) return { ...base, now: Date.now() };
    const maxTurns = options.maxTurns || 30;
    const turns = run.turns.slice(-maxTurns).map(t => ({
        n: t.n,
        startedAt: t.startedAt,
        llmEndedAt: t.llmEndedAt,
        endedAt: t.endedAt,
        note: t.note,
        tokensIn: t.tokensIn || 0,
        tokensOut: t.tokensOut || 0,
        tools: t.tools.map(x => ({ name: x.name, hint: x.hint, ok: x.ok, startedAt: x.startedAt, endedAt: x.endedAt }))
    }));
    return {
        ...base,
        now: Date.now(),
        mode: run.mode,
        model: run.model,
        notice: run.notice || '',
        startedAt: run.startedAt,
        endedAt: run.endedAt,
        reply: run.reply,
        hiddenTurns: (run.droppedTurns || 0) + Math.max(0, run.turns.length - maxTurns),
        turns,
        todos: run.todos.map(t => ({ content: t.content, status: t.status })),
        files: run.files.slice(-30),
        hiddenFiles: Math.max(0, run.files.length - 30)
    };
}

function toolDetailOf(run, turnN, index) {
    if (!run) return null;
    const turn = run.turns.find(t => t.n === Number(turnN));
    const tool = turn && turn.tools[Number(index)];
    if (!tool) return null;
    return {
        turn: turn.n,
        index: Number(index),
        name: tool.name,
        hint: tool.hint,
        ok: tool.ok,
        running: !tool.endedAt,
        durationMs: (tool.endedAt || Date.now()) - tool.startedAt,
        args: tool.args || '',
        preview: tool.preview || '',
        error: tool.error || ''
    };
}

const STATUS_LABEL = { running: '실행 중', done: '완료', stopped: '중단됨', error: '오류' };

function statusLine(run, now) {
    const last = run.turns[run.turns.length - 1];
    const turnText = last ? `턴 ${last.n}${run.maxTurns ? `/${run.maxTurns}` : ''}` : '준비 중';
    return `${STATUS_LABEL[run.status] || run.status} · ${turnText} · ${seconds((run.endedAt || now) - run.startedAt)}`;
}

function turnSublabel(turn, run, now) {
    if (turn.note) return turn.note;
    if (!turn.llmEndedAt) return run.status === 'running' ? 'LLM 응답 대기' : '응답 없음';
    const running = turn.tools.some(t => !t.endedAt);
    if (running) return '도구 실행 중';
    const took = seconds((turn.endedAt || now) - turn.startedAt);
    return turn.tools.length ? `도구 ${turn.tools.length}회 · ${took}` : took;
}

/**
 * 최근 턴과 도구 실행의 흐름도 (Archify workflow 명세).
 * 열이 6개뿐이라 요청 + 최근 턴만 보여주고, 그 앞의 턴은 한 칸으로 묶는다.
 */
function toWorkflowSpec(run, options = {}) {
    if (!run) return null;
    const now = options.now || Date.now();
    const turns = run.turns;
    const slots = FLOW_MAX_COL; // 열 1~5
    let shown = turns;
    let earlier = null;
    if (turns.length > slots) {
        shown = turns.slice(turns.length - (slots - 1));
        const hidden = turns.slice(0, turns.length - (slots - 1));
        earlier = {
            from: hidden[0].n,
            to: hidden[hidden.length - 1].n,
            tools: hidden.reduce((n, t) => n + t.tools.length, 0),
            failed: hidden.reduce((n, t) => n + t.tools.filter(x => x.ok === false).length, 0)
        };
    }

    const nodes = [];
    const edges = [];
    const mainPath = ['request'];
    nodes.push({ id: 'request', lane: 'user', col: 0, type: 'external', label: '요청', sublabel: clip(run.prompt, 22) || '(내용 없음)', explanation: run.prompt || undefined });

    let prevId = 'request';
    let col = 1;
    if (earlier) {
        nodes.push({
            id: 'earlier', lane: 'agent', col, type: 'backend',
            label: earlier.from === earlier.to ? `턴 ${earlier.from}` : `턴 ${earlier.from}–${earlier.to}`,
            sublabel: `도구 ${earlier.tools}회${earlier.failed ? ` · 실패 ${earlier.failed}` : ''}`
        });
        edges.push({ id: 'e-request-earlier', from: 'request', to: 'earlier' });
        mainPath.push('earlier');
        prevId = 'earlier';
        col++;
    }

    const lastTurn = shown[shown.length - 1];
    for (const turn of shown) {
        const id = `turn${turn.n}`;
        const isCurrent = run.status === 'running' && turn === lastTurn;
        const node = { id, lane: 'agent', col, type: 'backend', label: `턴 ${turn.n}`, sublabel: turnSublabel(turn, run, now) };
        if (isCurrent) { node.emphasis = true; node.tag = '진행 중'; }
        nodes.push(node);
        edges.push({ id: `e-${prevId}-${id}`, from: prevId, to: id, ...(isCurrent ? { variant: 'emphasis' } : {}) });
        mainPath.push(id);

        if (turn.tools.length > 0) {
            const failed = turn.tools.filter(t => t.ok === false).length;
            const running = turn.tools.filter(t => !t.endedAt).length;
            const okCount = turn.tools.filter(t => t.ok === true).length;
            // 실행 중인 도구가 있으면 그것을, 아니면 실패한 것을, 아니면 첫 도구를 대표로 보여준다
            const lead = turn.tools.find(t => !t.endedAt) || turn.tools.find(t => t.ok === false) || turn.tools[0];
            const more = turn.tools.length - 1;
            const parts = [];
            if (running) parts.push(`실행 중 ${running}`);
            if (okCount) parts.push(`성공 ${okCount}`);
            if (failed) parts.push(`실패 ${failed}`);
            const toolNode = {
                id: `tools${turn.n}`, lane: 'tools', col,
                type: failed ? 'security' : 'messagebus',
                label: clip(lead.name, 16) + (more > 0 ? ` +${more}` : ''),
                sublabel: parts.join(' · ') || '미완료',
                explanation: turn.tools.map(t => `${t.ok === false ? '✗' : t.ok === true ? '✓' : '…'} ${t.name}${t.hint ? ` (${t.hint})` : ''}${t.endedAt ? ` — ${seconds(t.endedAt - t.startedAt)}` : ''}`).join('\n').slice(0, 1100)
            };
            if (failed) toolNode.tag = '오류';
            if (running && isCurrent) toolNode.emphasis = true;
            nodes.push(toolNode);
            edges.push({ id: `e-${id}-tools${turn.n}`, from: id, to: `tools${turn.n}`, ...(failed ? { role: 'error' } : (running && isCurrent ? { variant: 'emphasis' } : {})) });
        }
        prevId = id;
        col++;
    }

    if (run.status !== 'running') {
        // 끝난 실행: 결과를 사용자 줄의 마지막 열에 둔다 (턴이 없으면 요청 다음 열)
        const resultCol = Math.min(FLOW_MAX_COL, Math.max(1, col - 1));
        nodes.push({
            id: 'result', lane: 'user', col: resultCol,
            type: run.status === 'done' ? 'frontend' : 'security',
            label: run.status === 'done' ? '최종 답변' : (STATUS_LABEL[run.status] || run.status),
            sublabel: clip(run.status === 'done' ? run.reply : (run.statusNote || run.reply), 22) || seconds(run.endedAt - run.startedAt),
            explanation: (run.statusNote || run.reply) || undefined
        });
        edges.push({ id: `e-${prevId}-result`, from: prevId, to: 'result', ...(run.status === 'done' ? { variant: 'emphasis' } : { role: 'error' }) });
        mainPath.push('result');
    }

    const cards = [];
    const allTools = turns.reduce((n, t) => n + t.tools.length, 0);
    const allFailed = turns.reduce((n, t) => n + t.tools.filter(x => x.ok === false).length, 0);
    cards.push({
        dot: run.status === 'running' ? 'cyan' : run.status === 'done' ? 'emerald' : 'rose',
        title: '진행 상태',
        items: [
            statusLine(run, now),
            `도구 호출 ${allTools}회${allFailed ? ` (실패 ${allFailed}회)` : ''}`,
            ...(run.model ? [`모델: ${clip(run.model, 60)}`] : []),
            ...(run.mode ? [`모드: ${run.mode}`] : [])
        ]
    });
    if (run.todos.length > 0) {
        const mark = { pending: '[ ]', in_progress: '[~]', completed: '[x]' };
        const open = run.todos.filter(t => t.status !== 'completed').length;
        cards.push({
            dot: open ? 'amber' : 'emerald',
            title: `작업 목록 (${run.todos.length - open}/${run.todos.length})`,
            items: run.todos.slice(0, 8).map(t => `${mark[t.status] || '[ ]'} ${clip(t.content, 70)}`).concat(run.todos.length > 8 ? [`… 외 ${run.todos.length - 8}개`] : [])
        });
    }
    if (run.files.length > 0) {
        cards.push({
            dot: 'violet',
            title: `변경한 파일 (${run.files.length})`,
            items: run.files.slice(-8).map(f => clip(f, 78)).concat(run.files.length > 8 ? [`… 외 ${run.files.length - 8}개`] : [])
        });
    }

    return {
        schema_version: 2,
        diagram_type: 'workflow',
        meta: {
            title: 'HyperAgent 코딩 엔진 진행 상황',
            subtitle: `${clip(run.prompt, 90) || '(요청 없음)'} · ${statusLine(run, now)}`,
            output: 'engine-flow.html',
            animation: run.status === 'running' ? 'trace' : 'none',
            visual_preset: 'signal-flow'
        },
        lanes: [
            { id: 'user', label: '사용자' },
            { id: 'agent', label: '에이전트 (LLM 턴)' },
            { id: 'tools', label: '도구 실행' }
        ],
        // 주 경로는 두 단계 이상일 때만 쓸 수 있다 (막 시작한 실행에는 요청 하나뿐이다)
        ...(mainPath.length >= 2 ? { mainPath } : {}),
        nodes: nodes.map(n => { const out = { ...n }; if (out.explanation === undefined) delete out.explanation; return out; }),
        edges,
        cards
    };
}

/**
 * LLM 응답과 도구 호출의 소요 시간 (Archify waterfall 명세). 최근 호출 위주로 maxSpans 개까지.
 */
function toWaterfallSpec(run, options = {}) {
    if (!run) return null;
    const now = options.now || Date.now();
    const maxSpans = options.maxSpans || 60;
    const t0 = run.startedAt;
    const at = (ms) => Math.max(0, Math.round(ms - t0));
    const total = Math.max(1, at(run.endedAt || now));

    const children = [];
    for (const turn of run.turns) {
        const llmEnd = turn.llmEndedAt || turn.endedAt || now;
        children.push({
            id: `llm${turn.n}`,
            name: `턴 ${turn.n} · LLM 응답`,
            service: 'LLM',
            start: at(turn.startedAt),
            end: Math.max(at(turn.startedAt) + 1, at(llmEnd)),
            parent: 'run',
            ...(turn.llmEndedAt ? {} : { status: run.status === 'running' ? 'incomplete' : 'cancelled' }),
            ...(turn.note ? { detail: turn.note } : {})
        });
        turn.tools.forEach((tool, idx) => {
            const end = tool.endedAt || now;
            children.push({
                id: `tool${turn.n}_${idx + 1}`,
                name: clip(`${tool.name}${tool.hint ? ` ${tool.hint}` : ''}`, 64),
                service: '도구',
                start: at(tool.startedAt),
                end: Math.max(at(tool.startedAt) + 1, at(end)),
                parent: 'run',
                status: tool.ok === true ? 'ok' : tool.ok === false ? 'error' : (run.status === 'running' ? 'incomplete' : 'cancelled'),
                detail: `턴 ${turn.n}`
            });
        });
    }
    const dropped = Math.max(0, children.length - (maxSpans - 1));
    const kept = dropped ? children.slice(dropped) : children;

    return {
        schema_version: 1,
        diagram_type: 'waterfall',
        meta: {
            title: 'HyperAgent 코딩 엔진 소요 시간',
            subtitle: `${clip(run.prompt, 90) || '(요청 없음)'} · ${statusLine(run, now)}${dropped ? ` · 앞선 ${dropped}건 생략` : ''}`,
            output: 'engine-timeline.html',
            evidence: 'measured',
            unit: 'ms'
        },
        spans: [
            {
                id: 'run',
                name: '실행 전체',
                service: '엔진',
                start: 0,
                end: total,
                status: run.status === 'running' ? 'incomplete' : run.status === 'done' ? 'ok' : run.status === 'stopped' ? 'cancelled' : 'error'
            },
            ...kept
        ]
    };
}

/** 프로세스 안에서 공유하는 기록 (에이전트가 쓰고, 미리보기 서버가 읽는다). */
const sharedEngineTrace = new EngineTrace();

module.exports = { EngineTrace, sharedEngineTrace, toWorkflowSpec, toWaterfallSpec, summaryOf, snapshotOf, toolDetailOf, looksFailed, argHint, FLOW_MAX_COL };
