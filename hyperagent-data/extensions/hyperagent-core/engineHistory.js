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

const { limitStopNote } = require('./rateLimit');

const DEFAULT_MAX_RUNS = 60;
const KEY_RE = /^[A-Za-z0-9_-]{1,80}$/;
const INDEX_FILE = 'index.json';

/** 예전 버전이 까닭을 뭉뚱그려 남긴 문구. 이 문구로 남은 실행은 답(reply)에 적힌 실제 오류로 까닭을 다시 낸다. */
const LEGACY_STOP_NOTE = 'LLM 연결이 끊겨 중간에 멈췄습니다.';
/**
 * 멈춘 까닭. 예전 기록이 "LLM 연결이 끊겨" 로만 남았으면 답 첫 줄의 "(API error (402): ...)" · "(fetch failed)" 로 실제 까닭을 낸다.
 * 근거(2026-12-09): 실제로는 Zero-Key 의 402 FREE_LIMIT 로 멈춘 실행이 통계에 "연결이 끊겨" 로 보여, 무엇을 해야 할지 알 수 없었다.
 */
function stopNoteOf(run) {
    const note = run && run.statusNote ? String(run.statusNote) : '';
    if (note !== LEGACY_STOP_NOTE || !run.reply) return note;
    const m = /\*\*\s*\(([\s\S]*?)\)\s*(?:\n|지금까지)/.exec(String(run.reply));
    return (m && limitStopNote(m[1])) || note;
}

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
        selection: run.selection || '',
        notice: run.notice || '',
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
        statusNote: stopNoteOf(run),
        mode: run.mode,
        model: run.model,
        selection: run.selection || '',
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

const ADVICE_MIN_RUNS = 3;      // 양쪽 모두 이만큼은 돌려 봤어야 견준다 (한두 번의 결과로 권하지 않는다)
const ADVICE_MIN_GAP = 0.25;    // 성공률이 이만큼은 벌어져야 권한다
/**
 * 가장 최근에 쓴 모델(current)보다 같은 작업 폴더에서 뚜렷이 잘 된 모델이 있으면 바꿔 보기를 권한다.
 * models: [{ name, runs, done, selection? }]. → { from, to, toSelection, fromRuns, fromDone, toRuns, toDone, ko } 또는 null.
 * toSelection 은 권하는 모델을 마지막으로 불렀던 엔진 항목이다 (예전 기록이라 모르면 ''). 화면은 이 값으로 "바꾸기" 단추를 띄운다.
 * 권하기만 한다: 모델을 바꾸는 것은 사용자가 한다.
 */
function modelAdvice(models, current) {
    const mine = current ? models.find(m => m.name === current) : null;
    if (!mine || mine.runs < ADVICE_MIN_RUNS) return null;
    const rate = (m) => m.done / m.runs;
    const better = models.filter(m => m !== mine && m.name !== '(모델 미상)' && m.runs >= ADVICE_MIN_RUNS && rate(m) - rate(mine) >= ADVICE_MIN_GAP)
        .sort((a, b) => rate(b) - rate(a) || b.runs - a.runs)[0];
    if (!better) return null;
    const pct = (m) => Math.round(rate(m) * 100);
    return {
        from: mine.name, to: better.name, toSelection: better.selection || '', fromRuns: mine.runs, fromDone: mine.done, toRuns: better.runs, toDone: better.done,
        ko: `최근에 쓴 ${mine.name} 은(는) ${mine.runs}건 중 ${mine.done}건(${pct(mine)}%)을 마쳤고, ${better.name} 은(는) ${better.runs}건 중 ${better.done}건(${pct(better)}%)을 마쳤습니다. 이 작업 폴더에서는 ${better.name} 을(를) 써 보세요.`
    };
}

/** 여러 실행에 걸친 통계. entries 는 list() 의 결과. */
function computeInsights(entries) {
    const runs = entries.length;
    const out = {
        runs, done: 0, stopped: 0, error: 0, successRate: 0,
        avgDurationMs: 0, avgTurns: 0, avgToolCalls: 0, tokensIn: 0, tokensOut: 0,
        toolCalls: 0, failedToolCalls: 0,
        failingTools: [], slowTools: [], busyTools: [], hotFiles: [], recent: [],
        models: [],        // 모델별 실행 수 · 성공률 · 평균 시간: 어느 모델(공급자)이 이 작업 폴더에서 잘 되는지
        stopReasons: [],   // 완료하지 못한 실행이 남긴 까닭(statusNote)을 많은 순으로
        modelAdvice: null  // 가장 최근에 쓴 모델보다 이 작업 폴더에서 뚜렷이 잘 된 모델이 있으면 그 제안 (없으면 null)
    };
    if (runs === 0) return out;
    const tools = {};
    const files = {};
    const models = {};
    const reasons = {};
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
        const m = models[e.model || ''] || (models[e.model || ''] = { name: e.model || '(모델 미상)', runs: 0, done: 0, ms: 0 });
        if (!m.selection && e.selection) m.selection = e.selection;   // entries 는 최신 순이라 처음 만난 값이 가장 최근에 고른 항목이다
        m.runs++; if (e.status === 'done') m.done++; m.ms += Math.max(0, (e.endedAt || e.startedAt) - e.startedAt);
        if (e.status !== 'done') {
            // 숫자(초 · 횟수 · 상태 코드 뒤의 값)는 지워 같은 까닭끼리 모은다
            const why = String(e.statusNote || '').replace(/\d+(\.\d+)?/g, 'N').replace(/\s+/g, ' ').trim().slice(0, 80) || (e.status === 'error' ? '(오류, 까닭 기록 없음)' : '(중단, 까닭 기록 없음)');
            reasons[why] = (reasons[why] || 0) + 1;
        }
    }
    out.models = Object.values(models).map(m => ({ name: m.name, runs: m.runs, done: m.done, successRate: m.done / m.runs, avgDurationMs: Math.round(m.ms / m.runs) })).sort((a, b) => b.runs - a.runs).slice(0, 5);
    out.modelAdvice = modelAdvice(Object.values(models), entries[0] && entries[0].model);
    out.stopReasons = Object.entries(reasons).map(([name, n]) => ({ name, runs: n })).sort((a, b) => b.runs - a.runs).slice(0, 5);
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

const TOOL_NAME_RE = /^[A-Za-z][A-Za-z0-9_.-]{0,47}$/;
const TOOL_ADVICE = {
    edit_file: ['Re-read the file with read_file right before editing and copy the exact current text into search.', '수정 직전에 read_file 로 다시 읽고 현재 내용을 그대로 search 에 넣도록 안내합니다.'],
    apply_patch: ['Re-read the target files first and make sure the context lines match the current content exactly.', '대상 파일을 먼저 다시 읽고 문맥 줄을 현재 내용과 똑같이 맞추도록 안내합니다.'],
    write_file: ['Check that the target path is inside the workspace and that the parent folder exists.', '대상 경로가 작업 폴더 안인지, 상위 폴더가 있는지 확인하도록 안내합니다.'],
    run_terminal_command: ['Check the command and the working directory, and read the error output before running the same command again.', '명령과 작업 폴더를 확인하고, 같은 명령을 다시 돌리기 전에 오류 출력을 읽도록 안내합니다.'],
    read_file: ['Confirm the path with list_directory or glob_files before reading.', '읽기 전에 list_directory 나 glob_files 로 경로를 확인하도록 안내합니다.']
};
const DEFAULT_ADVICE = ['Check the arguments and the target path before calling it.', '호출 전에 인자와 대상 경로를 확인하도록 안내합니다.'];

/**
 * 최근 실행에서 되풀이된 문제를 다음 실행의 지침으로 바꾼다.
 * 반환: [{ kind, tool, calls, failed, runs, prompt(모델에게 줄 영어 문장), ko(화면에 보일 설명) }] (최대 max 개)
 *
 * 지침에는 도구 이름과 횟수만 넣는다. 도구가 돌려준 오류 문장은 넣지 않는다
 * (파일 · 명령 출력에서 온 글이 시스템 지침에 섞여 들어가는 것을 막는다).
 */
function computeLessons(entries, options = {}) {
    const recent = entries.slice(0, options.window || 20);
    const max = options.max || 3;
    const minFailed = options.minFailed || 3;
    const tools = {};
    let loops = 0;
    let turnLimit = 0;
    for (const e of recent) {
        for (const [name, t] of Object.entries(e.tools || {})) {
            if (!TOOL_NAME_RE.test(name)) continue;
            const a = tools[name] || (tools[name] = { tool: name, calls: 0, failed: 0 });
            a.calls += t.n; a.failed += t.fail;
        }
        if (e.status === 'stopped' && /반복/.test(e.statusNote || '')) loops++;
        if (e.status === 'stopped' && /턴 한도/.test(e.statusNote || '')) turnLimit++;
    }
    const lessons = [];
    const failing = Object.values(tools).filter(t => t.failed >= minFailed && t.failed / t.calls >= 0.3).sort((a, b) => b.failed - a.failed);
    for (const t of failing.slice(0, 2)) {
        const advice = TOOL_ADVICE[t.tool] || DEFAULT_ADVICE;
        lessons.push({
            kind: 'tool', tool: t.tool, calls: t.calls, failed: t.failed,
            prompt: `- ${t.tool} failed ${t.failed} of ${t.calls} calls in recent runs. ${advice[0]}`,
            ko: `${t.tool} 이(가) 최근 ${t.calls}회 중 ${t.failed}회 실패했습니다. ${advice[1]}`
        });
    }
    if (loops >= 2) lessons.push({
        kind: 'loop', runs: loops,
        prompt: `- ${loops} recent runs were stopped for repeating the same tool call. When a call fails twice, change the approach instead of retrying it.`,
        ko: `최근 ${loops}개 실행이 같은 도구 호출을 반복하다 중단됐습니다. 두 번 실패하면 방법을 바꾸도록 안내합니다.`
    });
    if (turnLimit >= 2) lessons.push({
        kind: 'turn-limit', runs: turnLimit,
        prompt: `- ${turnLimit} recent runs hit the turn limit. Plan the steps with update_todo_list first and do not re-read files you have already read.`,
        ko: `최근 ${turnLimit}개 실행이 턴 한도에 걸렸습니다. 먼저 작업 목록을 세우고 이미 읽은 파일을 다시 읽지 않도록 안내합니다.`
    });
    return lessons.slice(0, max);
}

const mdCell = (v) => String(v === undefined || v === null ? '' : v).replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
const mdSecs = (ms) => { ms = Math.max(0, ms || 0); return ms < 1000 ? `${Math.round(ms)}ms` : ms < 60000 ? `${(ms / 1000).toFixed(1)}초` : `${Math.floor(ms / 60000)}분 ${Math.round(ms % 60000 / 1000)}초`; };
const mdTime = (ts) => { const d = new Date(ts); const p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`; };

/** 실행 하나를 마크다운 보고서로 만든다. 도구 결과(파일 내용 · 명령 출력)는 넣지 않는다. */
function runReportMarkdown(run) {
    if (!run) return '';
    const label = { running: '실행 중', done: '완료', stopped: '중단됨', error: '오류' };
    const end = run.endedAt || Date.now();
    let calls = 0;
    let failed = 0;
    for (const t of run.turns) for (const x of t.tools) { calls++; if (x.ok === false) failed++; }
    const lines = [];
    lines.push('# 코딩 엔진 실행 보고서', '');
    lines.push(`- **요청**: ${redact(run.prompt) || '(내용 없음)'}`);
    lines.push(`- **결과**: ${label[run.status] || run.status}${run.statusNote ? ` — ${redact(run.statusNote)}` : ''}`);
    lines.push(`- **시작**: ${mdTime(run.startedAt)} · **소요**: ${mdSecs(end - run.startedAt)}`);
    lines.push(`- **모드 / 모델**: ${[run.mode, run.model].filter(Boolean).join(' / ') || '-'}`);
    lines.push('', '## 요약', '', '| 턴 | 도구 호출 | 실패 | 변경한 파일 | 토큰 (입력 / 출력) |', '|---|---|---|---|---|');
    lines.push(`| ${run.turns.length ? run.turns[run.turns.length - 1].n : 0}${run.maxTurns ? ` / ${run.maxTurns}` : ''} | ${calls} | ${failed} | ${run.files.length} | ${run.tokensIn || 0} / ${run.tokensOut || 0} |`);
    if (run.reply) lines.push('', '## 최종 답변', '', redact(run.reply));
    if (run.todos && run.todos.length) {
        lines.push('', '## 작업 목록', '');
        for (const t of run.todos) lines.push(`- [${t.status === 'completed' ? 'x' : ' '}] ${redact(t.content)}${t.status === 'in_progress' ? ' (진행 중)' : ''}`);
    }
    lines.push('', '## 턴별 진행', '', '| 턴 | 단계 | 대상 | 결과 | 소요 |', '|---|---|---|---|---|');
    if (run.droppedTurns) lines.push(`| … | 앞선 ${run.droppedTurns}개 턴 생략 | | | |`);
    for (const t of run.turns) {
        lines.push(`| ${t.n} | LLM 응답${t.note ? ` (${mdCell(t.note)})` : ''} | ${(t.tokensIn || t.tokensOut) ? `토큰 ${t.tokensIn || 0} / ${t.tokensOut || 0}` : ''} | ${t.llmEndedAt ? '완료' : '응답 없음'} | ${mdSecs((t.llmEndedAt || t.endedAt || end) - t.startedAt)} |`);
        for (const x of t.tools) {
            lines.push(`| | \`${mdCell(x.name)}\` | ${mdCell(redact(x.hint))} | ${x.ok === true ? '성공' : x.ok === false ? '**실패**' : '미완료'} | ${mdSecs((x.endedAt || end) - x.startedAt)} |`);
        }
    }
    const errors = [];
    for (const t of run.turns) for (const x of t.tools) if (x.ok === false && x.error) errors.push(`- 턴 ${t.n} \`${x.name}\`: ${mdCell(redact(x.error))}`);
    if (errors.length) lines.push('', '## 실패한 호출', '', ...errors);
    if (run.files.length) {
        lines.push('', `## 변경한 파일 (${run.files.length})`, '');
        for (const f of run.files) lines.push(`- \`${f}\``);
    }
    lines.push('', '---', `HyperAgent 코딩 엔진이 ${mdTime(Date.now())} 에 만든 보고서입니다. 도구가 읽은 파일 내용과 명령 출력은 포함하지 않습니다.`, '');
    return lines.join('\n');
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
            // 예전 문구로 남은 항목만 실행 파일을 다시 읽어 실제 까닭으로 고친다 (몇 건뿐이라 목록 전체를 다시 만들지 않는다)
            if (index) {
                for (const e of index) {
                    if (e.statusNote !== LEGACY_STOP_NOTE) continue;
                    try { e.statusNote = stopNoteOf(JSON.parse(fs.readFileSync(this._file(e.key), 'utf8'))); } catch (err) { /* 그대로 둔다 */ }
                }
            }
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
            if (run && run.statusNote) run.statusNote = stopNoteOf(run);   // 지난 실행을 다시 볼 때도 실제 까닭으로
            return run && Array.isArray(run.turns) ? run : null;
        } catch (e) {
            return null;
        }
    }

    insights() {
        return computeInsights(this.list());
    }

    /** 최근 실행에서 되풀이된 문제 → 다음 실행의 지침. */
    lessons(options) {
        return computeLessons(this.list(), options);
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

module.exports = { EngineHistory, getEngineHistory, computeInsights, modelAdvice, computeLessons, runReportMarkdown, redact, toStored, toEntry };
