/**
 * HyperAgent Studio (Electron) 점검.
 *
 *   node test-desktop.cjs          1부: vscode 대역 + 실제 확장 구동 (일반 Node, 창 없음)
 *   node test-desktop.cjs --app    1부 + 2부: 실제 Electron 앱을 띄워 화면까지 점검 (창이 잠깐 뜬다)
 */
const path = require('path');
const fs = require('fs');
const os = require('os');
const cp = require('child_process');
const NodeEvents = require('events');

const EXTENSION_DIR = path.join(__dirname, '..', 'hyperagent-data', 'extensions', 'hyperagent-core');
const WITH_APP = process.argv.includes('--app');
let passed = 0;
const failures = [];
function check(name, cond, detail) {
    if (cond) { passed++; console.log(`  ✓ ${name}`); }
    else { failures.push(name); console.log(`  ✗ ${name}${detail !== undefined ? ' — ' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) : ''}`); }
}
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
async function waitFor(fn, timeoutMs, stepMs = 250) {
    const end = Date.now() + timeoutMs;
    for (;;) {
        try { const v = await fn(); if (v) return v; } catch (e) { /* 다시 */ }
        if (Date.now() > end) return null;
        await sleep(stepMs);
    }
}
function makeWorkspace(tag) {
    const dir = fs.mkdtempSync(path.join(process.env.TEMP || os.tmpdir(), `hyperagent-desktop-${tag}-`));
    fs.mkdirSync(path.join(dir, 'src'));
    fs.writeFileSync(path.join(dir, 'src', 'math.js'), 'export function add(a, b) {\n  return a + b;\n}\n');
    fs.writeFileSync(path.join(dir, 'README.md'), '# demo\n');
    return dir;
}

// ───────────────────────── 1부: 대역 ─────────────────────────
async function shimTests() {
    console.log('\n[1] vscode 대역 (일반 Node)');
    const { createVscodeShim, installVscodeModule } = require('./vscode-shim.cjs');
    const workspaceRoot = makeWorkspace('shim');
    const dataDir = path.join(workspaceRoot, '.desktop-data');
    fs.mkdirSync(dataDir);
    const calls = [];
    const logs = [];
    const stateData = {};
    let editorState = null;
    const events = new NodeEvents();
    const panels = [];
    const host = {
        workspaceRoot, dataDir, events,
        log: (m) => logs.push(m),
        state: { get: (k, f) => (k in stateData ? stateData[k] : f), set: (k, v) => { if (v === undefined) delete stateData[k]; else stateData[k] = v; }, keys: () => Object.keys(stateData) },
        dialog: async (o) => { calls.push(['dialog', o]); return o.items[0]; },
        toast: (type, message) => calls.push(['toast', type, message]),
        input: async (o) => { calls.push(['input', o]); return '입력값'; },
        pick: async (items) => { calls.push(['pick', items]); return 1; },
        openFile: async (p, o) => calls.push(['openFile', p, o]),
        openVirtual: async (d) => calls.push(['openVirtual', d]),
        getActiveEditor: () => editorState,
        applyEditorText: async (p, text) => { calls.push(['applyEditorText', p, text]); if (editorState) editorState.text = text; },
        createPanel: (o) => {
            const panel = { options: o, html: '', posted: [], listeners: [], disposeListeners: [] };
            panels.push(panel);
            return { setHtml: (h) => { panel.html = h; }, post: (m) => panel.posted.push(m), onMessage: (fn) => panel.listeners.push(fn), reveal: () => {}, dispose: () => panel.disposeListeners.forEach(fn => fn()), onDispose: (fn) => panel.disposeListeners.push(fn), setTitle: () => {} };
        },
        openExternal: async (url) => calls.push(['openExternal', url]),
        setStatusItem: (id, item) => calls.push(['status', id, item]),
        runInTerminal: (name, command) => calls.push(['terminal', name, command])
    };
    const shim = createVscodeShim(host);
    const vscode = shim.api;

    // 자료형
    const file = path.join(workspaceRoot, 'src', 'math.js');
    const uri = vscode.Uri.file(file);
    check('Uri.file ↔ fsPath 왕복', uri.fsPath === path.normalize(file) && uri.scheme === 'file', uri.fsPath);
    check('Uri.parse 가 스킴 · 경로 · 질의를 나눈다', (() => { const u = vscode.Uri.parse('hyperagent-diff://a/b/c.txt?x=1'); return u.scheme === 'hyperagent-diff' && u.authority === 'a' && u.path === '/b/c.txt' && u.query === 'x=1'; })());
    check('Uri.joinPath', vscode.Uri.joinPath(vscode.Uri.file(workspaceRoot), 'src', 'math.js').fsPath === path.normalize(file));
    check('Range 는 시작 · 끝을 정렬한다', (() => { const r = new vscode.Range(3, 2, 1, 0); return r.start.line === 1 && r.end.line === 3 && !r.isEmpty; })());
    check('workspaceFolders 가 작업 폴더를 가리킨다', vscode.workspace.workspaceFolders[0].uri.fsPath === path.normalize(workspaceRoot));
    check('asRelativePath', vscode.workspace.asRelativePath(file) === 'src/math.js');

    // 문서 · 편집기
    const doc = await vscode.workspace.openTextDocument(uri);
    check('openTextDocument 가 파일을 읽는다', doc.getText().includes('return a + b') && doc.languageId === 'javascript' && doc.lineCount === 4);
    check('문서 범위 읽기', doc.getText(new vscode.Range(1, 2, 1, 8)) === 'return');
    check('편집기가 없으면 activeTextEditor 는 undefined', vscode.window.activeTextEditor === undefined);
    editorState = { fsPath: file, text: doc.getText(), languageId: 'javascript', selection: { start: { line: 1, character: 2 }, end: { line: 1, character: 8 } } };
    let activeFired = 0;
    vscode.window.onDidChangeActiveTextEditor(() => activeFired++);
    events.emit('activeEditor');
    const editor = vscode.window.activeTextEditor;
    check('작업대의 편집기 상태가 activeTextEditor 가 된다', editor && editor.document.uri.fsPath === path.normalize(file) && editor.document.getText(editor.selection) === 'return' && activeFired === 1);
    await editor.edit(b => { b.replace(new vscode.Range(1, 2, 1, 8), 'yield'); b.insert(new vscode.Position(0, 0), '// 머리말\n'); });
    const applied = calls.find(c => c[0] === 'applyEditorText');
    check('editor.edit 이 여러 편집을 어긋남 없이 적용한다', applied && applied[2] === '// 머리말\nexport function add(a, b) {\n  yield a + b;\n}\n', applied && applied[2]);
    await vscode.window.showTextDocument(uri, { selection: new vscode.Range(2, 0, 2, 0) });
    const opened = calls.find(c => c[0] === 'openFile');
    check('showTextDocument 가 내장 편집기에서 연다 (줄 위치 포함)', opened && opened[1] === path.normalize(file) && opened[2].line === 2, opened);

    // 화면 요청
    check('showInformationMessage(버튼) → 대화상자', (await vscode.window.showInformationMessage('계속할까요?', '예', '아니오')) === '예');
    await vscode.window.showWarningMessage('알림만');
    check('버튼 없는 메시지 → 알림', calls.some(c => c[0] === 'toast' && c[1] === 'warning' && c[2] === '알림만'));
    check('showInputBox', (await vscode.window.showInputBox({ prompt: '이름' })) === '입력값');
    const items = [{ label: 'A', value: 1 }, { label: 'B', value: 2 }];
    check('showQuickPick 은 고른 원래 항목을 돌려준다', (await vscode.window.showQuickPick(items, {})) === items[1]);
    check('withProgress 는 작업 결과를 돌려준다', (await vscode.window.withProgress({ location: 15, title: 't' }, async (progress) => { progress.report({ message: 'm' }); return 42; })) === 42);
    const status = vscode.window.createStatusBarItem(2, 100);
    status.text = '$(zap) 턴 1'; status.command = 'x.y'; status.show();
    const lastStatus = calls.filter(c => c[0] === 'status').pop();
    check('상태 표시줄 항목이 작업대로 전달된다', lastStatus && lastStatus[2].text === '$(zap) 턴 1' && lastStatus[2].command === 'x.y' && lastStatus[2].visible === true, lastStatus);
    vscode.window.createTerminal('빌드').sendText('npm test');
    check('터미널 명령은 출력 창 실행으로 간다', calls.some(c => c[0] === 'terminal' && c[2] === 'npm test'));

    // 명령 · 상태 저장
    vscode.commands.registerCommand('t.echo', (v) => `echo:${v}`);
    check('registerCommand / executeCommand', (await vscode.commands.executeCommand('t.echo', 'a')) === 'echo:a');
    const context = shim.createContext(EXTENSION_DIR);
    await context.globalState.update('k', { a: 1 });
    check('globalState 가 host.state 에 남는다', context.globalState.get('k').a === 1 && stateData['global:k'].a === 1 && context.globalState.keys().includes('k'));
    vscode.window.someFutureApi();
    check('구현하지 않은 API 는 넘어가고 한 번 기록한다', logs.filter(l => l.includes('구현하지 않은 API: vscode.window.someFutureApi')).length === 1);

    // 진단 · 열린 파일 · 파일 찾기 · 인라인 완성
    const diagMap = new Map();
    host.getDiagnostics = () => diagMap;
    host.getOpenFiles = () => [path.join(workspaceRoot, 'README.md')];
    check('진단이 없으면 빈 목록', vscode.languages.getDiagnostics(uri).length === 0 && vscode.languages.getDiagnostics().length === 0);
    let diagEvent = null;
    vscode.languages.onDidChangeDiagnostics((ev) => { diagEvent = ev; });
    diagMap.set(file, [{ severity: 0, message: "';' expected.", line: 1, character: 4, endLine: 1, endCharacter: 9, source: 'javascript' }, { severity: 1, message: '쓰지 않는 변수', line: 0, character: 0 }]);
    events.emit('diagnostics', [file]);
    const diags = vscode.languages.getDiagnostics(vscode.Uri.file(file.toUpperCase()));
    check('편집기 진단이 languages.getDiagnostics(uri) 로 보인다', diags.length === 2 && diags[0].severity === 0 && diags[0].range.start.line === 1 && diags[0].range.end.character === 9 && diags[1].range.isEmpty, diags);
    const allDiags = vscode.languages.getDiagnostics();
    check('인자 없는 getDiagnostics 는 [uri, 진단[]] 목록', allDiags.length === 1 && allDiags[0][0].fsPath === path.normalize(file) && allDiags[0][1].length === 2);
    check('onDidChangeDiagnostics 가 바뀐 파일을 알려준다', diagEvent && diagEvent.uris.length === 1 && diagEvent.uris[0].fsPath === path.normalize(file));
    check('textDocuments 는 활성 편집기 + 열린 파일', (() => { const docs = vscode.workspace.textDocuments.map(d => path.basename(d.uri.fsPath)); return docs.includes('math.js') && docs.includes('README.md'); })());
    fs.mkdirSync(path.join(workspaceRoot, 'node_modules', 'x'), { recursive: true });
    fs.writeFileSync(path.join(workspaceRoot, 'node_modules', 'x', 'index.js'), 'module.exports = 1;\n');
    const found = (await vscode.workspace.findFiles('**/*.{js,md}', '**/node_modules/**', 10)).map(u => vscode.workspace.asRelativePath(u)).sort();
    check('workspace.findFiles 가 글롭으로 찾고 무시 폴더는 뺀다', found.join(',') === 'README.md,src/math.js', found);
    const wf = require('./workspace-files.cjs');
    check('글롭: ** · * · {a,b}', wf.globToRegExp('**/*.{ts,js}').test('a/b/c.js') && wf.globToRegExp('**/*.{ts,js}').test('c.ts') && !wf.globToRegExp('src/*.js').test('src/a/b.js') && !wf.globToRegExp('*.js').test('a.json'));
    const searched = await wf.searchFiles(workspaceRoot, 'RETURN a');
    check('파일 내용 검색 (대소문자 무시, 줄 · 열 위치)', searched.matches.length === 1 && searched.matches[0].rel === 'src/math.js' && searched.matches[0].line === 1 && searched.matches[0].character === 2, searched);
    check('파일 내용 검색 (대소문자 구분)', (await wf.searchFiles(workspaceRoot, 'RETURN a', { caseSensitive: true })).matches.length === 0);
    let inlineCall = null;
    const inlineReg = vscode.languages.registerInlineCompletionItemProvider([{ scheme: 'file' }], {
        provideInlineCompletionItems: async (document, position, context, token) => { inlineCall = { line: document.lineAt(position.line).text, character: position.character, cancelled: token.isCancellationRequested }; return new vscode.InlineCompletionList([new vscode.InlineCompletionItem(' + 1;', new vscode.Range(position, position))]); }
    });
    const completions = await shim.provideInlineCompletions({ fsPath: file, text: 'const a = 1;\nconst b = a', languageId: 'javascript', line: 1, character: 11 }, { isCancellationRequested: false, onCancellationRequested: () => ({ dispose() {} }) });
    check('인라인 완성: 확장의 제공자를 편집기 위치로 부른다', completions.length === 1 && completions[0] === ' + 1;' && inlineCall && inlineCall.line === 'const b = a' && inlineCall.character === 11, { completions, inlineCall });
    inlineReg.dispose();
    check('인라인 완성: 제공자가 없으면 빈 목록', (await shim.provideInlineCompletions({ fsPath: file, text: 'x', languageId: 'javascript', line: 0, character: 1 }, { isCancellationRequested: false })).length === 0);
    diagMap.clear();

    // 실제 확장을 대역 위에서 구동
    console.log('\n[2] 실제 확장(hyperagent-core)을 대역 위에서 구동');
    const before = logs.length;
    installVscodeModule(vscode);
    process.chdir(workspaceRoot);
    const extension = require(path.join(EXTENSION_DIR, 'extension.js'));
    let activateError = null;
    try { await extension.activate(context); } catch (e) { activateError = e; }
    check('extension.activate() 가 오류 없이 끝난다', !activateError, activateError && activateError.stack);
    const pkg = JSON.parse(fs.readFileSync(path.join(EXTENSION_DIR, 'package.json'), 'utf8'));
    const declared = pkg.contributes.commands.map(c => c.command);
    const missing = declared.filter(c => !shim.commands.has(c));
    check(`package.json 의 명령 ${declared.length}개가 모두 등록된다`, missing.length === 0, missing);
    const provider = shim.webviewViewProviders.get('hyperagent.chatView');
    check('스튜디오 화면(hyperagent.chatView) 제공자가 등록된다', Boolean(provider));
    const posted = [];
    const received = new shim.EventEmitter();
    let html = '';
    if (provider) {
        await provider.resolveWebviewView({
            viewType: 'hyperagent.chatView', visible: true,
            webview: { options: {}, cspSource: "'self'", get html() { return html; }, set html(v) { html = String(v); }, postMessage: async (m) => { posted.push(m); return true; }, onDidReceiveMessage: received.event, asWebviewUri: (u) => u },
            onDidDispose: () => ({ dispose() {} }), onDidChangeVisibility: () => ({ dispose() {} }), show: () => {}
        }, {}, { isCancellationRequested: false });
    }
    check('스튜디오 HTML 이 채워진다', html.includes('acquireVsCodeApi') && html.includes('promptInput'), html.length);
    received.fire({ type: 'engineDiagramSubscribe' });
    const traceMsg = await waitFor(() => posted.find(m => m && m.type === 'engineTraceUpdate'), 5000);
    check('진행 탭 구독 → engineTraceUpdate 수신', Boolean(traceMsg), posted.map(m => m && m.type));
    received.fire({ type: 'engineHistoryList' });
    check('실행 기록 요청 → engineHistory 수신', Boolean(await waitFor(() => posted.find(m => m && m.type === 'engineHistory'), 5000)), posted.map(m => m && m.type));
    await vscode.commands.executeCommand('hyperagent.openEngineDiagram');
    const panel = await waitFor(() => panels.find(p => p.html.length > 500), 20000);
    check('진행 다이어그램 패널이 열리고 HTML 이 채워진다', Boolean(panel), panels.map(p => p.html.length));
    const unimplemented = logs.slice(before).filter(l => l.includes('구현하지 않은 API'));
    check('확장이 쓰는 API 중 구현하지 않은 것이 없다', unimplemented.length === 0, unimplemented);
    try { if (extension.deactivate) await extension.deactivate(); } catch (e) { /* 무시 */ }
    return workspaceRoot;
}

// ───────────────────────── 2부: 실제 앱 ─────────────────────────
async function appTests() {
    console.log('\n[3] Electron 앱 (창이 잠깐 뜹니다)');
    let electron = '';
    for (const base of [__dirname, path.join(__dirname, '..')]) { try { electron = require(require.resolve('electron', { paths: [base] })); break; } catch (e) { /* 다음 */ } }
    if (!electron || !fs.existsSync(electron)) { check('Electron 실행 파일을 찾는다', false); return; }
    const workspaceRoot = makeWorkspace('app');
    const dataDir = fs.mkdtempSync(path.join(process.env.TEMP || os.tmpdir(), 'hyperagent-desktop-data-'));
    const port = 9460 + Math.floor(Math.random() * 30);
    const env = { ...process.env, HYPERAGENT_DESKTOP_DATA: dataDir, HYPERAGENT_DESKTOP_DEBUG_PORT: String(port) };
    delete env.ELECTRON_RUN_AS_NODE;
    const child = cp.spawn(electron, [__dirname, workspaceRoot], { env, stdio: 'ignore' });
    const logFile = path.join(dataDir, 'desktop.log');
    const readLog = () => { try { return fs.readFileSync(logFile, 'utf8'); } catch (e) { return ''; } };
    try {
        const started = await waitFor(() => /studio view resolved|start failed/.test(readLog()), 240000, 1000);
        check('앱이 뜨고 확장이 구동된다', started && readLog().includes('studio view resolved'), readLog().slice(-600));
        if (!readLog().includes('studio view resolved')) return;

        const targets = async () => (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).filter(t => t.type === 'page');
        async function evaluate(urlPart, expression) {
            const target = (await targets()).find(t => t.url.includes(urlPart));
            if (!target) throw new Error(`대상 없음: ${urlPart}`);
            const ws = new WebSocket(target.webSocketDebuggerUrl);
            await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
            const result = await new Promise((resolve) => { ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id === 1) resolve(m.result); }; ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true } })); });
            ws.close();
            if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception ? result.exceptionDetails.exception.description : result.exceptionDetails.text);
            return result.result.value;
        }
        const file = path.join(workspaceRoot, 'src', 'math.js');
        const fileJs = JSON.stringify(file);

        check('작업대: Monaco 편집기가 준비된다', await waitFor(() => evaluate('workbench.html', 'Boolean(window.__workbench && window.__workbench.ready)'), 60000, 500));
        const tree = await waitFor(async () => { const t = await evaluate('workbench.html', "[...document.querySelectorAll('#tree .node')].map(n => n.textContent)"); return t.length >= 2 ? t : null; }, 15000);
        check('작업대: 파일 탐색기에 작업 폴더가 보인다', tree && tree.some(t => t.includes('src')) && tree.some(t => t.includes('README.md')), tree);
        const openedTab = await evaluate('workbench.html', `(async () => { await window.__workbench.openFile(${fileJs}, { line: 1 }); const t = [...window.__workbench.tabs.values()][0]; return t ? { title: t.title, lang: t.model.getLanguageId(), text: t.model.getValue() } : null; })()`);
        check('작업대: 파일이 편집기 탭으로 열리고 언어를 알아본다', openedTab && openedTab.title === 'math.js' && openedTab.lang === 'javascript' && openedTab.text.includes('return a + b'), openedTab);

        fs.writeFileSync(file, 'export function add(a, b) {\n  return a + b; // 에이전트가 고침\n}\n');
        check('작업대: 디스크에서 바뀐 파일이 편집기에 반영된다', await waitFor(() => evaluate('workbench.html', "[...window.__workbench.tabs.values()][0].model.getValue().includes('에이전트가 고침')"), 15000, 500));
        const saved = await evaluate('workbench.html', `window.desktop.write(${fileJs}, 'export const saved = true;\\n')`);
        check('작업대: 저장이 디스크에 쓰인다', saved && saved.ok && fs.readFileSync(file, 'utf8') === 'export const saved = true;\n', saved);
        const outside = await evaluate('workbench.html', `window.desktop.read(${JSON.stringify(path.join(os.homedir(), 'no-such-file.txt'))})`);
        check('작업대: 작업 폴더 밖의 파일은 열지 않는다', outside && /작업 폴더 밖/.test(outside.error || ''), outside);

        // 진단
        const bad = path.join(workspaceRoot, 'src', 'bad.js');
        fs.writeFileSync(bad, 'function broken( {\n  return 1;\n}\n');
        await evaluate('workbench.html', `window.__workbench.openFile(${JSON.stringify(bad)}, {})`);
        const problems = await waitFor(async () => { const t = await evaluate('workbench.html', "document.getElementById('stProblems').textContent"); return /⛔ [1-9]/.test(t) ? t : null; }, 40000, 500);
        check('작업대: 문법 오류가 문제로 표시된다 (확장의 진단으로 전달)', Boolean(problems), problems);
        // 파일에서 찾기
        const hits = await evaluate('workbench.html', "(async () => { document.getElementById('searchInput').value = 'saved'; await window.__workbench.runSearch(); return [...document.querySelectorAll('#searchResults .shit')].map(h => h.title); })()");
        check('작업대: 파일에서 찾기가 위치를 보여준다', hits.some(h => /math\.js:1$/.test(h)), hits);
        await evaluate('workbench.html', "(async () => { document.getElementById('searchInput').value = ''; await window.__workbench.runSearch(); })()");
        // 빠른 열기
        const quick = await evaluate('workbench.html', "(async () => { await window.__workbench.quickOpen(); const input = document.getElementById('dlgInput'); input.value = 'readme'; input.dispatchEvent(new Event('input')); const first = document.querySelector('#pickList .pick'); const label = first ? first.textContent : ''; input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' })); await new Promise(r => setTimeout(r, 1500)); return { label, tabs: [...window.__workbench.tabs.values()].map(t => t.title) }; })()");
        check('작업대: 빠른 열기로 파일을 찾아 연다', quick.label.includes('README.md') && quick.tabs.includes('README.md'), quick);
        // 변경 비교
        await evaluate('workbench.html', `window.__workbench.openFile(${fileJs}, {})`);
        fs.writeFileSync(file, 'export const saved = false; // 에이전트가 다시 고침\n');
        await waitFor(() => evaluate('workbench.html', "[...window.__workbench.tabs.values()].find(t => t.title === 'math.js').model.getValue().includes('다시 고침')"), 15000, 500);
        const diff = await evaluate('workbench.html', "(async () => { const shown = await window.__workbench.toggleDiff(); const res = { shown, label: document.getElementById('diffLabel').textContent, marked: Boolean(document.querySelector('#tabs .tab.active.changed')) }; await window.__workbench.toggleDiff(); res.closed = !window.__workbench.diffShown(); return res; })()");
        check('작업대: 바깥에서 바뀐 파일의 변경 비교가 열린다', diff.shown && diff.label.includes('바뀌기 전') && diff.marked && diff.closed, diff);
        // 명령 실행
        await evaluate('workbench.html', "window.desktop.run('node -e \"console.log(12345*2)\"')");
        check('작업대: 출력 창에서 명령을 실행한다', await waitFor(() => evaluate('workbench.html', "document.getElementById('outputBody').textContent.includes('24690') && document.getElementById('outputBody').textContent.includes('종료 코드 0')"), 30000, 500));
        const inlineLabel = await evaluate('workbench.html', "(() => { const a = document.getElementById('stInline').textContent; window.__workbench.toggleInline(); const b = document.getElementById('stInline').textContent; window.__workbench.toggleInline(); return [a, b]; })()");
        check('작업대: AI 인라인 완성을 켜고 끌 수 있다', inlineLabel[0].includes('켬') && inlineLabel[1].includes('끔'), inlineLabel);

        const studio = await waitFor(() => evaluate('studio.html', "({ api: typeof acquireVsCodeApi, prompt: Boolean(document.getElementById('promptInput')), mini: Boolean(document.getElementById('engineMiniBar')), text: document.body.innerText.length })"), 30000, 500);
        check('스튜디오: 기존 사이드바 화면이 그대로 뜬다', studio && studio.api === 'function' && studio.prompt && studio.mini && studio.text > 1000, studio);
        const statusText = await waitFor(async () => { const t = await evaluate('workbench.html', "document.getElementById('stItems').innerText"); return t && t.includes('HyperAgent') ? t : null; }, 15000, 500);
        check('작업대: 확장의 상태 표시줄 항목이 보인다', Boolean(statusText), statusText);

        await evaluate('workbench.html', "window.desktop.command('hyperagent.openEngineDiagram')");
        const panelTarget = await waitFor(async () => (await targets()).find(t => /panel-\d+\.html/.test(t.url)), 30000, 500);
        check('진행 다이어그램 패널이 열린다', Boolean(panelTarget));
        const panelTab = await waitFor(() => evaluate('workbench.html', "(() => { const t = [...window.__workbench.tabs.values()].find(x => x.panel); return t ? { title: t.title, active: document.querySelector('#tabs .tab.active .nm').textContent === t.title } : null; })()"), 10000, 500);
        check('패널이 편집기 영역의 탭으로 뜨고 활성화된다', panelTab && panelTab.active, panelTab);
        if (panelTarget) {
            const panel = await waitFor(() => evaluate('panel-', "({ api: typeof acquireVsCodeApi, text: document.body.innerText.length })"), 15000, 500);
            check('패널에서도 확장과 메시지를 주고받을 수 있다', panel && panel.api === 'function', panel);
            await evaluate('workbench.html', "(() => { const t = [...window.__workbench.tabs.values()].find(x => x.panel); [...document.querySelectorAll('#tabs .tab')].find(el => el.querySelector('.nm').textContent === t.title).querySelector('.x').click(); })()");
            check('패널 탭을 닫으면 패널이 정리된다', await waitFor(async () => !(await targets()).some(t => /panel-d+.html/.test(t.url)), 10000, 500));
        }
        const log = readLog();
        check('앱 로그에 오류 · 미구현 API 가 없다', !/uncaughtException|unhandledRejection|구현하지 않은 API|failed/.test(log), log.split('\n').filter(l => /uncaught|unhandled|구현하지 않은|failed/.test(l)).slice(0, 5));
    } finally {
        try { if (process.platform === 'win32') cp.execFileSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' }); else child.kill(); } catch (e) { /* 이미 끝남 */ }
        await sleep(1500);
        for (const dir of [workspaceRoot, dataDir]) { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { /* 잠긴 파일은 둔다 */ } }
    }
}

(async () => {
    let shimWorkspace = '';
    try { shimWorkspace = await shimTests(); } catch (e) { check('1부가 예외 없이 끝난다', false, e.stack); }
    if (WITH_APP) { try { await appTests(); } catch (e) { check('2부가 예외 없이 끝난다', false, e.stack); } }
    try { process.chdir(__dirname); if (shimWorkspace) fs.rmSync(shimWorkspace, { recursive: true, force: true }); } catch (e) { /* 무시 */ }
    console.log(`\n${failures.length ? '실패' : '통과'}: ${passed}개 통과, ${failures.length}개 실패${WITH_APP ? '' : ' (앱 화면 점검은 --app)'}`);
    if (failures.length) failures.forEach(f => console.log(`  - ${f}`));
    process.exit(failures.length ? 1 : 0);
})();
