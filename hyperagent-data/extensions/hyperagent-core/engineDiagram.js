/**
 * EngineDiagram - 코딩 엔진 진행 상황 다이어그램 (vscode 비의존)
 *
 * engineTrace 의 실행 기록을 Archify 로 그린다. Archify 를 쓸 수 없으면(내려받기 실패 등)
 * 같은 내용을 내장 화면으로 보여준다.
 *
 *   renderEngineDiagram(view)   'flow'(흐름도) | 'timeline'(소요 시간) → { html, engine, error }
 *   livePageHtml()              다이어그램을 감싸고 진행에 맞춰 새로 고치는 페이지
 */

const { sharedEngineTrace, toWorkflowSpec, toWaterfallSpec } = require('./engineTrace');
const { getArchifyBridge } = require('./archifyBridge');

const VIEWS = {
    flow: { type: 'workflow', label: '흐름도', build: toWorkflowSpec },
    timeline: { type: 'waterfall', label: '소요 시간', build: toWaterfallSpec }
};

const esc = (v) => String(v === undefined || v === null ? '' : v).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', '\'': '&#39;' }[ch]));
const STATUS_LABEL = { running: '실행 중', done: '완료', stopped: '중단됨', error: '오류' };
const secs = (ms) => (ms < 1000 ? `${Math.max(0, Math.round(ms))}ms` : `${(ms / 1000).toFixed(1)}초`);

const BASE_STYLE = `
  :root { color-scheme: light dark; }
  body { margin: 0; font: 14px/1.5 system-ui, -apple-system, "Segoe UI", "Malgun Gothic", sans-serif; background: #f4f7fa; color: #16202b; }
  @media (prefers-color-scheme: dark) { body { background: #10161d; color: #e6edf3; } .card, table { background: #18212b !important; border-color: #2b3947 !important; } th { background: #1f2a36 !important; } }
  .wrap { max-width: 1100px; margin: 0 auto; padding: 24px; }
  h1 { font-size: 20px; margin: 0 0 4px; }
  .sub { color: #64748b; margin: 0 0 16px; }
  .card { background: #fff; border: 1px solid #d8e1ea; border-radius: 12px; padding: 14px 16px; margin: 0 0 14px; }
  .note { border-left: 4px solid #d97706; }
  table { width: 100%; border-collapse: collapse; background: #fff; border: 1px solid #d8e1ea; border-radius: 12px; overflow: hidden; }
  th, td { text-align: left; padding: 7px 10px; border-bottom: 1px solid #e6edf3; vertical-align: top; }
  th { background: #eef3f8; font-weight: 600; }
  .ok { color: #047857; } .fail { color: #be123c; font-weight: 600; } .run { color: #0369a1; font-weight: 600; }
  code { font-family: ui-monospace, Consolas, monospace; font-size: 12.5px; }
  ul { margin: 6px 0 0; padding-left: 20px; }
`;

function emptyHtml() {
    return `<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8"><title>코딩 엔진 진행 상황</title><style>${BASE_STYLE}</style></head><body><div class="wrap">
<h1>코딩 엔진 진행 상황</h1>
<div class="card">아직 실행 기록이 없습니다. 에이전트에게 작업을 시키면 진행 상황이 여기에 그려집니다.</div>
</div></body></html>`;
}

/** Archify 없이 보여주는 내장 화면 (같은 내용의 표). */
function fallbackHtml(run, reason) {
    if (!run) return emptyHtml();
    const now = Date.now();
    const rows = [];
    for (const turn of run.turns) {
        const llmMs = (turn.llmEndedAt || turn.endedAt || now) - turn.startedAt;
        rows.push(`<tr><td>턴 ${turn.n}</td><td>LLM 응답${turn.note ? ` · ${esc(turn.note)}` : ''}</td><td class="${turn.llmEndedAt ? 'ok' : 'run'}">${turn.llmEndedAt ? '완료' : (run.status === 'running' ? '대기 중' : '중단')}</td><td>${secs(llmMs)}</td></tr>`);
        for (const tool of turn.tools) {
            const cls = tool.ok === true ? 'ok' : tool.ok === false ? 'fail' : 'run';
            const text = tool.ok === true ? '성공' : tool.ok === false ? '실패' : (tool.endedAt ? '미완료' : '실행 중');
            rows.push(`<tr><td></td><td><code>${esc(tool.name)}</code>${tool.hint ? ` <span class="sub">${esc(tool.hint)}</span>` : ''}</td><td class="${cls}">${text}</td><td>${secs((tool.endedAt || now) - tool.startedAt)}</td></tr>`);
        }
    }
    const mark = { pending: '[ ]', in_progress: '[~]', completed: '[x]' };
    const last = run.turns[run.turns.length - 1];
    return `<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8"><title>코딩 엔진 진행 상황</title><style>${BASE_STYLE}</style></head><body><div class="wrap">
<h1>코딩 엔진 진행 상황</h1>
<p class="sub">${esc(run.prompt || '(요청 없음)')}</p>
${reason ? `<div class="card note">Archify 다이어그램을 그리지 못해 표로 보여줍니다. <span class="sub">${esc(reason)}</span></div>` : ''}
<div class="card"><b>${esc(STATUS_LABEL[run.status] || run.status)}</b> · 턴 ${last ? last.n : 0}${run.maxTurns ? `/${run.maxTurns}` : ''} · ${secs((run.endedAt || now) - run.startedAt)}${run.statusNote ? ` · ${esc(run.statusNote)}` : ''}</div>
<table><thead><tr><th style="width:70px">턴</th><th>단계</th><th style="width:90px">상태</th><th style="width:90px">소요</th></tr></thead><tbody>
${rows.join('\n') || '<tr><td colspan="4">아직 진행된 턴이 없습니다.</td></tr>'}
</tbody></table>
${run.todos.length ? `<div class="card" style="margin-top:14px"><b>작업 목록</b><ul>${run.todos.map(t => `<li><code>${mark[t.status] || '[ ]'}</code> ${esc(t.content)}</li>`).join('')}</ul></div>` : ''}
${run.files.length ? `<div class="card" style="margin-top:14px"><b>변경한 파일 (${run.files.length})</b><ul>${run.files.slice(-30).map(f => `<li><code>${esc(f)}</code></li>`).join('')}</ul></div>` : ''}
</div></body></html>`;
}

/**
 * 현재 실행 기록을 다이어그램 HTML 로 만든다.
 * 반환: { html, engine: 'archify' | 'builtin' | 'empty', view, version, error }
 */
async function renderEngineDiagram(view = 'flow', options = {}) {
    const trace = options.trace || sharedEngineTrace;
    const bridge = options.bridge || getArchifyBridge();
    const def = VIEWS[view] || VIEWS.flow;
    const viewName = VIEWS[view] ? view : 'flow';
    const version = trace.version;
    // options.run: 저장해 둔 지난 실행을 그린다 (없으면 지금 실행)
    const run = options.run || trace.run;
    if (!run) return { html: emptyHtml(), engine: 'empty', view: viewName, version, error: '' };

    const spec = def.build(run);
    const res = await bridge.render(def.type, spec);
    if (res.ok) return { html: res.html, engine: 'archify', view: viewName, version, error: '' };
    return { html: fallbackHtml(run, res.error), engine: 'builtin', view: viewName, version, error: res.error };
}

/**
 * 진행에 맞춰 다이어그램을 새로 고치는 페이지.
 * 상태(JSON)를 1초마다 확인하고, 기록이 바뀌면 새 다이어그램을 뒤에서 받아 다 그려진 뒤에 바꿔 끼운다.
 */
function livePageHtml(options = {}) {
    const statePath = options.statePath || '/api/v1/engine-diagram/state';
    const framePath = options.framePath || '/engine-diagram/frame';
    return `<!DOCTYPE html>
<html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>HyperAgent 코딩 엔진 진행 상황</title>
<style>
  :root { color-scheme: light dark; }
  html, body { height: 100%; margin: 0; }
  body { display: flex; flex-direction: column; font: 14px/1.4 system-ui, -apple-system, "Segoe UI", "Malgun Gothic", sans-serif; background: #f4f7fa; color: #16202b; }
  header { display: flex; align-items: center; gap: 12px; padding: 10px 16px; background: #fff; border-bottom: 1px solid #d8e1ea; flex-wrap: wrap; }
  .dot { width: 10px; height: 10px; border-radius: 50%; background: #94a3b8; flex: none; }
  .dot.running { background: #0891b2; animation: pulse 1.2s ease-in-out infinite; }
  .dot.done { background: #059669; } .dot.error, .dot.stopped { background: #e11d48; }
  @keyframes pulse { 50% { opacity: .35; } }
  #status { font-weight: 600; }
  #detail { color: #64748b; flex: 1; min-width: 200px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .tabs { display: flex; gap: 4px; }
  .tabs button { font: inherit; padding: 5px 12px; border-radius: 8px; border: 1px solid #cbd5e1; background: transparent; color: inherit; cursor: pointer; }
  .tabs button[aria-pressed="true"] { background: #0f172a; color: #fff; border-color: #0f172a; }
  .tabs button:focus-visible { outline: 2px solid #0891b2; outline-offset: 2px; }
  #engine { color: #64748b; font-size: 12px; }
  main { position: relative; flex: 1; }
  iframe { position: absolute; inset: 0; width: 100%; height: 100%; border: 0; background: transparent; }
  iframe.hidden { visibility: hidden; }
  @media (prefers-color-scheme: dark) { body { background: #10161d; color: #e6edf3; } header { background: #18212b; border-color: #2b3947; } .tabs button[aria-pressed="true"] { background: #e6edf3; color: #10161d; border-color: #e6edf3; } }
  @media (prefers-reduced-motion: reduce) { .dot.running { animation: none; } }
</style></head>
<body>
<header>
  <span class="dot" id="dot" aria-hidden="true"></span>
  <span id="status" role="status" aria-live="polite">불러오는 중</span>
  <span id="detail"></span>
  <div class="tabs" role="group" aria-label="보기 선택">
    <button type="button" data-view="flow" aria-pressed="true">흐름도</button>
    <button type="button" data-view="timeline" aria-pressed="false">소요 시간</button>
  </div>
  <span id="engine"></span>
</header>
<main>
  <iframe id="frameA" title="코딩 엔진 다이어그램"></iframe>
  <iframe id="frameB" class="hidden" title="코딩 엔진 다이어그램 (준비 중)" aria-hidden="true"></iframe>
</main>
<script>
(function () {
  var STATE = ${JSON.stringify(statePath)}, FRAME = ${JSON.stringify(framePath)};
  var LABEL = { running: '실행 중', done: '완료', stopped: '중단됨', error: '오류' };
  var view = (new URLSearchParams(location.search).get('view') === 'timeline') ? 'timeline' : 'flow';
  var shown = -1, wanted = -1, loading = false, changedAt = 0, front = document.getElementById('frameA'), back = document.getElementById('frameB');
  var dot = document.getElementById('dot'), statusEl = document.getElementById('status'), detail = document.getElementById('detail'), engineEl = document.getElementById('engine');

  function secs(ms) { return ms < 1000 ? Math.round(ms) + 'ms' : ms < 60000 ? (ms / 1000).toFixed(1) + '초' : Math.floor(ms / 60000) + '분 ' + Math.round(ms % 60000 / 1000) + '초'; }
  function setTabs() {
    document.querySelectorAll('.tabs button').forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.view === view)); });
  }
  function load(version) {
    if (loading) return;
    loading = true;
    var target = back;
    target.onload = function () {
      target.onload = null;
      target.classList.remove('hidden'); target.removeAttribute('aria-hidden');
      front.classList.add('hidden'); front.setAttribute('aria-hidden', 'true');
      var t = front; front = back; back = t;
      shown = version; loading = false;
    };
    target.onerror = function () { loading = false; };
    target.src = FRAME + '?view=' + view + '&v=' + version + '&t=' + Date.now();
    // 응답이 오지 않아도 다음 갱신이 막히지 않게 한다
    setTimeout(function () { if (loading && target.onload) { loading = false; } }, 30000);
  }
  function tick() {
    fetch(STATE, { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (s) {
      if (!s.hasRun) {
        dot.className = 'dot'; statusEl.textContent = '실행 기록 없음'; detail.textContent = '에이전트에게 작업을 시키면 진행 상황이 그려집니다.';
      } else {
        dot.className = 'dot ' + s.status;
        statusEl.textContent = (LABEL[s.status] || s.status) + ' · 턴 ' + s.turn + (s.maxTurns ? '/' + s.maxTurns : '') + ' · ' + secs(s.elapsedMs);
        detail.textContent = s.prompt + ' — 도구 ' + s.toolCalls + '회' + (s.failedToolCalls ? ' (실패 ' + s.failedToolCalls + ')' : '') + (s.filesChanged ? ', 파일 ' + s.filesChanged + '개 변경' : '');
        detail.title = s.prompt;
      }
      engineEl.textContent = s.renderer || '';
      if (s.version !== wanted) { wanted = s.version; changedAt = Date.now(); }
      // 변경이 잦을 때는 잠깐 모았다가 그린다. 끝난 실행은 바로 그린다.
      var settled = Date.now() - changedAt >= 700 || s.status !== 'running';
      if (wanted !== shown && !loading && settled) load(wanted);
    }).catch(function () {
      dot.className = 'dot'; statusEl.textContent = '서버에 연결할 수 없습니다';
    });
  }
  document.querySelectorAll('.tabs button').forEach(function (b) {
    b.addEventListener('click', function () {
      if (view === b.dataset.view) return;
      view = b.dataset.view; setTabs(); shown = -1;
      history.replaceState(null, '', location.pathname + '?view=' + view);
      if (!loading) load(wanted);
    });
  });
  setTabs(); tick(); setInterval(tick, 1000);
})();
</script>
</body></html>`;
}

/**
 * VS Code 에디터 패널용 페이지. 서버 없이 확장과 메시지로 주고받는다 (engineDiagramChannel 참고).
 * 겉모습은 브라우저용 페이지와 같고, 상태는 확장이 밀어 주며 그림은 요청해서 받아 srcdoc 으로 끼운다.
 */
const PANEL_SCRIPT = `
(function () {
  var vscode = acquireVsCodeApi();
  var LABEL = { running: '실행 중', done: '완료', stopped: '중단됨', error: '오류' };
  var saved = vscode.getState() || {};
  var view = (saved.view || document.body.getAttribute('data-view')) === 'timeline' ? 'timeline' : 'flow';
  var shown = -1, wanted = -1, loading = false, changedAt = 0, reqSeq = 0, pending = 0, state = null, offset = 0, viewing = false;
  var front = document.getElementById('frameA'), back = document.getElementById('frameB');
  var dot = document.getElementById('dot'), statusEl = document.getElementById('status'), detail = document.getElementById('detail'), engineEl = document.getElementById('engine');

  function secs(ms) { ms = Math.max(0, ms); return ms < 1000 ? Math.round(ms) + 'ms' : ms < 60000 ? (ms / 1000).toFixed(1) + '초' : Math.floor(ms / 60000) + '분 ' + Math.round(ms % 60000 / 1000) + '초'; }
  function setTabs() {
    document.querySelectorAll('.tabs button').forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.view === view)); });
  }
  function paint() {
    var s = state;
    if (!s || !s.hasRun) {
      dot.className = 'dot'; statusEl.textContent = '실행 기록 없음'; detail.textContent = '에이전트에게 작업을 시키면 진행 상황이 그려집니다.';
      return;
    }
    var elapsed = (s.endedAt || (Date.now() - offset)) - s.startedAt;
    dot.className = 'dot ' + s.status;
    statusEl.textContent = (viewing ? '지난 실행 · ' : '') + (LABEL[s.status] || s.status) + ' · 턴 ' + s.turn + (s.maxTurns ? '/' + s.maxTurns : '') + ' · ' + secs(elapsed);
    detail.textContent = s.prompt + ' — 도구 ' + s.toolCalls + '회' + (s.failedToolCalls ? ' (실패 ' + s.failedToolCalls + ')' : '') + (s.filesChanged ? ', 파일 ' + s.filesChanged + '개 변경' : '');
    detail.title = s.prompt;
  }
  function load(version) {
    if (loading) return;
    loading = true; pending = ++reqSeq;
    vscode.postMessage({ type: 'engineDiagramRender', view: view, requestId: pending });
    var mine = pending;
    // 응답이 오지 않아도 다음 갱신이 막히지 않게 한다
    setTimeout(function () { if (loading && pending === mine) loading = false; }, 90000);
  }
  function maybeLoad() {
    if (!state) return;
    // 변경이 잦을 때는 잠깐 모았다가 그린다. 끝난 실행은 바로 그린다.
    var settled = Date.now() - changedAt >= 700 || state.status !== 'running';
    if (wanted !== shown && !loading && settled) load(wanted);
  }
  window.addEventListener('message', function (event) {
    var msg = event.data || {};
    if (msg.type === 'engineTraceUpdate') {
      state = msg.state; viewing = !!msg.viewing; offset = Date.now() - (state.now || Date.now());
      engineEl.textContent = msg.renderer || '';
      if (state.version !== wanted) { wanted = state.version; changedAt = Date.now(); }
      paint(); maybeLoad();
    } else if (msg.type === 'engineDiagramHtml') {
      if (msg.requestId !== pending) return;
      if (msg.view !== view || !msg.html) { loading = false; maybeLoad(); return; }
      var target = back, version = msg.version;
      target.onload = function () {
        target.onload = null;
        target.classList.remove('hidden'); target.removeAttribute('aria-hidden');
        front.classList.add('hidden'); front.setAttribute('aria-hidden', 'true');
        var t = front; front = back; back = t;
        shown = version; loading = false;
        maybeLoad();
      };
      target.srcdoc = msg.html;
    } else if (msg.type === 'engineDiagramSetView' && (msg.view === 'flow' || msg.view === 'timeline') && msg.view !== view) {
      view = msg.view; setTabs(); shown = -1; vscode.setState({ view: view }); loading = false; load(wanted);
    }
  });
  document.querySelectorAll('.tabs button').forEach(function (b) {
    b.addEventListener('click', function () {
      if (view === b.dataset.view) return;
      view = b.dataset.view; setTabs(); shown = -1; vscode.setState({ view: view });
      loading = false; load(wanted);
    });
  });
  setTabs(); paint();
  setInterval(function () { if (state && state.hasRun && state.status === 'running') paint(); maybeLoad(); }, 500);
  vscode.postMessage({ type: 'engineDiagramSubscribe' });
})();
`;

function webviewPanelHtml(options = {}) {
    const view = options.view === 'timeline' ? 'timeline' : 'flow';
    return livePageHtml()
        .replace(/<script>[\s\S]*<\/script>/, () => `<script>${PANEL_SCRIPT}</script>`)
        .replace('<body>', () => `<body data-view="${view}">`);
}

module.exports = { renderEngineDiagram, livePageHtml, webviewPanelHtml, fallbackHtml, emptyHtml, VIEWS };
