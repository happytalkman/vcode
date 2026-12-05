/**
 * EngineDiagramChannel - 코딩 엔진 진행 상황을 웹뷰(사이드바 · 에디터 패널)로 보내는 통로 (vscode 비의존)
 *
 * 웹뷰는 서버나 브라우저 없이 메시지로만 주고받는다.
 *
 *   확장 → 웹뷰   { type: 'engineTraceUpdate', state, viewing, live, renderer, archify, historyOn, historyVersion }
 *                     기록이 바뀔 때마다 (모아서 보냄). viewing 이 있으면 state 는 지난 실행이고 live 는 지금 실행의 요약.
 *                 { type: 'engineDiagramHtml', view, html, engine, version, error, requestId }
 *                 { type: 'engineHistory', runs, total, insights, version }
 *                 { type: 'engineToolDetail', requestId, detail }
 *   웹뷰 → 확장   { type: 'engineDiagramSubscribe' }                     현재 상태를 바로 달라
 *                 { type: 'engineDiagramRender', view, requestId }       Archify 그림을 달라 (보고 있는 실행의 것)
 *                 { type: 'engineHistoryList' }                          지난 실행 목록과 통계를 달라
 *                 { type: 'engineHistorySelect', key }                   지난 실행을 본다 (key 가 없으면 실시간으로)
 *                 { type: 'engineHistoryClear' }                         기록을 모두 지운다
 *                 { type: 'engineToolDetail', turn, index, requestId }   도구 호출 하나의 상세
 *                 { type: 'engineHistoryPrompt' }                        보고 있는 실행의 요청문을 달라 (다시 실행용) → enginePrefillPrompt
 *                 { type: 'engineReportExport' }                         보고 있는 실행을 마크다운 보고서로 저장 → engineReportSaved
 *
 * post 는 메시지를 웹뷰로 보내는 함수(webview.postMessage), getHistory 는 작업 폴더의 EngineHistory 를 돌려주는 함수.
 */

const { sharedEngineTrace, snapshotOf, toolDetailOf } = require('./engineTrace');
const { getArchifyBridge } = require('./archifyBridge');
const { renderEngineDiagram } = require('./engineDiagram');
const { runReportMarkdown } = require('./engineHistory');
const fs = require('fs');
const path = require('path');

const MESSAGE_TYPES = new Set(['engineDiagramSubscribe', 'engineDiagramRender', 'engineHistoryList', 'engineHistorySelect', 'engineHistoryClear', 'engineToolDetail', 'engineHistoryPrompt', 'engineReportExport']);
/** 지난 실행을 볼 때 쓰는 version. 실시간 기록의 version(0부터 올라감)과 겹치지 않게 한다. */
const VIEW_VERSION_BASE = 1e9;
const HISTORY_LIST_LIMIT = 30;

function rendererLabel(status) {
    if (status.installed) return `Archify ${status.version}`;
    if (status.installing) return 'Archify 내려받는 중…';
    if (status.lastError) return '내장 화면 (Archify 사용 불가)';
    return 'Archify 준비 중';
}

class EngineDiagramChannel {
    constructor(options = {}) {
        this.post = options.post;
        this.trace = options.trace || sharedEngineTrace;
        this.bridge = options.bridge || getArchifyBridge();
        this.getHistory = typeof options.getHistory === 'function' ? options.getHistory : () => null;
        // getReportDir: 보고서를 둘 폴더를 돌려주는 함수, onReportSaved: 저장한 뒤 부르는 함수(에디터에서 열기 등)
        this.getReportDir = typeof options.getReportDir === 'function' ? options.getReportDir : () => '';
        this.onReportSaved = typeof options.onReportSaved === 'function' ? options.onReportSaved : null;
        this.throttleMs = options.throttleMs === undefined ? 120 : options.throttleMs;
        this.timer = null;
        this.lastSentAt = 0;
        this.disposed = false;
        this.viewKey = null;  // 보고 있는 지난 실행 (null 이면 실시간)
        this.viewRun = null;
        this.viewSeq = 0;
        this.unsubscribe = this.trace.onChange(() => this._schedule());
    }

    _history() {
        try { return this.getHistory() || null; } catch (e) { return null; }
    }

    /** 변경이 몰려와도 throttleMs 에 한 번만 보낸다. 마지막 상태는 반드시 나간다. */
    _schedule() {
        if (this.disposed || this.timer) return;
        const wait = Math.max(0, this.throttleMs - (Date.now() - this.lastSentAt));
        this.timer = setTimeout(() => { this.timer = null; this.sendState(); }, wait);
        if (this.timer.unref) this.timer.unref();
    }

    _send(message) {
        if (this.disposed || typeof this.post !== 'function') return;
        try {
            const res = this.post(message);
            if (res && typeof res.then === 'function') res.then(() => {}, () => {});
        } catch (e) { /* 웹뷰가 닫혔다 */ }
    }

    _viewVersion() { return VIEW_VERSION_BASE + this.viewSeq; }

    sendState() {
        this.lastSentAt = Date.now();
        const archify = this.bridge.status();
        const history = this._history();
        this._send({
            type: 'engineTraceUpdate',
            state: this.viewRun ? snapshotOf(this.viewRun, this._viewVersion()) : this.trace.snapshot(),
            viewing: this.viewRun ? this.viewKey : null,
            live: this.viewRun ? this.trace.summary() : null,
            renderer: rendererLabel(archify),
            archify,
            historyOn: Boolean(history),
            historyVersion: history ? history.version : 0
        });
    }

    sendHistory() {
        const history = this._history();
        if (!history) {
            this._send({ type: 'engineHistory', runs: [], total: 0, insights: null, version: 0, enabled: false });
            return;
        }
        const all = history.list();
        const runs = all.slice(0, HISTORY_LIST_LIMIT).map(e => ({
            key: e.key, prompt: e.prompt, status: e.status, startedAt: e.startedAt, endedAt: e.endedAt,
            turns: e.turns, toolCalls: e.toolCalls, failed: e.failed, files: e.files, tokensIn: e.tokensIn, tokensOut: e.tokensOut
        }));
        this._send({ type: 'engineHistory', runs, total: all.length, insights: history.insights(), lessons: history.lessons().map(l => l.ko), version: history.version, enabled: true });
    }

    /** 웹뷰가 보낸 메시지를 처리한다. 이 통로의 메시지가 아니면 false. */
    async handle(data) {
        if (!data || !MESSAGE_TYPES.has(data.type)) return false;
        switch (data.type) {
            case 'engineDiagramSubscribe':
                this.sendState();
                return true;

            case 'engineHistoryList':
                this.sendHistory();
                return true;

            case 'engineHistorySelect': {
                const history = this._history();
                const run = data.key && history ? history.load(data.key) : null;
                this.viewSeq++;
                this.viewRun = run;
                this.viewKey = run ? String(data.key) : null;
                this.sendState();
                return true;
            }

            case 'engineHistoryClear': {
                const history = this._history();
                if (history) history.clear();
                this.viewRun = null;
                this.viewKey = null;
                this.sendState();
                this.sendHistory();
                return true;
            }

            case 'engineHistoryPrompt': {
                // 저장된 요청문은 400자까지이고 키처럼 보이는 부분은 가려져 있다
                const run = this.viewRun || this.trace.run;
                const text = run ? String(run.prompt || '') : '';
                this._send({ type: 'enginePrefillPrompt', text, truncated: text.endsWith('…'), redacted: text.includes('[가림]') });
                return true;
            }

            case 'engineReportExport': {
                const run = this.viewRun || this.trace.run;
                let reportDir = '';
                try { reportDir = this.getReportDir() || ''; } catch (e) { reportDir = ''; }
                if (!run || !reportDir) {
                    this._send({ type: 'engineReportSaved', ok: false, error: !run ? '내보낼 실행 기록이 없습니다.' : '작업 폴더가 없어 보고서를 저장할 수 없습니다.' });
                    return true;
                }
                try {
                    fs.mkdirSync(reportDir, { recursive: true });
                    const d = new Date(run.startedAt);
                    const p = (n) => String(n).padStart(2, '0');
                    const name = `run-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}.md`;
                    const file = path.join(reportDir, name);
                    fs.writeFileSync(file, runReportMarkdown(run), 'utf8');
                    this._send({ type: 'engineReportSaved', ok: true, file, name });
                    if (this.onReportSaved) { try { this.onReportSaved(file); } catch (e) { /* 열기 실패는 무시 */ } }
                } catch (e) {
                    this._send({ type: 'engineReportSaved', ok: false, error: e.message });
                }
                return true;
            }

            case 'engineToolDetail': {
                // 지난 실행에는 인자 · 결과를 남기지 않으므로 오류 메시지만 나온다
                const detail = toolDetailOf(this.viewRun || this.trace.run, data.turn, data.index);
                this._send({ type: 'engineToolDetail', requestId: data.requestId, detail, stored: Boolean(this.viewRun) });
                return true;
            }

            default: {
                const view = data.view === 'timeline' ? 'timeline' : 'flow';
                const viewRun = this.viewRun;
                const viewVersion = this._viewVersion();
                let out;
                try {
                    out = await renderEngineDiagram(view, { trace: this.trace, bridge: this.bridge, run: viewRun || undefined });
                } catch (e) {
                    out = { html: '', engine: 'error', view, version: this.trace.version, error: e.message };
                }
                this._send({ type: 'engineDiagramHtml', view: out.view, html: out.html, engine: out.engine, version: viewRun ? viewVersion : out.version, error: out.error, requestId: data.requestId });
                // 처음 그릴 때 Archify 를 내려받았다면 표시(렌더러 이름)가 바뀌었을 수 있다
                this.sendState();
                return true;
            }
        }
    }

    dispose() {
        this.disposed = true;
        if (this.timer) { clearTimeout(this.timer); this.timer = null; }
        if (this.unsubscribe) { this.unsubscribe(); this.unsubscribe = null; }
    }
}

module.exports = { EngineDiagramChannel, rendererLabel, MESSAGE_TYPES, VIEW_VERSION_BASE };
