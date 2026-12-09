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
const http = require('http');

const EXTENSION_DIR = path.join(__dirname, '..', 'hyperagent-data', 'extensions', 'hyperagent-core');
const WITH_APP = process.argv.includes('--app');
let passed = 0;
const failures = [];
const checkTimes = [];
function check(name, cond, detail) {
    checkTimes.push({ at: new Date().toISOString(), name });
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
    {
        // 음성 대화: 소리 다루기 · 설정 · 요청 만들기
        const va = require('./voice-audio.cjs'), ve = require('./voice-engine.cjs'), vm = require('./voice-main.cjs');
        const tone = new Float32Array(16000); for (let i = 0; i < tone.length; i++) tone[i] = Math.sin(i / 16000 * 2 * Math.PI * 440) * 0.5;
        const back = va.decodeWav(va.encodeWav(tone));
        const stereo48 = new Float32Array(48000 * 2); for (let i = 0; i < 48000; i++) { stereo48[i * 2] = 0.4; stereo48[i * 2 + 1] = 0.2; }
        const mono = va.toMono16k(stereo48, 48000, 2);
        let badWav = ''; try { va.decodeWav(Buffer.from('not a wav file at all, just some text that is long enough')); } catch (e) { badWav = e.message; }
        check('음성: WAV 를 쓰고 읽으면 같은 소리가 되고, 48kHz 스테레오를 16kHz 모노로 맞춘다', back.samples.length === 16000 && Math.abs(back.samples[100] - tone[100]) < 0.001 && back.seconds === 1 && mono.length === 16000 && Math.abs(mono[500] - 0.3) < 0.001 && Math.abs(va.loudness(tone).peak - 0.5) < 0.001 && va.loudness(new Float32Array(100)).peak === 0 && /WAV/.test(badWav), { n: back.samples.length, mono: mono.length, v: mono[500], badWav });
        const bytes = new Uint8Array(new Float32Array([0.25, -0.5, 1]).buffer);
        check('음성: 창에서 온 소리 데이터를 어느 모양으로 와도 같은 값으로 읽는다', Array.from(vm.asFloat32(bytes.buffer)).join() === '0.25,-0.5,1' && Array.from(vm.asFloat32(bytes)).join() === '0.25,-0.5,1' && Array.from(vm.asFloat32(Buffer.from(bytes))).join() === '0.25,-0.5,1' && vm.asFloat32(null).length === 0);
        const norm = ve.normalizeSettings({ stt: 'evil', localModel: 'small', llm: 'ollama', llmModel: '  qwen  ', rate: 99, speak: 'yes', extra: 1 });
        check('음성 설정: 모르는 값은 기본값으로 돌리고 범위를 지킨다', norm.stt === 'local' && norm.localModel === 'small' && norm.llm === 'ollama' && norm.llmModel === 'qwen' && norm.rate === 2 && norm.speak === true && !('extra' in norm) && ve.normalizeSettings(null).llm === 'zero-key', norm);
        const hist = [{ role: 'user', content: '안녕' }, { role: 'assistant', content: '네' }, { role: 'system', content: '끼어들기' }, { role: 'user', content: '날씨 어때' }];
        const zero = ve.buildChatRequest(ve.normalizeSettings({}), hist, 'ignored-key');
        const oll = ve.buildChatRequest(ve.normalizeSettings({ llm: 'ollama' }), hist), oll2 = ve.buildChatRequest(ve.normalizeSettings({ llm: 'ollama', llmModel: 'qwen2.5-coder' }), hist);
        const custNoKey = ve.buildChatRequest(ve.normalizeSettings({ llm: 'custom', llmModel: 'm' }), hist), cust = ve.buildChatRequest(ve.normalizeSettings({ llm: 'custom', llmModel: 'm:free' }), hist, 'sk-x');
        const custHttp = ve.buildChatRequest(ve.normalizeSettings({ llm: 'custom', llmModel: 'm', llmUrl: 'http://example.com/v1/chat/completions' }), hist, 'sk-x');
        check('음성 LLM 요청: 키 없는 길에는 키를 싣지 않고, 필요한 것이 없으면 알려 준다', zero.url === 'https://text.pollinations.ai/openai' && !zero.headers.Authorization && zero.body.messages[0].role === 'system' && zero.body.messages.length === 4 && zero.body.messages[3].content === '날씨 어때' && zero.body.stream === false
            && /모델/.test(oll.error) && oll2.url.startsWith('http://127.0.0.1:11434/') && !oll2.headers.Authorization && /키/.test(custNoKey.error) && cust.headers.Authorization === 'Bearer sk-x' && cust.url.startsWith('https://openrouter.ai/') && /주소/.test(custHttp.error), { zero: zero.url, oll: oll.error, custNoKey: custNoKey.error, custHttp: custHttp.error });
        check('음성: LLM 답에서 글만 꺼내고, 읽기 좋게 다듬는다', ve.parseChatReply({ choices: [{ message: { content: '<think>속생각</think>안녕하세요' } }] }) === '안녕하세요' && ve.parseChatReply({ choices: [{ message: { content: [{ type: 'text', text: '가' }, { type: 'text', text: '나' }] } }] }) === '가나' && ve.parseChatReply({}) === ''
            && ve.speakable('## 제목\n- **굵게** 와 `코드`\n```js\nlet a = 1;\n```\n[문서](https://x.y/z) 참고 https://a.b 😀') === '제목\n굵게 와 코드\n(코드는 화면에서 보세요)\n문서 참고', ve.speakable('## 제목\n- **굵게** 와 `코드`\n```js\nlet a = 1;\n```\n[문서](https://x.y/z) 참고 https://a.b 😀'));
        const tr = ve.buildTranscriptionRequest(ve.normalizeSettings({ stt: 'cloud' }), Buffer.from('WAVDATA'), 'gsk-1', 'BOUND');
        const trBody = tr.body ? tr.body.toString('latin1') : '';
        check('음성 인식 요청(클라우드): 모델 · 언어 · 파일을 실어 보내고, 키가 없으면 알려 준다', tr.url === 'https://api.groq.com/openai/v1/audio/transcriptions' && tr.headers.Authorization === 'Bearer gsk-1' && tr.headers['Content-Type'] === 'multipart/form-data; boundary=BOUND' && trBody.includes('name="model"\r\n\r\nwhisper-large-v3-turbo') && trBody.includes('name="language"\r\n\r\nko') && trBody.includes('filename="speech.wav"') && trBody.includes('WAVDATA') && trBody.endsWith('--BOUND--\r\n') && /키/.test(ve.buildTranscriptionRequest(ve.normalizeSettings({ stt: 'cloud' }), Buffer.from('x'), '').error), trBody.slice(0, 300));
        {
            const now = Date.parse('2026-12-06T00:00:00Z');
            check('음성: 한도에 걸렸을 때 기다릴 시간을 읽고 말로 바꾼다', ve.retryAfterSeconds('45') === 45 && ve.retryAfterSeconds(new Date(now + 120000).toUTCString(), now) === 120 && ve.retryAfterSeconds('nonsense') === 0 && ve.retryAfterSeconds('') === 0 && ve.retryAfterSeconds('999999') === 86400 && ve.waitText(45) === '45초' && ve.waitText(180) === '3분' && ve.waitText(7200) === '2시간');
            // Zero-Key 는 기다릴 시간을 본문에만 적고, 간격 제한을 402 로 보낸다: 결제 필요 402 와 갈라야 "기다리세요"가 맞는 말이 된다
            const zk = ve.classifyLimit(402, null, '{"error":{"code":"FREE_LIMIT","message":"Free limit reached: 1 reply every 45 seconds per IP. Retry after 19s, or use a key"}}');
            const pay = ve.classifyLimit(402, null, '{"error":{"message":"Payment required"}}');
            check('음성: 한도 응답을 코딩 엔진과 같은 공용 모듈로 가린다 (본문의 Retry after, 402 간격 제한 · 결제 필요)', zk.kind === 'free-limit' && zk.waitSeconds === 19 && pay.kind === 'payment' && ve.classifyLimit(429, '30', '').waitSeconds === 30);

            // 코딩 작업 요약: 실행 기록의 사실만 말한다
            const t0 = Date.parse('2026-12-09T00:00:00Z');
            const doneSum = ve.agentRunSummary({ status: 'done', startedAt: t0, endedAt: t0 + 95000, files: ['a.js', 'b.js'], reply: '두 파일을 고쳤습니다.' });
            const stopSum = ve.agentRunSummary({ status: 'stopped', startedAt: t0, endedAt: t0 + 5000, files: [], statusNote: '사용자가 멈춤' });
            check('음성: 코딩 작업이 끝난 모양 · 걸린 시간 · 바뀐 파일 수를 요약한다 (실행 중이면 요약하지 않는다)', /끝났습니다 \(2분\)\. 파일 2개를 바꿨습니다\.\n두 파일을 고쳤습니다\./.test(doneSum.text) && doneSum.speech === '코딩 작업이 끝났습니다. 파일 2개를 바꿨습니다.'
                && /멈췄습니다 \(5초\)\. 바꾼 파일은 없습니다\.\n사용자가 멈춤/.test(stopSum.text) && /스튜디오에서 내용을 확인/.test(stopSum.speech) && ve.agentRunSummary({ status: 'running' }) === null && ve.agentRunSummary(null) === null);

            // 음성 창 대역: 가짜 창 · 가짜 IPC 로 메인 쪽 흐름(넘긴 작업의 결과 알림, 무료 한도일 때 Ollama 제안)을 본다
            const handlers = new Map(), sent = [], store = new Map();
            class FakeWindow {
                constructor() { this.webContents = { send: (c, p) => sent.push([c, p]), setWindowOpenHandler() {}, on() {} }; }
                isDestroyed() { return false; } setMenuBarVisibility() {} on() {} loadFile() {}
            }
            let studioOk = true;
            const voice = vm.createVoice({
                BrowserWindow: FakeWindow, ipcMain: { handle: (c, fn) => handlers.set(c, fn), on() {} }, session: { defaultSession: { setPermissionRequestHandler() {}, setPermissionCheckHandler() {} } }, shell: {}, clipboard: { readText: () => '' },
                state: { get: (k, d) => (store.has(k) ? store.get(k) : d), set: (k, v) => store.set(k, v) }, log() {}, appDir: __dirname, dataDir: os.tmpdir(), icon: () => undefined,
                zoomFactor: () => 1, parentWindow: () => null, putStudioPrompt: async () => studioOk, version: '9.9.9'
            });
            voice.show();
            const fromWin = { sender: voice.window.webContents };
            const notHanded = voice.agentRunEnded({ status: 'done', startedAt: Date.now(), endedAt: Date.now(), files: [] });
            const handed = await handlers.get('voice:studio')(fromWin, '메모 화면 만들어 줘');
            const old = voice.agentRunEnded({ status: 'done', startedAt: Date.now() - 60000, endedAt: Date.now(), files: [] });   // 넘기기 전에 시작한 실행
            const told = voice.agentRunEnded({ status: 'done', startedAt: Date.now() + 5, endedAt: Date.now() + 2000, files: ['Memo.java'], reply: '만들었습니다.' });
            const again = voice.agentRunEnded({ status: 'done', startedAt: Date.now() + 10, endedAt: Date.now() + 20, files: [] });
            const stranger = await handlers.get('voice:studio')({ sender: {} }, 'x');
            check('음성 → 코딩: 스튜디오로 넘긴 뒤 시작한 실행이 끝나면 음성 창에 한 번 알린다 (넘기지 않았거나 앞서 시작한 실행은 알리지 않는다)', handed === true && old === false && told === true && again === false && stranger === false && notHanded === false
                && sent.length === 1 && sent[0][0] === 'voice:agent-done' && /파일 1개를 바꿨습니다/.test(sent[0][1].speech) && /만들었습니다/.test(sent[0][1].text), JSON.stringify(sent));

            const realFetch = global.fetch;
            let ollamaUp = true;
            global.fetch = async (url) => {
                if (String(url).includes('11434/api/tags')) { if (!ollamaUp) throw Object.assign(new Error('fetch failed'), { cause: { code: 'ECONNREFUSED' } }); return new Response(JSON.stringify({ models: [{ name: 'qwen2.5-coder:7b' }, { name: 'llama3.2' }] }), { status: 200 }); }
                return new Response('{"error":{"code":"FREE_LIMIT","message":"Free limit reached: 1 reply every 45 seconds per IP. Retry after 19s, or use a key"}}', { status: 402 });
            };
            try {
                const withOllama = await voice.chat([{ role: 'user', content: '안녕' }]);
                ollamaUp = false;
                const without = await voice.chat([{ role: 'user', content: '안녕' }]);
                check('음성: Zero-Key 무료 한도에 걸리면 기다릴 시간을 알리고, 이 PC 에 Ollama 모델이 있을 때만 바꿔 쓰기를 제안한다', /19초 뒤/.test(withOllama.error) && withOllama.offer && withOllama.offer.llm === 'ollama' && withOllama.offer.llmModel === 'qwen2.5-coder:7b' && /Ollama\(qwen2\.5-coder:7b\)/.test(withOllama.error)
                    && without.offer === null && /19초 뒤/.test(without.error) && /설정에서 Ollama/.test(without.error) && voice.window && store.get('voice') === undefined, JSON.stringify([withOllama, without]));
            } finally { global.fetch = realFetch; }
            const sl = require('./voice-stt-local.cjs');
            const cache = fs.mkdtempSync(path.join(os.tmpdir(), 'hyperagent-models-'));
            const before = sl.isDownloaded('base', cache);
            const dir = path.join(cache, 'onnx-community', 'whisper-base');
            for (const f of ['config.json', 'generation_config.json', 'preprocessor_config.json', 'tokenizer.json', 'tokenizer_config.json', 'onnx/encoder_model_quantized.onnx']) { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), 'x'); }
            const partial = sl.isDownloaded('base', cache);
            fs.writeFileSync(path.join(dir, 'onnx', 'decoder_model_merged_quantized.onnx'), 'x');
            check('음성: 모델을 다 받아 두었는지 파일로 알아본다 (일부만 있으면 아직)', before === false && partial === false && sl.isDownloaded('base', cache) === true && sl.isDownloaded('small', cache) === false && sl.isDownloaded('base', '') === false);
            fs.rmSync(cache, { recursive: true, force: true });
        }
        {
            const fishLocal = ve.buildFishTtsRequest(ve.normalizeSettings({ tts: 'fish' }), '  안녕하세요  ');
            const fishLan = ve.buildFishTtsRequest(ve.normalizeSettings({ tts: 'fish', fishUrl: 'http://192.168.0.7:8080/v1/tts/', fishReference: 'voice-1' }), '가'.repeat(3000), 'fk');
            const fishWan = ve.buildFishTtsRequest(ve.normalizeSettings({ tts: 'fish', fishUrl: 'http://8.8.8.8:8080' }), '가');
            check('음성 읽기 요청(Fish): 기본 주소 · 사설망 주소로 WAV 를 청하고, 목소리 ID · 키를 싣고, 밖의 http 주소는 막는다', ve.normalizeSettings({}).tts === 'windows' && ve.normalizeSettings({ tts: 'evil' }).tts === 'windows'
                && fishLocal.url === 'http://127.0.0.1:8080/v1/tts' && fishLocal.body.text === '안녕하세요' && fishLocal.body.format === 'wav' && fishLocal.body.streaming === false && !('reference_id' in fishLocal.body) && !fishLocal.headers.Authorization
                && fishLan.url === 'http://192.168.0.7:8080/v1/tts' && fishLan.body.reference_id === 'voice-1' && fishLan.body.text.length === 2000 && fishLan.headers.Authorization === 'Bearer fk'
                && /주소/.test(fishWan.error) && /읽을 글/.test(ve.buildFishTtsRequest(ve.normalizeSettings({}), ' ').error) && ve.fishHealthUrl(ve.normalizeSettings({ fishUrl: 'https://tts.example.com/' })) === 'https://tts.example.com/v1/health'
                && ve.isLanHttpUrl('http://10.1.2.3') && ve.isLanHttpUrl('http://172.20.0.1') && !ve.isLanHttpUrl('http://172.32.0.1') && !ve.isLanHttpUrl('ftp://192.168.0.1'), { fishLocal, fishLan: fishLan.url, fishWan });
        }
        {
            const cloudNoKey = ve.buildFishTtsRequest(ve.normalizeSettings({ tts: 'fish-cloud' }), '안녕');
            const cloud = ve.buildFishTtsRequest(ve.normalizeSettings({ tts: 'fish-cloud', fishModel: 's3-pro', fishCloudVoice: 'abc123', fishUrl: 'http://8.8.8.8' }), '안녕', 'ck');
            const cloudFree = ve.buildFishTtsRequest(ve.normalizeSettings({ tts: 'fish-cloud', fishModel: 'evil', language: 'auto' }), '안녕', 'ck');
            check('음성 읽기 요청(Fish Audio 클라우드): 키가 없으면 키 만드는 곳을 알려 주고, 모델 머리말 · 목소리 ID · 언어를 싣는다', /fish\.audio\/app\/api-keys/.test(cloudNoKey.error)
                && cloud.url === 'https://api.fish.audio/v1/tts' && cloud.headers.model === 's3-pro' && cloud.headers.Authorization === 'Bearer ck' && cloud.body.reference_id === 'abc123' && cloud.body.language === 'ko' && cloud.body.format === 'wav' && !('streaming' in cloud.body)
                && cloudFree.headers.model === 's3-pro-free' && !('language' in cloudFree.body) && !('reference_id' in cloudFree.body), { cloudNoKey, cloud, cloudFree });
        }
        {
            const gs = ve.normalizeSettings({ stt: 'gemini', llm: 'gemini', tts: 'gemini', geminiModel: 'gemini-4-carbon', geminiVoice: 'Puck', geminiTtsModel: 'nope' });
            const noKey = ve.buildGeminiChat(gs, [{ role: 'user', content: '안녕' }], '');
            const chatReq = ve.buildGeminiChat(gs, [{ role: 'user', content: '안녕' }, { role: 'assistant', content: '네' }, { role: 'system', content: 'x' }, { role: 'user', content: '뭐해' }], 'gk');
            const sttReq = ve.buildGeminiTranscription(gs, Buffer.from('RIFFWAV'), 'gk');
            const ttsReq = ve.buildGeminiTts(gs, '  읽어 줘 ', 'gk');
            const parsed = ve.parseGeminiOutput({ steps: [{ type: 'user_input', content: [{ type: 'text', text: '질문' }] }, { type: 'thought', content: [{ type: 'text', text: '속생각' }] }, { type: 'model_output', content: [{ type: 'text', text: '답' }, { type: 'audio', data: 'QUJD', mime_type: 'audio/wav' }] }] });
            check('Gemini 요청: 키가 없으면 키 만드는 곳을 알려 주고, 대화 · 받아쓰기 · 읽기 요청을 Interactions 모양으로 만든다 (store:false, 대화 기록은 단계로)', /aistudio\.google\.com\/apikey/.test(noKey.error) && gs.stt === 'gemini' && gs.tts === 'gemini' && gs.geminiTtsModel === 'gemini-3.8-flash-tts'
                && chatReq.url === 'https://generativelanguage.googleapis.com/v1beta/interactions' && chatReq.headers['x-goog-api-key'] === 'gk' && chatReq.body.model === 'gemini-4-carbon' && chatReq.body.store === false && /음성 대화 어시스턴트/.test(chatReq.body.system_instruction) && chatReq.body.input.map(x => x.type).join() === 'user_input,model_output,user_input' && chatReq.body.generation_config.thinking_level === 'low' && !('temperature' in chatReq.body.generation_config)
                && sttReq.body.input[1].type === 'audio' && sttReq.body.input[1].mime_type === 'audio/wav' && sttReq.body.input[1].data === Buffer.from('RIFFWAV').toString('base64') && /한국어/.test(sttReq.body.input[0].text)
                && ttsReq.body.model === 'gemini-3.8-flash-tts' && ttsReq.body.input[0].content[0].text === '읽어 줘' && ttsReq.body.generation_config.speech_config[0].voice === 'Puck' && ttsReq.body.response_format.type === 'audio'
                && parsed.text === '답' && parsed.audio === 'QUJD' && ve.parseGeminiOutput(null).text === ''
                && /키가 맞지 않거나/.test(ve.geminiErrorText(401, { error: { code: 'authentication' } })) && /하루 한도/.test(ve.geminiErrorText(429, { error: { code: 'quota_exceeded' } }, 30)) && /30초/.test(ve.geminiErrorText(429, {}, 30))
                && /키가 맞지 않거나/.test(ve.geminiErrorText(400, [{ error: { code: 400, message: 'API key not valid. Please pass a valid API key.', status: 'INVALID_ARGUMENT', details: [{ reason: 'API_KEY_INVALID' }] } }]))
                && ve.parseGeminiOutput([{ id: 'x', steps: [{ type: 'model_output', content: [{ type: 'text', text: '배열' }] }] }]).text === '배열', { noKey, chat: chatReq.body.input, parsed });
        }
        check('음성: 무음에서 지어낸 말과 빈 결과를 거른다', ve.cleanTranscript('  시청해주셔서 감사합니다. ') === '' && ve.cleanTranscript('[음악] ...') === '' && ve.cleanTranscript('Thank you.') === '' && ve.cleanTranscript('게시판 (웃음) 만들어 줘') === '게시판 만들어 줘' && ve.isHttpUrl('http://localhost:1234/v1') && !ve.isHttpUrl('http://example.com') && !ve.isHttpUrl('file:///c:/x'));
    }
    const wf = require('./workspace-files.cjs');
    check('Git 가지: 상태 첫 줄에서 가지 · 원격 · 앞섬 · 뒤처짐을 읽는다', (() => {
        const p = wf.parseBranchLine;
        const eq = (line, want) => JSON.stringify(p(line)) === JSON.stringify(want);
        return eq('## main...origin/main [ahead 1, behind 2]', { branch: 'main', upstream: 'origin/main', ahead: 1, behind: 2, detached: false })
            && eq('## feature/x...origin/feature/x', { branch: 'feature/x', upstream: 'origin/feature/x', ahead: 0, behind: 0, detached: false })
            && eq('## main...origin/main [behind 3]', { branch: 'main', upstream: 'origin/main', ahead: 0, behind: 3, detached: false })
            && eq('## work', { branch: 'work', upstream: '', ahead: 0, behind: 0, detached: false })
            && eq('## No commits yet on master', { branch: 'master', upstream: '', ahead: 0, behind: 0, detached: false })
            && eq('## HEAD (no branch)', { branch: '', upstream: '', ahead: 0, behind: 0, detached: true })
            && p('M  a.txt') === null && p('') === null;
    })());
    check('글롭: ** · * · {a,b}', wf.globToRegExp('**/*.{ts,js}').test('a/b/c.js') && wf.globToRegExp('**/*.{ts,js}').test('c.ts') && !wf.globToRegExp('src/*.js').test('src/a/b.js') && !wf.globToRegExp('*.js').test('a.json'));
    const searched = await wf.searchFiles(workspaceRoot, 'RETURN a');
    check('파일 내용 검색 (대소문자 무시, 줄 · 열 위치)', searched.matches.length === 1 && searched.matches[0].rel === 'src/math.js' && searched.matches[0].line === 1 && searched.matches[0].character === 2, searched);
    {
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hyperagent-search-'));
        fs.writeFileSync(path.join(dir, 's.txt'), 'total = 1\nsubtotal = 2\nTotal(3) and total\nid_42 id_7\n');
        const run = async (q, o) => { const r = await wf.searchFiles(dir, q, o); return r.error ? 'error' : r.matches.map(m => `${m.line}:${m.character}+${m.length}`).join(' '); };
        const got = { plain: await run('total'), word: await run('total', { wholeWord: true }), wordCase: await run('Total', { wholeWord: true, caseSensitive: true }), regex: await run('id_\\d+', { regex: true }), literal: await run('Total(3)'), bad: await run('(', { regex: true }), empty: await run('x*', { regex: true }) };
        check('파일 내용 검색: 단어 단위 · 정규식 · 특수 문자', got.plain === '0:0+5 1:3+5 2:0+5' && got.word === '0:0+5 2:0+5' && got.wordCase === '2:0+5' && got.regex === '3:0+5' && got.literal === '2:0+8' && got.bad === 'error' && got.empty === 'error', got);
        fs.rmSync(dir, { recursive: true, force: true });
    }
    {
        // 작업 스레드에서 찾기: 보통 검색은 결과가 같고, 끝나지 않는 정규식은 한도에서 끊기고, 새로 찾으면 앞의 것은 취소된다
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hyperagent-search-'));
        fs.writeFileSync(path.join(dir, 'slow.txt'), 'a'.repeat(40) + '!\nneedle here\n');
        const { createSearchRunner } = require('./search-runner.cjs');
        const normal = await createSearchRunner().search(dir, 'needle', {});
        const quick = createSearchRunner({ timeoutMs: 2500 });
        const t0 = Date.now();
        const stuck = await quick.search(dir, '(a+)+$', { regex: true });
        const took = Date.now() - t0;
        const first = quick.search(dir, '(a+)+$', { regex: true }), second = quick.search(dir, 'needle', {});
        const [r1, r2] = await Promise.all([first, second]);
        check('파일 내용 검색: 작업 스레드에서 돌고, 끝나지 않는 정규식은 한도에서 끊긴다', normal.matches.length === 1 && normal.matches[0].line === 1 && stuck.timedOut === true && /너무 오래/.test(stuck.error) && took >= 2400 && took < 20000 && r1.cancelled === true && r2.matches.length === 1 && !quick.busy, { normal: normal.matches.length, stuck, took, r1, r2: r2.matches.length });
        fs.rmSync(dir, { recursive: true, force: true });
    }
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

    // 에이전트 실행 체크포인트 읽기 · 아이콘
    {
        const rc = require('./run-checkpoint.cjs');
        const cpRoot = path.join(workspaceRoot, '.hyperagent', 'checkpoints');
        check('체크포인트가 없으면 null', rc.latestCheckpoint(workspaceRoot) === null && rc.runBase(workspaceRoot, file) === null && rc.runChanges(workspaceRoot).changes.length === 0);
        const mk = (id, timestamp, files, backups) => {
            const dir = path.join(cpRoot, id);
            fs.mkdirSync(path.join(dir, 'files', 'src'), { recursive: true });
            for (const [rel, text] of Object.entries(backups)) fs.writeFileSync(path.join(dir, 'files', rel), text);
            fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify({ id, timestamp, description: id, files }));
            return { id, timestamp, description: id, backupDir: 'Z:\\moved\\elsewhere\\' + id };
        };
        const older = mk('chk_1_old', '2026-01-01T00:00:00.000Z', { 'src/math.js': { existed: true } }, { 'src/math.js': 'OLD' });
        const newer = mk('chk_2_new', '2026-02-01T00:00:00.000Z', { 'src/math.js': { existed: true }, 'src/fresh.js': { existed: false }, 'src/gone.js': { existed: true }, 'README.md': { existed: true }, '../outside.txt': { existed: true } }, { 'src/math.js': 'BEFORE RUN\n', 'src/gone.js': 'gone\n', 'README.md': '# demo\n' });
        fs.writeFileSync(path.join(cpRoot, 'index.json'), JSON.stringify([older, newer]));
        fs.writeFileSync(path.join(workspaceRoot, 'src', 'fresh.js'), 'new\n');
        const latest = rc.latestCheckpoint(workspaceRoot);
        check('가장 최근 체크포인트를 고른다 (index 의 절대 경로가 틀려도 id 로 찾는다)', latest && latest.id === 'chk_2_new' && latest.dir === path.join(cpRoot, 'chk_2_new'), latest && latest.id);
        const base = rc.runBase(workspaceRoot, path.join(workspaceRoot, 'SRC', 'math.js'));
        check('runBase: 실행 전 내용 (경로 대소문자 무시)', base && base.text === 'BEFORE RUN\n' && base.checkpoint.id === 'chk_2_new', base);
        check('runBase: 이번 실행에서 생긴 파일은 isNew', rc.runBase(workspaceRoot, path.join(workspaceRoot, 'src', 'fresh.js')).isNew === true && rc.runBase(workspaceRoot, path.join(workspaceRoot, 'src', 'unrelated.js')) === null);
        const rcChanges = rc.runChanges(workspaceRoot).changes.map(c => c.status + ' ' + c.rel).sort();
        check('runChanges: 수정 · 새 파일 · 삭제를 가려내고, 그대로인 파일과 폴더 밖 경로는 뺀다', rcChanges.join(',') === 'D src/gone.js,M src/math.js,U src/fresh.js', rcChanges);
        check('runRevert: 새 파일은 지우지 않고 isNew 만 알린다', rc.runRevert(workspaceRoot, path.join(workspaceRoot, 'src', 'fresh.js')).isNew === true && fs.existsSync(path.join(workspaceRoot, 'src', 'fresh.js')));
        const kept = fs.readFileSync(file, 'utf8');
        check('runRevert: 실행 전 내용으로 되돌린다', rc.runRevert(workspaceRoot, file).ok === true && fs.readFileSync(file, 'utf8') === 'BEFORE RUN\n' && rc.runRevert(workspaceRoot, path.join(workspaceRoot, 'src', 'gone.js')).ok === true && fs.readFileSync(path.join(workspaceRoot, 'src', 'gone.js'), 'utf8') === 'gone\n');
        fs.writeFileSync(file, kept);
        fs.rmSync(path.join(workspaceRoot, '.hyperagent'), { recursive: true, force: true });
        fs.rmSync(path.join(workspaceRoot, 'src', 'fresh.js'), { force: true });
        fs.rmSync(path.join(workspaceRoot, 'src', 'gone.js'), { force: true });
        const png = require('./app-icon.cjs').makeIconPng(64);
        check('앱 아이콘: 올바른 PNG (서명 · 크기 · 압축 풀림)', png.subarray(0, 8).toString('hex') === '89504e470d0a1a0a' && png.readUInt32BE(16) === 64 && png.readUInt32BE(20) === 64 && require('zlib').inflateSync(png.subarray(png.indexOf('IDAT') + 4, png.indexOf('IEND') - 8)).length === (64 * 4 + 1) * 64);
    }
    // Windows 아이콘(.ico) · 설치 스크립트
    {
        const ico = require('./app-icon.cjs').makeIconIco();
        const count = ico.readUInt16LE(4);
        const entries = Array.from({ length: count }, (_, i) => ({ w: ico[6 + i * 16] || 256, size: ico.readUInt32LE(6 + i * 16 + 8), offset: ico.readUInt32LE(6 + i * 16 + 12) }));
        const last = entries[entries.length - 1];
        check('아이콘(.ico): 16 · 32 · 48 · 256 이 들어 있고 크기 · 위치가 맞는다', ico.readUInt16LE(2) === 1 && entries.map(e => e.w).join(',') === '16,32,48,256' && last.offset + last.size === ico.length && ico.subarray(last.offset, last.offset + 4).toString('hex') === '89504e47' && ico.readUInt32LE(entries[0].offset) === 40, entries);
        const inst = require('./build-installer.cjs');
        const iss = inst.issScript({
            product: 'HyperAgent Studio', version: '1.2.3', exeName: 'HyperAgent Studio.exe', manualName: 'Manual.html', sourceDir: 'C:\\pkg dir', outDir: 'C:\\out', baseName: 'Setup', compression: 'lzma2/normal',
            files: { icon: 'C:\\w\\i.ico', wizardImages: ['C:\\w\\a.bmp', 'C:\\w\\b.bmp'], wizardSmallImages: ['C:\\w\\c.bmp'], licenseKo: 'C:\\w\\l.ko.txt', licenseEn: 'C:\\w\\l.en.txt', infoKo: 'C:\\w\\b.ko.txt', infoEn: 'C:\\w\\b.en.txt' },
            publisher: 'HyperAgent', copyright: 'Copyright © 2026 Test', homepage: 'https://example.com/home', issues: 'https://example.com/issues', releases: 'https://example.com/releases'
        });
        check('설치 스크립트: 현재 사용자 설치 · 한국어 · 제거 등록 · 폴더 메뉴가 들어 있다', iss.includes(`AppId=${inst.APP_ID}`) && iss.includes('PrivilegesRequired=lowest') && iss.includes('Languages\\Korean.isl') && iss.includes('Source: "C:\\pkg dir\\*"') && iss.includes('VersionInfoVersion=1.2.3.0') && iss.includes('""{app}\\HyperAgent Studio.exe"" ""%V""') && iss.includes('uninsdeletekey') && iss.includes('skipifsilent'));
        check('설치 스크립트: 게시자 · 저작권 · 지원 주소 · 사용권 · 안내 쪽 · 마법사 그림이 들어 있다', iss.includes('AppPublisher=HyperAgent') && iss.includes('AppCopyright=Copyright © 2026 Test') && iss.includes('VersionInfoCopyright=Copyright © 2026 Test') && iss.includes('AppSupportURL=https://example.com/issues') && iss.includes('AppUpdatesURL=https://example.com/releases') && iss.includes('LicenseFile: "C:\\w\\l.ko.txt"') && iss.includes('InfoBeforeFile: "C:\\w\\b.en.txt"') && iss.includes('WizardImageFile=C:\\w\\a.bmp,C:\\w\\b.bmp') && iss.includes('WizardSmallImageFile=C:\\w\\c.bmp') && iss.includes('MinVersion=10.0'));
        check('설치 스크립트: 시작 메뉴에 프로그램 · 사용 설명서 · 제거가 있고, 제거할 때 설정 삭제는 묻기만 한다', iss.includes('Name: "{group}\\HyperAgent Studio"') && iss.includes('Name: "{group}\\{cm:ManualShortcut}"; Filename: "{app}\\Manual.html"') && iss.includes('Filename: "{uninstallexe}"') && iss.includes('not UninstallSilent') && iss.includes('MB_DEFBUTTON2') && iss.includes("'\\.hyperagent\\desktop'"));
        const icons = require('./app-icon.cjs');
        const bmpOk = (buf, w, h) => buf.toString('ascii', 0, 2) === 'BM' && buf.readUInt32LE(2) === buf.length && buf.readInt32LE(18) === w && buf.readInt32LE(22) === h && buf.readUInt16LE(28) === 24 && buf.length === 54 + Math.ceil(w * 3 / 4) * 4 * h;
        const big = icons.makeWizardImageBmp(1), small = icons.makeWizardSmallImageBmp(2);
        check('설치 마법사 그림: 164×314 · 110×110 의 24비트 BMP', bmpOk(big, 164, 314) && bmpOk(small, 110, 110), [big.length, small.length]);
        // 작은 그림의 모서리는 흰 바탕, 큰 그림 가운데쯤에는 번개(노란색)가 있다
        const smallCorner = [small[54], small[55], small[56]];
        const rowSize = Math.ceil(164 * 3 / 4) * 4, at = (x, y) => { const o = 54 + (314 - 1 - y) * rowSize + x * 3; return [big[o + 2], big[o + 1], big[o]]; };
        check('설치 마법사 그림: 작은 그림은 흰 바탕, 큰 그림은 어두운 바탕에 번개', smallCorner.join(',') === '255,255,255' && at(82, 100)[0] === 255 && at(82, 100)[2] === 60 && at(5, 5)[0] < 80, [smallCorner, at(82, 100), at(5, 5)]);

        // 사용 설명서 · 사용권 · 앱 정보
        const manualMd = fs.readFileSync(path.join(__dirname, 'help', 'manual.ko.md'), 'utf8');
        const manual = require('./manual-html.cjs').manualHtml({ markdown: manualMd, product: 'HyperAgent Studio', version: '9.9.9', copyright: 'Copyright © Test', logoPng: icons.makeIconPng(32) });
        const sections = (manualMd.match(/^## /gm) || []).length;
        check('사용 설명서: HTML 로 바뀌고 장마다 목차 항목이 있다', sections >= 8 && (manual.match(/<nav>[\s\S]*<\/nav>/)[0].match(/<a href="#s\d+">/g) || []).length === sections && (manual.match(/<h2 id="s\d+">/g) || []).length === sections && manual.includes('버전 9.9.9') && manual.includes('data:image/png;base64,') && !/<script/i.test(manual), sections);
        check('사용 설명서: 표 · 코드가 깨지지 않고, 원문의 꺾쇠는 태그가 되지 않는다', /<table>/.test(manual) && /<code>/.test(manual) && !/\*\*[^\s*]/.test(manual.replace(/<code>[\s\S]*?<\/code>/g, '').replace(/<pre>[\s\S]*?<\/pre>/g, '')), (manual.replace(/<code>[\s\S]*?<\/code>/g, '').match(/.{20}\*\*[^\s*].{20}/) || [''])[0]);
        const appPkg = JSON.parse(fs.readFileSync(path.join(__dirname, 'package.json'), 'utf8'));
        check('앱 정보: 버전 · 사용권 · 저작권 · 주소가 package.json 에 있다', /^\d+\.\d+\.\d+$/.test(appPkg.version) && appPkg.license === 'Apache-2.0' && /^Copyright © \d{4} /.test(appPkg.hyperagent.copyright) && /^https:\/\//.test(appPkg.homepage) && /^https:\/\//.test(appPkg.bugs.url) && /\/releases$/.test(appPkg.hyperagent.releasesUrl));
        const legalDir = path.join(__dirname, 'legal');
        check('사용권 문서: 설치 마법사용 안내 · 고지 파일이 있고 자리 표시가 맞다', ['license-intro.ko.txt', 'license-intro.en.txt'].every(f => fs.readFileSync(path.join(legalDir, f), 'utf8').includes('{COPYRIGHT}')) && ['before-install.ko.txt', 'before-install.en.txt'].every(f => fs.readFileSync(path.join(legalDir, f), 'utf8').includes('{VERSION}')) && /Electron/.test(fs.readFileSync(path.join(legalDir, 'ThirdPartyNotices.txt'), 'utf8')) && /Monaco/.test(fs.readFileSync(path.join(legalDir, 'ThirdPartyNotices.txt'), 'utf8')));
        // 업데이트 확인 (순수 함수)
        const up = require('./update-check.cjs');
        const rel = (tag, extra) => ({ tag_name: tag, html_url: `https://example.com/${tag}`, assets: [{ name: 'HyperAgent-Studio-Setup-x.exe' }], ...extra });
        const latest = up.pickLatest([rel('hyperagent-studio-v1.2.0'), rel('hyperagent-studio-v1.10.0'), rel('hyperagent-studio-v2.0.0', { prerelease: true }), rel('hyperagent-studio-v3.0.0', { draft: true }), rel('v9.9.9'), rel('other-v5.0.0'), null]);
        check('업데이트 확인: 버전 비교는 숫자로 하고, 초안 · 시험판 · 다른 태그는 건너뛴다', up.compareVersions('1.10.0', '1.9.9') > 0 && up.compareVersions('1.0.0', '1.0.0') === 0 && up.compareVersions('0.9.0', '1.0.0') < 0 && latest && latest.version === '1.10.0' && latest.url.endsWith('hyperagent-studio-v1.10.0') && latest.installer === 'HyperAgent-Studio-Setup-x.exe' && up.pickLatest([]) === null && up.pickLatest('x') === null, latest);
        check('업데이트 확인: 주소 변환과 결과 판정 (새 버전 · 최신 · 확인 못함)', up.releasesApiUrl('https://github.com/owner/repo/releases') === 'https://api.github.com/repos/owner/repo/releases?per_page=30' && up.releasesApiUrl('https://evil.example/owner/repo/releases') === '' && up.evaluate('1.0.0', 200, [rel('hyperagent-studio-v1.0.1')]).status === 'newer' && up.evaluate('1.0.1', 200, [rel('hyperagent-studio-v1.0.1')]).status === 'current' && up.evaluate('1.0.0', 404, null).reason === 'not-found' && up.evaluate('1.0.0', 200, []).reason === 'no-release' && up.evaluate('1.0.0', 500, null).status === 'unknown');
        const site = 'https://site.example/version.json';
        const s1 = up.evaluateSite('1.0.1', 200, { version: '1.0.2', installer: 'Setup.exe' }, site), s2 = up.evaluateSite('1.0.2', 200, { version: '1.0.2', page: 'https://evil.example/x' }, site), s3 = up.evaluateSite('1.0.0', 200, { version: '1.2.0', page: '/get' }, site);
        check('업데이트 확인: 배포 사이트의 version.json 으로 판정하고, 내려받기 주소는 같은 사이트 것만 쓴다', s1.status === 'newer' && s1.latest.url === 'https://site.example/#download' && s1.latest.installer === 'Setup.exe' && s2.status === 'current' && s2.latest.url === 'https://site.example/#download' && s3.latest.url === 'https://site.example/get' && up.evaluateSite('1.0.0', 200, { version: 'latest' }, site).reason === 'bad-response' && up.evaluateSite('1.0.0', 200, null, site).status === 'unknown' && up.evaluateSite('1.0.0', 503, null, site).status === 'unknown' && up.isAllowedUpdateUrl('https://a.example/v.json') && up.isAllowedUpdateUrl('http://127.0.0.1:9/v.json') && !up.isAllowedUpdateUrl('http://a.example/v.json') && !up.isAllowedUpdateUrl('file:///c:/v.json') && !up.isAllowedUpdateUrl(''), [s1, s2, s3]);
        check('업데이트 알림: 켤 때의 확인은 하루에 한 번, 꺼 두면 하지 않는다', up.shouldAutoCheck(1e12, 0, true) && up.shouldAutoCheck(1e12, undefined, undefined) && !up.shouldAutoCheck(1e12, 1e12 - 3600e3, true) && up.shouldAutoCheck(1e12, 1e12 - 25 * 3600e3, true) && !up.shouldAutoCheck(1e12, 0, false) && up.shouldAutoCheck(1e12, 1e12 + 5000, true));
        // 시작하기 화면 (환경 점검)
        const ec = require('./env-check.cjs');
        const diag = ec.buildDiagnostics({ product: 'HyperAgent Studio', version: '9.9.9', extension: '1.2.3', versions: { electron: '34.0.0', chrome: '132', node: '20' }, system: 'Windows_NT 10.0 x64', locale: 'ko', packaged: true, env: { java: { major: 17, raw: '17.0.9' }, maven: '3.9.6', mavenSource: 'PATH', git: '' } });
        check('진단 정보: 버전 · 환경 요약이 코드 블록 하나로 나온다', diag.includes('HyperAgent Studio 9.9.9 (설치판)') && diag.includes('hyperagent-core 1.2.3') && diag.includes('Electron 34.0.0 · Chromium 132 · Node 20') && diag.includes('JDK 17.0.9 · Maven 3.9.6 (PATH) · Git 없음') && (require('./markdown.js').renderMarkdown(diag).match(/<pre>/g) || []).length === 1, diag);
        check('환경 점검: java · mvn · git 버전 읽기', ec.parseJavaVersion('openjdk version "17.0.9" 2023-10-17').major === 17 && ec.parseJavaVersion('java version "1.8.0_392"').major === 8 && ec.parseJavaVersion('openjdk 21.0.2 2024-01-16').major === 21 && ec.parseJavaVersion("'java' is not recognized").major === 0 && ec.parseMavenVersion('Apache Maven 3.9.6 (bc0240f)') === '3.9.6' && ec.parseMavenVersion('') === '' && ec.parseGitVersion('git version 2.43.0.windows.1') === '2.43.0');
        const mdOk = ec.buildWelcome({ product: 'HyperAgent Studio', version: '9.9.9', firstRun: true, env: { java: { major: 17, raw: '17.0.9' }, maven: '3.9.6', mavenSource: 'PATH', git: '2.43.0' } });
        const mdBad = ec.buildWelcome({ product: 'HyperAgent Studio', version: '9.9.9', firstRun: false, env: { java: { major: 8, raw: '1.8.0_392' }, maven: '', mavenSource: '', git: '' } });
        const mdWait = ec.buildWelcome({ product: 'HyperAgent Studio', version: '9.9.9', firstRun: true, env: null });
        check('시작하기: 환경 점검이 끝나기 전에는 확인하는 중이라고 보여 주고, 설치 안내는 넣지 않는다', (mdWait.match(/⏳ 확인하는 중…/g) || []).length === 3 && mdWait.includes('확인하고 있습니다') && !mdWait.includes('adoptium') && !mdWait.includes('⚠️') && !mdWait.includes('준비가 되어 있습니다') && mdWait.includes('공지사항 게시판 만들어서 실행해줘'), mdWait.slice(0, 400));
        const mdWrap = ec.buildWelcome({ product: 'HyperAgent Studio', version: '9.9.9', firstRun: false, env: { java: { major: 0, raw: '' }, maven: '', mavenSource: 'mvnw', git: '2.43.0' } });
        check('시작하기: 준비됐으면 설치 안내가 없고, 없으면 무엇을 설치할지 알려 준다', mdOk.includes('✅ 17.0.9') && mdOk.includes('준비가 되어 있습니다') && !mdOk.includes('adoptium') && mdOk.includes('설치해 주셔서') && mdBad.includes('⚠️ 1.8.0_392 (17 이상이 필요합니다)') && mdBad.includes('adoptium.net') && mdBad.includes('HYPERAGENT_MVN') && mdBad.includes('git-scm.com') && !mdBad.includes('설치해 주셔서') && mdWrap.includes('이 폴더의 mvnw') && !mdWrap.includes('maven.apache.org') && mdWrap.includes('adoptium.net'));
        const welcomeHtml = require('./markdown.js').renderMarkdown(mdBad);
        check('시작하기: 표 · 요청 예시(코드 블록) · 링크로 그려진다', (welcomeHtml.match(/<pre>/g) || []).length === ec.EXAMPLES.length && /<table>/.test(welcomeHtml) && /<a href="https:\/\/adoptium\.net"/.test(welcomeHtml) && welcomeHtml.includes('공지사항 게시판 만들어서 실행해줘'), welcomeHtml.slice(0, 300));
        // 변경 내역 (순수 함수 + 실제 파일)
        const cl = require('./changelog.cjs');
        const sample = '# 변경 내역\n\n머리말\n\n## 1.2.0 (2026-01-02)\n\n### 새로 생긴 것\n\n- 가\n\n## 1.1.9\n\n- 나\n\n### 덧붙임\n- 다\n';
        const parsed = cl.parse(sample);
        check('변경 내역: 버전별로 나누고, 없는 버전은 없다고 한다', parsed.length === 2 && parsed[0].version === '1.2.0' && parsed[0].date === '2026-01-02' && parsed[0].body === '### 새로 생긴 것\n\n- 가' && parsed[1].date === '' && parsed[1].body.endsWith('- 다') && cl.entryFor(sample, '9.9.9') === null && cl.releaseNotes(sample, '9.9.9') === '', parsed);
        check('변경 내역: 켰을 때 보여 줄 화면 (처음 → 시작하기, 올린 뒤 → 새로운 기능, 그 밖에는 없음)', cl.startupView({}, '1.0.6') === 'welcome' && cl.startupView({ welcomed: true }, '1.0.6') === 'whatsnew' && cl.startupView({ welcomed: true, lastVersion: '1.0.5' }, '1.0.6') === 'whatsnew' && cl.startupView({ welcomed: true, lastVersion: '1.0.6' }, '1.0.6') === null && cl.startupView({ welcomed: true, lastVersion: '1.10.0' }, '1.9.0') === null && cl.startupView({ welcomed: false, lastVersion: '1.0.5' }, '1.0.6') === 'welcome');
        const notesMd = cl.releaseNotes(sample, '1.2.0', { site: 'https://site.example', installer: 'Setup-1.2.0.exe' });
        check('변경 내역: 릴리스 노트에 내려받기 안내와 그 버전의 내용만 들어간다', notesMd.startsWith('## HyperAgent Studio 1.2.0\n') && notesMd.includes('**https://site.example**') && notesMd.includes('`Setup-1.2.0.exe`') && notesMd.includes('- 가') && !notesMd.includes('- 나') && notesMd.includes('SmartScreen') && notesMd.trim().endsWith('Apache License 2.0.'), notesMd);
        const realLog = fs.readFileSync(path.join(__dirname, 'help', 'changelog.ko.md'), 'utf8');
        const thisVersion = JSON.parse(fs.readFileSync(path.join(__dirname, 'package.json'), 'utf8')).version;
        const realEntries = cl.parse(realLog);
        const wn = cl.whatsNewMarkdown(realLog, thisVersion, '1.0.0');
        check('변경 내역: 지금 버전의 항목이 맨 위에 있고, 새로운 기능 화면으로 그려진다', realEntries.length >= 6 && realEntries[0].version === thisVersion && realEntries[0].body.length > 20 && realEntries.every(e => e.date) && wn.startsWith('# 새로운 기능\n') && wn.includes(`**${thisVersion}** 로 올렸습니다 (이전: 1.0.0)`) && !wn.includes('# 변경 내역') && (require('./markdown.js').renderMarkdown(wn).match(/<h2/g) || []).length === realEntries.length, [realEntries.map(e => e.version), wn.slice(0, 200)]);
        const md2html = require('./markdown.js').renderMarkdown;
        const block = cl.pageHtml(sample + '\n## 1.1.8\n\n- 라\n', md2html, { limit: 2 }), blockUpTo = cl.pageHtml(sample, md2html, { upTo: '1.1.9' });
        check('변경 내역: 사이트용 HTML 은 최신 몇 개만, 맨 위만 펼치고, 아직 내지 않은 버전은 뺀다', (block.match(/<details/g) || []).length === 2 && block.includes('<details open><summary><span>버전 1.2.0</span><span class="when">2026-01-02</span>') && block.includes('<li>가</li>') && !block.includes('라') && !blockUpTo.includes('1.2.0') && blockUpTo.includes('<details open><summary><span>버전 1.1.9</span></summary>'), [block, blockUpTo]);
        {
            const rel3 = require('./release.cjs');
            const pageSample = '<main>\n        <!-- changelog:start -->\nold\n        <!-- changelog:end -->\n</main>';
            const swapped = rel3.setPageChangelog(pageSample, 'NEW');
            const landingPage = fs.readFileSync(path.join(__dirname, '..', 'landing', 'public', 'index.html'), 'utf8');
            const liveVersion = (/LATEST_VERSION\s*=\s*"([\d.]+)"/.exec(fs.readFileSync(path.join(__dirname, '..', 'landing', 'wrangler.toml'), 'utf8')) || [])[1];
            const inPage = landingPage.slice(landingPage.indexOf('<!-- changelog:start -->'), landingPage.indexOf('<!-- changelog:end -->'));
            check('소개 쪽: 변경 내역 구역만 바꾸고, 지금 사이트의 버전 항목이 실려 있다', swapped.found && swapped.text === '<main>\n        <!-- changelog:start -->\nNEW\n        <!-- changelog:end -->\n</main>' && rel3.setPageChangelog(swapped.text, 'NEW').text === swapped.text && !rel3.setPageChangelog('<main></main>', 'x').found && liveVersion && inPage.includes(`버전 ${liveVersion}</span>`) && landingPage.includes('href="#changelog"'), [swapped, liveVersion, inPage.slice(0, 200)]);
        }
        {
            // 소개 쪽의 검색 엔진용 자료: 구조화 데이터의 버전이 화면의 버전과 같고, robots · sitemap 이 사이트 주소를 가리킨다
            const rel4 = require('./release.cjs');
            const pub = path.join(__dirname, '..', 'landing', 'public');
            const html = fs.readFileSync(path.join(pub, 'index.html'), 'utf8');
            const ldText = (/<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(html) || [])[1] || '';
            let ldJson = null; try { ldJson = JSON.parse(ldText); } catch (e) { /* 아래에서 실패로 잡힌다 */ }
            const shownVersion = (/<span data-version>([\d.]+)<\/span>/.exec(html) || [])[1];
            const bumpedPage = rel4.setPageVersion(html, '9.8.7');
            const robots = fs.readFileSync(path.join(pub, 'robots.txt'), 'utf8'), sitemap = fs.readFileSync(path.join(pub, 'sitemap.xml'), 'utf8');
            check('소개 쪽: 구조화 데이터 · robots · sitemap 이 맞고, 버전을 올리면 구조화 데이터도 같이 바뀐다', ldJson && ldJson['@type'] === 'SoftwareApplication' && ldJson.softwareVersion === shownVersion && ldJson.offers.price === '0' && /비공식/.test(ldJson.description) && JSON.parse((/ld\+json">([\s\S]*?)<\/script>/.exec(bumpedPage.text))[1]).softwareVersion === '9.8.7' && bumpedPage.count === 4 && robots.includes('Sitemap: https://egov.weaid.ai/sitemap.xml') && sitemap.includes('<loc>https://egov.weaid.ai/</loc>') && rel4.setSitemapDate(sitemap, '2030-01-02').includes('<lastmod>2030-01-02</lastmod>'), [ldJson, shownVersion, bumpedPage.count]);
        }
        // 릴리스 올리기 도구 (순수 함수)
        const rel2 = require('./release.cjs');
        {
            // 설치본 점검 기록: 지금 설치 파일로 통과한 기록일 때만 올릴 수 있다
            const stamp = { size: 100, mtimeMs: 5 }, good = { version: '1.2.3', ok: true, summary: '통과: 193개 통과, 0개 실패', at: '2026-01-01T00:00:00.000Z', installer: { size: 100, mtimeMs: 5 } };
            const st = (record, version = '1.2.3', s = stamp) => rel2.packageCheckState(record, version, s);
            const states = { good: st(good), none: st(null), other: st(good, '1.2.4'), changed: st(good, '1.2.3', { size: 101, mtimeMs: 5 }), gone: st(good, '1.2.3', null), failed: st({ ...good, ok: false, summary: '실패: 192개 통과, 1개 실패' }) };
            check('릴리스 도구: 설치본 점검은 지금 설치 파일로 통과한 기록만 인정한다 (없음 · 다른 버전 · 파일이 바뀜 · 실패는 막는다)', states.good.ok && states.good.reason.includes('193개') && !states.none.ok && !states.other.ok && /1\.2\.3/.test(states.other.reason) && !states.changed.ok && /바뀌었습니다/.test(states.changed.reason) && !states.gone.ok && !states.failed.ok && states.failed.reason.includes('1개 실패') && rel2.installerStamp(path.join(__dirname, 'no-such-file.exe')) === null && rel2.installerStamp(__filename).size > 0, states);
        }
        const A = 'a'.repeat(64), B = 'b'.repeat(64), C = 'c'.repeat(64);
        const merged = rel2.mergeChecksums(`${A} HyperAgent-Studio-Setup-1.0.1-x64.exe\nnot a checksum line\n${B} HyperAgent-Studio-Setup-1.0.2-x64.exe\n`, 'HyperAgent-Studio-Setup-1.0.2-x64.exe', C);
        check('릴리스 도구: 체크섬 파일은 이 버전 줄을 바꾸고 다른 버전 줄은 남긴다', merged === `${C} HyperAgent-Studio-Setup-1.0.2-x64.exe\n${A} HyperAgent-Studio-Setup-1.0.1-x64.exe\n` && rel2.mergeChecksums('', 'x.exe', A) === `${A} x.exe\n`, merged);
        const bumped = rel2.bumpReferences('get hyperagent-studio-v1.0.1/HyperAgent-Studio-Setup-1.0.1-x64.exe (since 1.0.1)', '1.0.1', '1.0.2');
        const toml = rel2.setLatestVersion('[vars]\nLATEST_VERSION = "1.0.1"\n', '1.0.2'), pageV = rel2.setPageVersion('<b>v<span data-version>1.0.1</span></b> 1.0.1 <span data-version>1.0.1</span>', '1.0.2');
        check('릴리스 도구: 설치 파일 이름 · 태그 · 사이트의 버전 표기만 바꾼다', bumped.count === 2 && bumped.text === 'get hyperagent-studio-v1.0.2/HyperAgent-Studio-Setup-1.0.2-x64.exe (since 1.0.1)' && rel2.bumpReferences('x', '1.0.2', '1.0.2').count === 0 && toml.previous === '1.0.1' && toml.text.includes('LATEST_VERSION = "1.0.2"') && rel2.setLatestVersion('nothing', '1.0.2') === null && pageV.count === 2 && pageV.text === '<b>v<span data-version>1.0.2</span></b> 1.0.1 <span data-version>1.0.2</span>', [bumped, toml, pageV]);
    }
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
    // 예전 버전처럼 평문 설정에 남긴 키: 화면을 열면 보호 저장소로 옮겨져야 한다
    const legacyKey = 'sk-or-v1-legacy-test-key-0000';
    await context.globalState.update('hyperagent_openrouter_api_key', legacyKey);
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
    {
        // LLM API 키: 평문 설정 → 보호 저장소로 옮기고, 저장 · 교체 · 지우기도 보호 저장소에서 한다
        const keyMsg = (key) => waitFor(() => posted.find(m => m && m.type === 'apiKeyLoaded' && m.apiKey === key), 5000);
        const migrated = await keyMsg(legacyKey);
        check('API 키: 평문 설정의 키를 보호 저장소로 옮기고 평문은 지운다', Boolean(migrated) && context.globalState.get('hyperagent_openrouter_api_key') === undefined && (await context.secrets.get('hyperagent.llmApiKey')) === legacyKey, posted.filter(m => m && m.type === 'apiKeyLoaded'));
        const initMsg = posted.find(m => m && m.type === 'init');
        check('API 키: 첫 화면 메시지(init)에는 키를 싣지 않는다 (보호 저장소에서 읽은 뒤 따로 보낸다)', Boolean(initMsg) && initMsg.apiKey === undefined, initMsg && Object.keys(initMsg));
        received.fire({ type: 'saveApiKey', apiKey: ' sk-or-v1-replaced-test-1111 ' });
        check('API 키: 교체한 키를 다듬어 보호 저장소에 남긴다', Boolean(await keyMsg('sk-or-v1-replaced-test-1111')) && (await context.secrets.get('hyperagent.llmApiKey')) === 'sk-or-v1-replaced-test-1111' && context.globalState.get('hyperagent_openrouter_api_key') === undefined);
        received.fire({ type: 'saveApiKey', apiKey: '' });
        check('API 키: 지우면 보호 저장소에서 사라진다', Boolean(await keyMsg('')) && !(await context.secrets.get('hyperagent.llmApiKey')));
    }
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
    fs.writeFileSync(path.join(workspaceRoot, 'src', 'calc.js'), 'export function double(n) {\n  return n;\n}\n');
    // 변경 검토를 시험하려고 Git 저장소로 만든다
    let hasGit = true;
    try {
        const g = (...args) => cp.execFileSync('git', ['-c', 'user.name=test', '-c', 'user.email=test@example.invalid', '-c', 'core.autocrlf=false', ...args], { cwd: workspaceRoot, stdio: 'ignore' });
        g('init', '-q'); g('add', '-A'); g('commit', '-q', '-m', 'init');
    } catch (e) { hasGit = false; }
    // 가짜 LLM (OpenAI 호환): 도구 결과가 아직 없으면 edit_file 을 부르고, 있으면 마무리 문장을 돌려준다
    const llmRequests = [];
    const voiceRequests = [];      // 음성 대화가 보낸 요청
    const fishRequests = [];       // Fish 음성 서버(가짜)가 받은 읽기 요청
    const geminiRequests = [];     // 가짜 Gemini 가 받은 요청
    const llm = http.createServer((req, res) => {
        // 가짜 Gemini (Interactions API): /gemini/v1beta/models · /gemini/v1beta/interactions
        if (req.url.startsWith('/gemini/v1beta/')) {
            const keyOk = req.headers['x-goog-api-key'] === 'AIzaTest-gem-key-0123456789';
            // 실제 Google 응답과 같은 모양: 틀린 키는 400 + reason API_KEY_INVALID, /interactions 는 배열로 감싼다
            const fail = (status, code, message) => { const e = { error: { code: status, message, status: 'INVALID_ARGUMENT', details: [{ '@type': 'type.googleapis.com/google.rpc.ErrorInfo', reason: code }] } }; res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(req.url.endsWith('/interactions') ? [e] : e)); };
            if (req.url === '/gemini/v1beta/models') { if (!keyOk) return fail(400, 'API_KEY_INVALID', 'API key not valid. Please pass a valid API key.'); res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ models: ['gemini-4-neon', 'gemini-4-hydrogen', 'gemini-4-carbon', 'gemini-3.8-flash-tts'].map(n => ({ name: `models/${n}` })) })); return; }
            let gBody = '';
            req.on('data', d => { gBody += d; });
            req.on('end', () => {
                let parsed = {}; try { parsed = JSON.parse(gBody); } catch (e) { /* 무시 */ }
                geminiRequests.push({ body: parsed, key: req.headers['x-goog-api-key'] || '' });
                if (!keyOk) return fail(400, 'API_KEY_INVALID', 'API key not valid. Please pass a valid API key.');
                const out = (content) => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ id: 'i1', status: 'completed', steps: [{ type: 'user_input', content: [] }, { type: 'model_output', content }] })); };
                if (/-tts$/.test(parsed.model)) { const tone = new Float32Array(4800); for (let i = 0; i < tone.length; i++) tone[i] = Math.sin(i / 24000 * 2 * Math.PI * 330) * 0.4; return out([{ type: 'audio', data: require('./voice-audio.cjs').encodeWav(tone, 24000).toString('base64'), mime_type: 'audio/wav' }]); }
                if (Array.isArray(parsed.input) && parsed.input.some(x => x && x.type === 'audio')) return out([{ type: 'text', text: '안녕하세요, 시험입니다. 오늘 날씨 어때요?' }]);
                return out([{ type: 'text', text: '오늘은 **맑고** 포근합니다. 무엇을 도와드릴까요?' }]);
            });
            return;
        }
        // 가짜 Fish 음성 서버 (fish-speech tools/api_server.py 의 /v1/health · /v1/tts 와 같은 모양)
        if (req.url === '/v1/health') { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ status: 'ok' })); return; }
        if ((req.url === '/v1/tts' || req.url === '/cloud/v1/tts') && req.method === 'POST') {
            let fishBody = '';
            req.on('data', d => { fishBody += d; });
            req.on('end', () => {
                let parsed = {}; try { parsed = JSON.parse(fishBody); } catch (e) { /* 무시 */ }
                fishRequests.push({ body: parsed, auth: req.headers.authorization || '', model: req.headers.model || '', cloud: req.url.startsWith('/cloud/') });
                if (req.url.startsWith('/cloud/') && req.headers.authorization === 'Bearer no-scope') { res.writeHead(403, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ status: 403, message: 'this API key or ephemeral token does not have the required scope for this endpoint' })); return; }
                if (req.url.startsWith('/cloud/') && req.headers.authorization === 'Bearer no-credit') { res.writeHead(402, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ status: 402, message: 'No credit' })); return; }
                const tone = new Float32Array(4000); for (let i = 0; i < tone.length; i++) tone[i] = Math.sin(i / 16000 * 2 * Math.PI * 440) * 0.3;
                res.writeHead(200, { 'Content-Type': 'audio/wav' }); res.end(require('./voice-audio.cjs').encodeWav(tone));
            });
            return;
        }
        // 업데이트 확인용 버전 정보도 같은 서버가 내준다
        if (req.url === '/version.json') { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ version: '99.0.0', installer: 'HyperAgent-Studio-Setup-99.0.0-x64.exe' })); return; }
        let body = '';
        req.on('data', d => { body += d; });
        req.on('end', () => {
            let parsed = {};
            try { parsed = JSON.parse(body); } catch (e) { /* 무시 */ }
            // 음성 대화의 요청은 대화 지침으로 알아본다 (편집기의 인라인 완성처럼 도구 목록이 없는 다른 요청과 섞이지 않게)
            if (!Array.isArray(parsed.tools) && Array.isArray(parsed.messages) && parsed.messages[0] && /음성 대화 어시스턴트/.test(String(parsed.messages[0].content))) {
                voiceRequests.push({ body: parsed, auth: req.headers.authorization || '' });
                if (parsed.model === 'limited') { res.writeHead(429, { 'Content-Type': 'application/json', 'Retry-After': '30' }); res.end(JSON.stringify({ error: { message: 'rate limited' } })); return; }
                res.writeHead(200, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ choices: [{ index: 0, message: { role: 'assistant', content: '네, **들립니다**. `npm test` 로 확인해 보세요.' }, finish_reason: 'stop' }] }));
                return;
            }
            llmRequests.push(parsed);
            const toolResults = (parsed.messages || []).filter(m => m.role === 'tool').length;
            const hasToolResult = toolResults >= 2;
            const call = (id, name, args) => ({ role: 'assistant', content: '', tool_calls: [{ id, type: 'function', function: { name, arguments: JSON.stringify(args) } }] });
            const message = hasToolResult
                ? { role: 'assistant', content: 'double 함수가 두 배를 돌려주도록 고쳤습니다. [가짜 LLM 완료]' }
                : toolResults === 0 ? call('call_1', 'edit_file', { file_path: 'src/calc.js', search: 'return n;', replace: 'return n * 2;' })
                    : call('call_2', 'write_file', { file_path: 'src/generated.js', content: 'export const generated = true;\n' });
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ id: 'x', object: 'chat.completion', choices: [{ index: 0, message, finish_reason: hasToolResult ? 'stop' : 'tool_calls' }], usage: { prompt_tokens: 100, completion_tokens: 20, total_tokens: 120 } }));
        });
    });
    await new Promise(resolve => llm.listen(0, '127.0.0.1', resolve));
    const llmUrl = `http://127.0.0.1:${llm.address().port}/v1/chat/completions`;
    const dataDir = fs.mkdtempSync(path.join(process.env.TEMP || os.tmpdir(), 'hyperagent-desktop-data-'));
    // 이전 실행의 흔적을 미리 넣어 둔다: 로그(→ desktop.log.1 로 남아야 함), 창 크기 · 위치(→ 그대로 떠야 함)
    fs.writeFileSync(path.join(dataDir, 'desktop.log'), 'previous-session-marker\n');
    fs.writeFileSync(path.join(dataDir, 'state.json'), JSON.stringify({ window: { x: 60, y: 40, width: 1240, height: 760, maximized: false } }));
    const port = 9460 + Math.floor(Math.random() * 30);
    const env = { ...process.env, HYPERAGENT_GEMINI_BASE: `http://127.0.0.1:${llm.address().port}/gemini/v1beta`, HYPERAGENT_FISH_CLOUD_URL: `http://127.0.0.1:${llm.address().port}/cloud/v1/tts`, HYPERAGENT_DESKTOP_DATA: dataDir, HYPERAGENT_DESKTOP_DEBUG_PORT: String(port), HYPERAGENT_UPDATE_URL: `http://127.0.0.1:${llm.address().port}/version.json` };
    delete env.ELECTRON_RUN_AS_NODE;
    // HYPERAGENT_DESKTOP_EXE 를 주면 배포 패키지의 실행 파일을 점검한다
    const packagedExe = process.env.HYPERAGENT_DESKTOP_EXE || '';
    const child = packagedExe ? cp.spawn(packagedExe, [workspaceRoot], { env, stdio: 'ignore' }) : cp.spawn(electron, [__dirname, workspaceRoot], { env, stdio: 'ignore' });
    const logFile = path.join(dataDir, 'desktop.log');
    const extraChildren = [];   // 시험 도중 따로 띄운 실행들 — 끝날 때 함께 정리한다
    const readLog = () => { try { return fs.readFileSync(logFile, 'utf8'); } catch (e) { return ''; } };
    try {
        const started = await waitFor(() => /studio view resolved|start failed/.test(readLog()), 240000, 1000);
        check('앱이 뜨고 확장이 구동된다', started && readLog().includes('studio view resolved'), readLog().slice(-900));
        {
            const ready = readLog().split('\n').find(l => l.includes('startup: ready in ')) || '', launch = readLog().split('\n').find(l => l.includes('startup: main process ready ')) || '';
            check('로그: 시작 단계별로 걸린 시간이 남는다', /startup: ready in \d+ms \(icon \d+ms, window \d+ms, studio view, menu \d+ms, workbench page \d+ms, extension load \d+ms, extension activate \d+ms, studio view resolve \d+ms\)/.test(ready) && /main process ready \d+ms after launch/.test(launch), [launch, ready]);
            console.log(`    (시작: ${launch.replace(/^.*startup: /, '')}; ${ready.replace(/^.*startup: /, '')})`);
            const inside = await waitFor(() => readLog().split('\n').find(l => l.includes('startup: workbench page inside ')) || '', 120000, 500) || '';
            check('로그: 작업대 화면이 스스로 잰 시작 시간이 남는다', /inside \(script \d+ms, info \d+ms, loader \d+ms, monaco \d+ms, ready \d+ms/.test(inside), inside);
            console.log(`    (${inside.replace(/^.*startup: /, '')})`);
        }
        if (!readLog().includes('studio view resolved')) return;
        check('로그: 이전 실행의 기록이 desktop.log.1 로 남는다', (() => { try { return fs.readFileSync(`${logFile}.1`, 'utf8').includes('previous-session-marker') && !readLog().includes('previous-session-marker'); } catch (e) { return false; } })());
        // (창이 뜬 뒤) 처음 켠 것이므로 시작하기 화면이 한 번 열려야 한다 — 아래 작업대 점검에서 확인한다
        if (packagedExe) check('배포 패키지: 패키지 안의 확장으로 구동된다', /extension: .*resources[\\/]app[\\/]extension/.test(readLog()), readLog().slice(0, 300));

        const targets = async () => (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).filter(t => t.type === 'page');
        async function evaluate(urlPart, expression) {
            const target = (await targets()).find(t => t.url.includes(urlPart));
            if (!target) throw new Error(`대상 없음: ${urlPart}`);
            const ws = new WebSocket(target.webSocketDebuggerUrl);
            await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
            const result = await new Promise((resolve, reject) => { const timer = setTimeout(() => { try { ws.close(); } catch (e) { /* 이미 닫힘 */ } reject(new Error(`응답 없음: ${urlPart}`)); }, 60000); ws.onclose = () => { clearTimeout(timer); reject(new Error(`연결 끊김: ${urlPart}`)); }; ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id === 1) resolve(m.result); }; ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true } })); });
            ws.close();
            if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception ? result.exceptionDetails.exception.description : result.exceptionDetails.text);
            return result.result.value;
        }
        // 창의 자리 · 크기를 재는 점검은 창이 최소화돼 있으면 할 수 없다 (최소화된 창의 화면은 크기가 바뀌지 않는다).
        // 그럴 때는 같은 폴더로 한 번 더 실행해 창을 되살린다 (앱이 원래 하는 동작), 그리고 언제 최소화됐는지 알려 준다.
        async function ensureWindowShown(where) {
            const minimized = async () => (await evaluate('workbench.html', 'window.screenX')) <= -30000;
            if (!(await minimized())) return;
            const minimizeLine = readLog().split('\n').filter(l => l.includes('window: minimized')).pop() || '';
            const when = minimizeLine.slice(0, 24), how = (/minimized \(([^)]*)\)/.exec(minimizeLine) || [])[1] || '';
            const before = when ? checkTimes.filter(c => c.at <= when).pop() : null, after = when ? checkTimes.find(c => c.at > when) : null;
            console.log(`    (창이 최소화돼 있어 되살립니다: ${where}. 최소화된 때 ${when || '?'}${how ? ` (${how})` : ''}, 앱이 스스로 내리는 일은 없으므로 밖에서 내린 것입니다 — 직전에 끝난 점검 "${before ? before.name : '?'}", 그때 하던 점검 "${after ? after.name : '?'}")`);
            const envShow = { ...env }; delete envShow.HYPERAGENT_DESKTOP_DEBUG_PORT;
            await new Promise((resolve) => { const c = packagedExe ? cp.spawn(packagedExe, [workspaceRoot], { env: envShow, stdio: 'ignore' }) : cp.spawn(electron, [__dirname, workspaceRoot], { env: envShow, stdio: 'ignore' }); extraChildren.push(c); const timer = setTimeout(() => { try { c.kill(); } catch (e) { /* 무시 */ } resolve(); }, 60000); c.on('exit', () => { clearTimeout(timer); resolve(); }); });
            await waitFor(async () => !(await minimized()), 15000, 500);
            await sleep(800);
        }
        const file = path.join(workspaceRoot, 'src', 'math.js');
        const fileJs = JSON.stringify(file);

        check('작업대: Monaco 편집기가 준비된다', await waitFor(() => evaluate('workbench.html', 'Boolean(window.__workbench && window.__workbench.ready)'), 60000, 500));
        // 켤 때의 업데이트 확인: 시험용 서버가 99.0.0 을 알려 주므로 알림이 떠야 한다 (창은 뜨지 않는다)
        const notice = await waitFor(() => evaluate('workbench.html', "(() => { const t = [...document.querySelectorAll('#toasts .toast.action')].find(e => e.textContent.includes('99.0.0')); return t ? t.textContent : null; })()"), 100000, 500);
        check('업데이트 알림: 켤 때 새 버전이 있으면 누를 수 있는 알림이 뜨고, 확인한 시각이 기록된다', notice && /update check \(auto\): newer 99\.0\.0/.test(readLog()) && await waitFor(() => { try { return JSON.parse(fs.readFileSync(path.join(dataDir, 'state.json'), 'utf8')).lastUpdateCheck > 0; } catch (e) { return false; } }, 10000, 500), [notice, readLog().split('\n').filter(l => l.includes('update check'))]);
        // 처음 켰을 때의 시작하기 화면: 준비 상태 표, 요청 예시, 복사 단추
        const welcome = await waitFor(() => evaluate('workbench.html', "(() => { const t = [...window.__workbench.tabs.values()].find(x => x.path === 'view:help:시작하기'); if (!t) return null; const v = document.getElementById('viewer'); const pres = v.querySelectorAll('.md pre'); return pres.length && !v.innerText.includes('확인하는 중') ? { active: document.querySelector('#tabs .tab.active .nm').textContent === t.title, rows: v.querySelectorAll('table tr').length, examples: pres.length, buttons: v.querySelectorAll('.md pre .copyBtn:not(.useBtn)').length, first: pres[0].querySelector('code').textContent, text: v.innerText.slice(0, 80), table: (v.querySelector('table') || {}).innerText || '' } : null; })()"), 120000, 500);
        check('시작하기: 처음 켜면 준비 상태와 요청 예시가 탭으로 열린다', welcome && welcome.active && welcome.rows === 4 && welcome.examples >= 3 && welcome.buttons === welcome.examples && welcome.first === '공지사항 게시판 만들어서 실행해줘', welcome);
        check('시작하기: 화면을 먼저 띄운 뒤 환경을 확인해 표를 채운다', (() => { const l = readLog(); const a = l.indexOf('welcome: shown, checking environment'), b = l.indexOf('environment: java '); return a >= 0 && b > a; })() && welcome && !/확인하는 중/.test(welcome.table), welcome && welcome.table);
        check('시작하기: 환경 점검 결과가 로그에 남고, 다시 켜도 뜨지 않도록 기록된다', /environment: java /.test(readLog()) && await waitFor(() => { try { return JSON.parse(fs.readFileSync(path.join(dataDir, 'state.json'), 'utf8')).welcomed === true; } catch (e) { return false; } }, 10000, 500), readLog().split('\n').filter(l => l.includes('environment')));
        if (welcome) {
            const copied = await evaluate('workbench.html', "(async () => { const b = document.querySelector('#viewer .md pre .copyBtn:not(.useBtn)'); let text = null; const orig = navigator.clipboard.writeText.bind(navigator.clipboard); navigator.clipboard.writeText = (t) => { text = t; return Promise.resolve(); }; b.click(); await new Promise(r => setTimeout(r, 100)); navigator.clipboard.writeText = orig; return { text, label: b.textContent }; })()");
            const used = await evaluate('workbench.html', "(async () => { const b = document.querySelector('#viewer .md pre .useBtn'); if (!b) return null; b.click(); for (let i = 0; i < 80 && !/넣었습니다/.test(b.textContent); i++) await new Promise(r => setTimeout(r, 100)); await new Promise(r => setTimeout(r, 300)); return { label: b.textContent, count: document.querySelectorAll('#viewer .md pre .useBtn').length, connected: b.isConnected, visibility: document.visibilityState }; })()");
            const studioInput = await evaluate('studio.html', "({ value: document.getElementById('promptInput').value, focused: document.activeElement === document.getElementById('promptInput'), visible: document.getElementById('promptInput').offsetParent !== null })");
            check('시작하기: "입력창에 넣기"가 요청 문장을 스튜디오 입력창에 넣는다 (실행은 하지 않는다)', used && used.count >= 3 && /넣었습니다/.test(used.label) && studioInput.value === '공지사항 게시판 만들어서 실행해줘' && studioInput.visible && llmRequests.length === 0, [used, studioInput, llmRequests.length]);
            await evaluate('studio.html', "(() => { const el = document.getElementById('promptInput'); el.value = ''; el.dispatchEvent(new Event('input', { bubbles: true })); })()");
            check('시작하기: 복사 단추가 요청 문장을 복사한다', copied && copied.text === '공지사항 게시판 만들어서 실행해줘' && copied.label === '복사됨', copied);
        }
        const tree = await waitFor(async () => { const t = await evaluate('workbench.html', "[...document.querySelectorAll('#tree .node')].map(n => n.textContent)"); return t.length >= 2 ? t : null; }, 15000);
        check('작업대: 파일 탐색기에 작업 폴더가 보인다', tree && tree.some(t => t.includes('src')) && tree.some(t => t.includes('README.md')), tree);
        const openedTab = await evaluate('workbench.html', `(async () => { await window.__workbench.openFile(${fileJs}, { line: 1 }); const t = [...window.__workbench.tabs.values()].find(x => x.model && !x.virtual); return t ? { title: t.title, lang: t.model.getLanguageId(), text: t.model.getValue() } : null; })()`);
        check('작업대: 파일이 편집기 탭으로 열리고 언어를 알아본다', openedTab && openedTab.title === 'math.js' && openedTab.lang === 'javascript' && openedTab.text.includes('return a + b'), openedTab);

        fs.writeFileSync(file, 'export function add(a, b) {\n  return a + b; // 에이전트가 고침\n}\n');
        check('작업대: 디스크에서 바뀐 파일이 편집기에 반영된다', await waitFor(() => evaluate('workbench.html', "[...window.__workbench.tabs.values()].find(x => x.model && !x.virtual).model.getValue().includes('에이전트가 고침')"), 15000, 500));
        const saved = await evaluate('workbench.html', `window.desktop.write(${fileJs}, 'export const saved = true;\\n')`);
        check('작업대: 저장이 디스크에 쓰인다', saved && saved.ok && fs.readFileSync(file, 'utf8') === 'export const saved = true;\n', saved);
        const outside = await evaluate('workbench.html', `window.desktop.read(${JSON.stringify(path.join(os.homedir(), 'no-such-file.txt'))})`);
        check('작업대: 작업 폴더 밖의 파일은 열지 않는다', outside && /작업 폴더 밖/.test(outside.error || ''), outside);

        // 진단
        const bad = path.join(workspaceRoot, 'src', 'bad.js');
        fs.writeFileSync(bad, 'function broken( {\n  return 1;\n}\n');
        await evaluate('workbench.html', `window.__workbench.openFile(${JSON.stringify(bad)}, {})`);
        const problems = await waitFor(async () => { const t = await evaluate('workbench.html', "document.getElementById('stProblems').textContent"); return /⛔ [1-9]/.test(t) ? t : null; }, 90000, 500);
        check('작업대: 문법 오류가 문제로 표시된다 (확장의 진단으로 전달)', Boolean(problems), problems);
        // 파일에서 찾기
        const hits = await evaluate('workbench.html', "(async () => { document.getElementById('searchInput').value = 'saved'; await window.__workbench.runSearch(); return [...document.querySelectorAll('#searchResults .shit')].map(h => h.title); })()");
        check('작업대: 파일에서 찾기가 위치를 보여준다', hits.some(h => /math\.js:1$/.test(h)), hits);
        {
            // 선택 단추: 정규식을 켜면 정규식으로 찾고, 강조 길이가 일치한 길이를 따른다. 잘못된 정규식은 오류로 알려 준다.
            const rx = await evaluate('workbench.html', "(async () => { const w = window.__workbench, $ = (id) => document.getElementById(id); $('btnSearchRegex').click(); $('searchInput').value = 's[a-z]ved'; await w.runSearch(); const hit = document.querySelector('#searchResults .shit b'); const on = $('btnSearchRegex').classList.contains('on'); const saved = localStorage.getItem('hyperagent.searchOptions'); $('searchInput').value = '('; await w.runSearch(); const note = document.querySelector('#searchResults .snote').textContent; $('btnSearchRegex').click(); return { bold: hit && hit.textContent, on, saved, note, off: !$('btnSearchRegex').classList.contains('on') }; })()");
            check('작업대: 파일에서 찾기의 정규식 선택이 동작하고 기억된다', rx && rx.bold === 'saved' && rx.on && /"regex":true/.test(rx.saved) && /정규식이 올바르지 않습니다/.test(rx.note) && rx.off, rx);
        }
        {
            // 대소문자 구분 · 단어 단위 단추
            const tog = await evaluate('workbench.html', "(async () => { const w = window.__workbench, $ = (id) => document.getElementById(id); const count = async (q) => { $('searchInput').value = q; await w.runSearch(); return document.querySelectorAll('#searchResults .shit').length; }; const loose = await count('SAVED'); $('btnSearchCase').click(); const strict = await count('SAVED'); $('btnSearchCase').click(); const part = await count('save'); $('btnSearchWord').click(); const word = await count('save'); $('btnSearchWord').click(); return { loose, strict, part, word, left: localStorage.getItem('hyperagent.searchOptions') }; })()");
            check('작업대: 파일에서 찾기의 대소문자 구분 · 단어 단위 단추가 결과를 좁힌다', tog && tog.loose >= 1 && tog.strict === 0 && tog.part >= 1 && tog.word === 0 && !/true/.test(tog.left), tog);
        }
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

        // 작업 폴더 감시: 바깥에서 만든 파일이 새로 고침 없이 탐색기에 나타난다
        fs.writeFileSync(path.join(workspaceRoot, 'outside.txt'), 'made outside\n');
        check('작업대: 바깥에서 생긴 파일이 탐색기에 바로 나타난다', await waitFor(() => evaluate('workbench.html', "[...document.querySelectorAll('#tree .node')].some(n => n.textContent.includes('outside.txt'))"), 3500, 250));
        // 변경된 파일 검토 · 되돌리기 (Git)
        const answer = "const answer = async (text) => { await new Promise(r => setTimeout(r, 400)); const i = document.getElementById('dlgInput'); if (text !== undefined) i.value = text; i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' })); };";
        if (hasGit) {
            const changes = await evaluate('workbench.html', "(async () => { await window.__workbench.refreshChanges(); return window.__workbench.changes.map(c => c.status + ' ' + c.rel + (c.session ? ' session' : '')); })()");
            {
                const want = cp.spawnSync('git', ['symbolic-ref', '--short', 'HEAD'], { cwd: workspaceRoot, encoding: 'utf8' }).stdout.trim();
                const shown = await evaluate('workbench.html', "({ text: document.getElementById('stBranch').textContent, title: document.getElementById('stBranch').title })");
                check('상태 줄: Git 가지 이름이 보인다', Boolean(want) && shown.text === `Git: ${want}` && shown.title.includes('원격 가지 없음'), { want, shown });
            }
            check('변경된 파일: Git 상태와 이번 세션의 변경을 함께 보여준다', changes.includes('M src/math.js session') && changes.includes('U src/bad.js'), changes);
            const reverted = await evaluate('workbench.html', `(async () => { ${answer} const w = window.__workbench; const c = w.changes.find(x => x.rel === 'src/math.js'); const p = w.revertChange(c); await answer(); const ok = await p; return { ok, left: w.changes.map(x => x.rel), text: [...w.tabs.values()].find(t => t.title === 'math.js').model.getValue() }; })()`);
            check('변경된 파일: 이번 세션에서 바뀌기 전으로 되돌린다', reverted.ok && reverted.text.includes('return a + b') && !reverted.left.includes('src/math.js') && fs.readFileSync(file, 'utf8').includes('return a + b'), reverted);
            const trashed = await evaluate('workbench.html', `(async () => { ${answer} const w = window.__workbench; const c = w.changes.find(x => x.rel === 'src/bad.js'); const p = w.revertChange(c); await answer(); const ok = await p; return { ok, left: w.changes.map(x => x.rel), tabs: [...w.tabs.values()].map(t => t.title) }; })()`);
            check('변경된 파일: 새 파일은 휴지통으로 보내고 탭을 닫는다', trashed.ok && !fs.existsSync(bad) && !trashed.left.includes('src/bad.js') && !trashed.tabs.includes('bad.js'), trashed);
        }
        // 탐색기 파일 작업
        const srcDir = JSON.stringify(path.join(workspaceRoot, 'src'));
        const created = await evaluate('workbench.html', `(async () => { ${answer} const p = window.__workbench.createEntry(${srcDir}, 'file'); await answer('new-file.js'); const made = await p; return { made, tabs: [...window.__workbench.tabs.values()].map(t => t.title) }; })()`);
        check('탐색기: 새 파일을 만들고 연다', created.made && fs.existsSync(path.join(workspaceRoot, 'src', 'new-file.js')) && created.tabs.includes('new-file.js'), created);
        const badName = await evaluate('workbench.html', `window.desktop.fsOp({ op: 'create-file', path: ${srcDir}, name: '../escape.js' })`);
        check('탐색기: 경로를 벗어나는 이름은 거부한다', Boolean(badName.error) && !fs.existsSync(path.join(workspaceRoot, 'escape.js')), badName);
        const renamed = await evaluate('workbench.html', `(async () => { ${answer} const p = window.__workbench.renameEntry({ path: ${JSON.stringify(path.join(workspaceRoot, 'src', 'new-file.js'))}, name: 'new-file.js', dir: false }); await answer('renamed.js'); const to = await p; await new Promise(r => setTimeout(r, 800)); return { to, tabs: [...window.__workbench.tabs.values()].map(t => t.title) }; })()`);
        check('탐색기: 이름을 바꾸면 열린 탭도 따라간다', renamed.to && fs.existsSync(path.join(workspaceRoot, 'src', 'renamed.js')) && renamed.tabs.includes('renamed.js') && !renamed.tabs.includes('new-file.js'), renamed);
        const removed = await evaluate('workbench.html', `(async () => { ${answer} const p = window.__workbench.trashEntry({ path: ${JSON.stringify(path.join(workspaceRoot, 'src', 'renamed.js'))}, name: 'renamed.js', dir: false }); await answer(); const ok = await p; return { ok, tabs: [...window.__workbench.tabs.values()].map(t => t.title) }; })()`);
        check('탐색기: 삭제는 휴지통으로 보내고 탭을 닫는다', removed.ok && !fs.existsSync(path.join(workspaceRoot, 'src', 'renamed.js')) && !removed.tabs.includes('renamed.js'), removed);

        // 에이전트 실행 전체 흐름 (가짜 LLM): 스튜디오에서 요청 → 도구가 파일 수정 → 편집기 · 변경 목록 · 실행 기록에 반영
        const calc = path.join(workspaceRoot, 'src', 'calc.js');
        await evaluate('workbench.html', `window.__workbench.openFile(${JSON.stringify(calc)}, {})`);
        await evaluate('studio.html', `(() => { const api = acquireVsCodeApi(); api.postMessage({ type: 'saveApiKey', apiKey: 'test-key', customEndpoint: ${JSON.stringify(llmUrl)} }); api.postMessage({ type: 'runPrompt', prompt: 'Fix the double function in src/calc.js so that it returns twice its input.' }); })()`);
        const edited = await waitFor(() => fs.readFileSync(calc, 'utf8').includes('return n * 2;'), 90000, 500);
        check('에이전트: 가짜 LLM 의 도구 호출로 파일이 수정된다', Boolean(edited), { requests: llmRequests.length, file: fs.readFileSync(calc, 'utf8'), log: readLog().slice(-400) });
        check('에이전트: LLM 요청에 도구 목록과 시스템 프롬프트가 실린다', llmRequests.length >= 1 && Array.isArray(llmRequests[0].tools) && llmRequests[0].tools.some(t => t.function && t.function.name === 'edit_file') && (llmRequests[0].messages || []).some(m => m.role === 'system'), llmRequests.length);
        const finished = await waitFor(() => evaluate('studio.html', "document.body.innerText.includes('[가짜 LLM 완료]')"), 60000, 500);
        check('에이전트: 마무리 답이 스튜디오 화면에 나온다', Boolean(finished), llmRequests.length);
        const inEditor = await waitFor(() => evaluate('workbench.html', "(() => { const t = [...window.__workbench.tabs.values()].find(x => x.title === 'calc.js'); return t && t.model.getValue().includes('return n * 2;') && t.baseline !== undefined && t.baseline.includes('return n;'); })()"), 15000, 500);
        check('에이전트: 고친 내용이 편집기에 반영되고 변경 전 내용이 비교 기준으로 남는다', Boolean(inEditor));
        const agentChanges = await evaluate('workbench.html', "(async () => { await window.__workbench.refreshChanges(); return window.__workbench.changes.map(c => c.status + ' ' + c.rel + (c.session ? ' session' : '')); })()");
        check('에이전트: 고친 파일이 변경된 파일 목록에 나온다', agentChanges.some(c => c.startsWith('M src/calc.js') && c.endsWith('session')), agentChanges);
        const followed = await waitFor(() => evaluate('workbench.html', "[...window.__workbench.tabs.values()].some(t => t.title === 'generated.js')"), 15000, 500);
        check('에이전트: 실행 중에 새로 만든 파일을 편집기가 따라가서 연다', Boolean(followed) && fs.existsSync(path.join(workspaceRoot, 'src', 'generated.js')));
        check('에이전트: 실행이 끝나면 실행 중 표시가 꺼진다', await waitFor(() => evaluate('workbench.html', "!window.__workbench.agentRunning && document.getElementById('stAgent').textContent === ''"), 20000, 500));
        const runsDir = path.join(workspaceRoot, '.hyperagent', 'runs');
        const runFile = await waitFor(() => fs.existsSync(runsDir) && fs.readdirSync(runsDir).find(f => f !== 'index.json'), 20000, 500);
        const run = runFile ? JSON.parse(fs.readFileSync(path.join(runsDir, runFile), 'utf8')) : null;
        check('에이전트: 실행 기록이 남는다 (도구 호출 포함)', run && JSON.stringify(run).includes('edit_file'), runFile);

        // 이번 에이전트 실행 전(체크포인트) 기준: Git 과 무관하게 비교 · 되돌리기
        const runInfo = await evaluate('workbench.html', `(async () => { await window.__workbench.refreshChanges(); const base = await window.desktop.runBase(${JSON.stringify(calc)}); return { base: base && base.text, changes: window.__workbench.changes.filter(c => c.run).map(c => c.runStatus + ' ' + c.rel) }; })()`);
        check('체크포인트: 에이전트가 고치기 전 내용을 읽는다', typeof runInfo.base === 'string' && runInfo.base.includes('return n;') && !runInfo.base.includes('n * 2'), runInfo);
        check('체크포인트: 가장 최근 실행이 바꾼 파일로 표시된다', runInfo.changes.some(c => c.endsWith('src/calc.js')), runInfo.changes);
        const runReverted = await evaluate('workbench.html', `(async () => { const w = window.__workbench; const c = w.changes.find(x => x.rel === 'src/calc.js'); const p = w.revertChange(c); await new Promise(r => setTimeout(r, 400)); const labels = [...document.querySelectorAll('#pickList .pick')].map(e => e.textContent); const at = labels.findIndex(l => l.includes('에이전트 실행 전')); const input = document.getElementById('dlgInput'); for (let k = 0; k < at; k++) input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown' })); input.dispatchEvent(new KeyboardEvent('keydown', { key: at < 0 ? 'Escape' : 'Enter' })); const ok = await p; return { ok, labels }; })()`);
        check('체크포인트: 파일을 이번 에이전트 실행 전으로 되돌린다', runReverted.ok && fs.readFileSync(calc, 'utf8').includes('return n;') && !fs.readFileSync(calc, 'utf8').includes('n * 2'), runReverted);

        // 셸 세션: cd 가 다음 명령까지 유지된다
        await evaluate('workbench.html', `(() => { window.desktop.shell('cd src'); window.desktop.shell('node -e "console.log(require(\\'path\\').basename(process.cwd()) + \\'@shell-ok\\')"'); })()`);
        check('셸: 작업 폴더 이동이 다음 명령까지 유지된다', await waitFor(() => evaluate('workbench.html', "document.getElementById('outputBody').textContent.includes('src@shell-ok')"), 30000, 500), await evaluate('workbench.html', "document.getElementById('outputBody').textContent.slice(-400)"));

        // 이미지 · Markdown 미리보기
        fs.writeFileSync(path.join(workspaceRoot, 'pic.png'), require('./app-icon.cjs').makeIconPng(32));
        await evaluate('workbench.html', `window.__workbench.openFile(${JSON.stringify(path.join(workspaceRoot, 'pic.png'))}, {})`);
        const image = await waitFor(() => evaluate('workbench.html', "(() => { const img = document.querySelector('#viewer img'); return img && img.naturalWidth ? { w: img.naturalWidth, tab: document.querySelector('#tabs .tab.active .nm').textContent, shown: document.getElementById('viewer').style.display } : null; })()"), 15000, 500);
        check('이미지 파일이 미리보기 탭으로 열린다', image && image.w === 32 && image.tab.includes('pic.png') && image.shown === 'block', image);
        fs.writeFileSync(path.join(workspaceRoot, 'doc.md'), '# 제목\n\n본문 **굵게** `code`\n\n- 하나\n- 둘\n\n| A | B |\n| - | - |\n| 1 | 2 |\n');
        const md = await evaluate('workbench.html', `(async () => { const w = window.__workbench; await w.openFile(${JSON.stringify(path.join(workspaceRoot, 'doc.md'))}, {}); const button = document.getElementById('btnPreview').style.display; const ok = w.openPreview(); await new Promise(r => setTimeout(r, 500)); const v = document.getElementById('viewer'); return { button, ok, h1: (v.querySelector('h1') || {}).textContent, strong: (v.querySelector('strong') || {}).textContent, li: v.querySelectorAll('li').length, td: v.querySelectorAll('td').length }; })()`);
        check('Markdown 미리보기: 제목 · 강조 · 목록 · 표', md.button === '' && md.ok && md.h1 === '제목' && md.strong === '굵게' && md.li === 2 && md.td === 2, md);
        const unsafe = await evaluate('workbench.html', "window.__workbench.renderMarkdown('<script>alert(1)</script> <img src=x onerror=alert(1)> [a](javascript:alert(1)) [b](https://example.com/x)')");
        check('Markdown 미리보기: HTML 은 글자로만 보이고 http(s) 가 아닌 링크는 걸지 않는다', !/<script|<img/i.test(unsafe) && !/href="javascript/i.test(unsafe) && unsafe.includes('<a href="https://example.com/x"'), unsafe);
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
            {
                // 패널은 작업대가 알려 준 자리(쪽 좌표)에 놓인다: 화면 배율을 키워도 편집기 자리에 꼭 맞아야 한다
                const fit = async () => { const wrap = await evaluate('workbench.html', "(() => { const r = document.getElementById('editorWrap').getBoundingClientRect(); return { w: r.width, h: r.height, dpr: window.devicePixelRatio }; })()"); const view = await evaluate('panel-', '({ w: window.innerWidth, h: window.innerHeight, dpr: window.devicePixelRatio })'); return { wrap, view, ok: Math.abs(view.w - wrap.w) <= 2.5 && Math.abs(view.h - wrap.h) <= 2.5 && Math.abs(view.dpr - wrap.dpr) < 0.01 }; };
                await ensureWindowShown('패널 자리 점검');
                const fit0 = await waitFor(async () => { const m = await fit(); return m.ok ? m : null; }, 10000, 500);
                await evaluate('workbench.html', "window.desktop.command('app.zoomIn')");
                const fit1 = await waitFor(async () => { const m = await fit(); return fit0 && m.ok && Math.abs(m.wrap.dpr / fit0.wrap.dpr - 1.2) < 0.02 ? m : null; }, 15000, 500);
                check('패널: 화면 배율을 키워도 편집기 자리에 꼭 맞게 놓인다', fit0 && fit1, [fit0 || await fit(), fit1 || await fit()]);
                await evaluate('workbench.html', "window.desktop.command('app.zoomReset')");
                await waitFor(async () => { const m = await fit(); return fit0 && Math.abs(m.wrap.dpr - fit0.wrap.dpr) < 0.01 && m.ok; }, 15000, 500);
            }
            await evaluate('workbench.html', "(() => { const t = [...window.__workbench.tabs.values()].find(x => x.panel); [...document.querySelectorAll('#tabs .tab')].find(el => el.querySelector('.nm').textContent === t.title).querySelector('.x').click(); })()");
            check('패널 탭을 닫으면 패널이 정리된다', await waitFor(async () => !(await targets()).some(t => /panel-\d+\.html/.test(t.url)), 10000, 500));
        }
        // 도움말: 사용 설명서 탭, 오픈 소스 라이선스, 정보 창
        await evaluate('workbench.html', "window.desktop.command('app.manual')");
        const helpTab = await waitFor(() => evaluate('workbench.html', "(() => { const t = [...window.__workbench.tabs.values()].find(x => x.path === 'view:help:사용 설명서'); if (!t) return null; const v = document.getElementById('viewer'); const h = v.querySelectorAll('h2').length; return h ? { title: t.title, active: document.querySelector('#tabs .tab.active .nm').textContent === t.title, h2: h, tables: v.querySelectorAll('table').length, visible: v.offsetHeight > 0 } : null; })()"), 15000, 500);
        check('도움말: 사용 설명서가 탭으로 열리고 본문이 보인다', helpTab && helpTab.active && helpTab.visible && helpTab.h2 >= 8 && helpTab.tables >= 1, helpTab);
        await evaluate('workbench.html', "window.desktop.command('app.licenses')");
        const licTab = await waitFor(() => evaluate('workbench.html', "(() => { const t = [...window.__workbench.tabs.values()].find(x => x.title && x.title.includes('오픈 소스 라이선스') && x.model); if (!t) return null; const s = t.model.getValue(); return { apache: s.includes('Apache License'), notices: s.includes('THIRD-PARTY NOTICES') && s.includes('Electron'), missing: s.includes('찾지 못했습니다') }; })()"), 15000, 500);
        check('도움말: 오픈 소스 라이선스 문서에 사용권 전문과 고지가 들어 있다', licTab && licTab.apache && licTab.notices && !licTab.missing, licTab);
        await evaluate('workbench.html', "window.desktop.command('app.about')");
        const about = await waitFor(async () => { if (!(await targets()).some(t => t.url.includes('about.html'))) return null; return evaluate('about.html', "document.readyState !== 'complete' ? null : ({ title: document.title, text: document.body.innerText, img: document.querySelector('img').naturalWidth, links: [...document.querySelectorAll('a')].map(a => a.href) })"); }, 15000, 500);
        const appVersion = JSON.parse(fs.readFileSync(path.join(__dirname, 'package.json'), 'utf8')).version;
        check('정보 창: 이름 · 버전 · 구성 요소 · 저작권 · 로고 · 링크가 보인다', about && about.title.includes('HyperAgent Studio') && about.text.includes(appVersion) && about.text.includes('hyperagent-core') && about.text.includes('Electron') && about.text.includes('Copyright ©') && about.text.includes('Apache-2.0') && about.img === 176 && about.links.some(l => l.endsWith('/releases')), about);
        if (about) { await evaluate('about.html', 'window.close()').catch(() => {}); check('정보 창을 닫을 수 있다', await waitFor(async () => !(await targets()).some(t => t.url.includes('about.html')), 10000, 500)); }
        // 새로운 기능: 변경 내역이 탭으로 열린다. 처음 켠 것이므로 저절로 열리지는 않았어야 한다 (시작하기 화면만)
        const autoOpened = await evaluate('workbench.html', "[...window.__workbench.tabs.values()].some(x => x.path === 'view:help:새로운 기능')");
        await evaluate('workbench.html', "window.desktop.command('app.whatsNew')");
        const newsTab = await waitFor(() => evaluate('workbench.html', "(() => { const t = [...window.__workbench.tabs.values()].find(x => x.path === 'view:help:새로운 기능'); if (!t) return null; const v = document.getElementById('viewer'); const h = [...v.querySelectorAll('h2')].map(e => e.textContent); return h.length && document.querySelector('#tabs .tab.active .nm').textContent === t.title ? { h2: h, lead: v.querySelector('p') ? v.querySelector('p').textContent : '' } : null; })()"), 15000, 500);
        check('새로운 기능: 변경 내역이 탭으로 열리고 지금 버전이 맨 위에 있다 (처음 켰을 때는 저절로 열리지 않는다)', autoOpened === false && newsTab && newsTab.h2.length >= 6 && newsTab.h2[0].startsWith(appVersion) && newsTab.lead.includes(appVersion) && /lastVersion/.test(fs.readFileSync(path.join(dataDir, 'state.json'), 'utf8')), [autoOpened, newsTab]);
        // 화면 배율: 크게 하면 작업대와 스튜디오가 함께 커지고, 스튜디오 자리(창 좌표)는 그대로이며, 원래대로 돌아온다
        {
            const measure = async () => ({ wb: await evaluate('workbench.html', "({ dpr: window.devicePixelRatio, studio: parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--studio')), inner: window.innerWidth })"), st: await evaluate('studio.html', 'window.devicePixelRatio'), shown: [await evaluate('workbench.html', 'document.visibilityState'), await evaluate('studio.html', 'document.visibilityState')].join('/') });   // shown: 실패했을 때 창이 가려져 있었는지 알 수 있게 남긴다
            const readZoom = () => { try { return JSON.parse(fs.readFileSync(path.join(dataDir, 'state.json'), 'utf8')).zoomLevel; } catch (e) { return undefined; } };
            const near = (a, b, tolerance) => Math.abs(a - b) <= tolerance;
            await ensureWindowShown('화면 배율 점검');
            const z0 = await measure();
            await evaluate('workbench.html', "window.desktop.command('app.zoomIn')");
            const z1 = await waitFor(async () => { const m = await measure(); return near(m.wb.dpr / z0.wb.dpr, 1.2, 0.02) && near(m.st / z0.st, 1.2, 0.02) && near(m.wb.studio * 1.2, z0.wb.studio, 3) ? m : null; }, 15000, 500);
            const saved = await waitFor(() => readZoom() === 1, 10000, 500);
            check('화면 배율: 크게 하면 작업대 · 스튜디오가 함께 1.2배가 되고 스튜디오 자리는 그대로다 (설정에 남는다)', z1 && near(z1.wb.inner * 1.2, z0.wb.inner, 4) && saved && /zoom: 1 \(120%\)/.test(readLog()), [z0, z1 || await measure(), readZoom()]);
            // 배율을 키운 채로: 경계선을 끌어 스튜디오 폭을 바꾸면(작업대가 쪽 좌표로 알려 준다) 스튜디오가 정확히 그 폭이 된다
            if (z1) {
                const studioInner = () => evaluate('studio.html', 'window.innerWidth');
                const cssStudio = () => evaluate('workbench.html', "parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--studio'))");
                await evaluate('workbench.html', 'window.desktop.resizeStudio(400)');
                const dragged = await waitFor(async () => { const m = { css: await cssStudio(), inner: await studioInner() }; return near(m.css, 400, 1.5) && near(m.inner, 400, 2) ? m : null; }, 15000, 500);
                check('화면 배율: 키운 상태에서 스튜디오 폭을 조절해도 어긋나지 않는다', dragged, [dragged || { css: await cssStudio(), inner: await studioInner() }]);
                await evaluate('workbench.html', `window.desktop.resizeStudio(${Math.round(z1.wb.studio)})`);
                await waitFor(async () => near(await cssStudio(), z1.wb.studio, 1.5), 15000, 500);
            }
            await evaluate('workbench.html', "window.desktop.command('app.zoomReset')");
            const z2 = await waitFor(async () => { const m = await measure(); return near(m.wb.dpr, z0.wb.dpr, 0.01) && near(m.st, z0.st, 0.01) && near(m.wb.studio, z0.wb.studio, 1) ? m : null; }, 15000, 500);
            check('화면 배율: 원래대로 돌아온다', z2 && await waitFor(() => readZoom() === 0, 10000, 500), [z0, z2 || await measure(), readZoom()]);
        }
        // 진단 정보: 버전 · 환경 요약이 복사 단추가 달린 탭으로 열린다
        await evaluate('workbench.html', "window.desktop.command('app.diagnostics')");
        const diagTab = await waitFor(() => evaluate('workbench.html', "(() => { const t = [...window.__workbench.tabs.values()].find(x => x.path === 'view:help:진단 정보'); if (!t) return null; const pre = document.querySelector('#viewer .md pre'); return pre && document.querySelector('#tabs .tab.active .nm').textContent === t.title ? { text: pre.querySelector('code').textContent, copy: pre.querySelectorAll('.copyBtn').length, use: pre.querySelectorAll('.useBtn').length } : null; })()"), 60000, 500);
        check('진단 정보: 버전 · 환경 요약이 탭으로 열리고 복사 단추가 달린다 (경로는 들어 있지 않다)', diagTab && diagTab.text.includes(`HyperAgent Studio ${appVersion}`) && diagTab.text.includes('hyperagent-core') && /Electron \d/.test(diagTab.text) && diagTab.copy === 1 && diagTab.use === 0 && !diagTab.text.includes(':\\'), diagTab);
        // 업데이트 확인: 시험용 서버의 version.json (99.0.0) 을 읽어 새 버전으로 판정한다 (알림 창은 누르지 않는다)
        await evaluate('workbench.html', "window.desktop.command('app.checkUpdates')");
        check('업데이트 확인: 배포 사이트의 버전 정보를 읽어 새 버전을 알아챈다', await waitFor(() => /update check: newer 99\.0\.0/.test(readLog()), 30000, 500), readLog().split('\n').filter(l => l.includes('update check')));
        // 음성 대화: 창이 열리고, 글로 건 말에 (가짜) LLM 이 답하고, 받아쓰기는 스튜디오 입력창으로 간다
        {
            const micDenied = await evaluate('workbench.html', "navigator.mediaDevices.getUserMedia({ audio: true }).then(s => { s.getTracks().forEach(t => t.stop()); return 'allowed'; }, e => e.name)");
            check('음성: 마이크는 작업대 화면에 내주지 않는다', micDenied !== 'allowed' && /voice: microphone request from another view denied/.test(readLog()), micDenied);
            await evaluate('workbench.html', "window.desktop.command('app.voice')");
            const opened = await waitFor(async () => (await targets()).some(t => /voice\.html/.test(t.url)) && evaluate('voice.html', 'Boolean(window.__voice)').catch(() => false), 60000, 500);
            check('음성: 메뉴 명령으로 음성 대화 창이 열린다', opened && /voice: window opened/.test(readLog()), readLog().split('\n').filter(l => l.includes('voice')));
            if (opened) {
                const first = await evaluate('voice.html', "({ s: window.__voice.settings, state: window.__voice.state })");
                check('음성: 처음에는 PC 안 인식 · 키 없는 LLM · 읽어 주기 켬', first.s.stt === 'local' && first.s.localModel === 'base' && first.s.llm === 'zero-key' && first.s.speak === true && first.s.target === 'chat' && first.state === 'idle', first);
                // 설정 화면에서 가짜 LLM(직접 입력 + 키)으로 바꾸고 읽어 주기는 끈다 (점검 중에 소리가 나지 않게)
                const saved = await evaluate('voice.html', `(async () => { const w = window.__voice, $ = (id) => document.getElementById(id); w.showSettings(); $('sLlm').value = 'custom'; $('sLlm').oninput(); $('sLlmUrl').value = ${JSON.stringify(llmUrl)}; $('sLlmModel').value = 'voice-test'; $('sLlmKey').value = 'voice-key'; $('sSpeak').checked = false; await w.save(); $('btnSettingsClose').click(); return { s: w.settings, keyBox: $('sLlmKey').value, hint: $('sLlmKey').placeholder }; })()`);
                const stored = (() => { try { return JSON.parse(fs.readFileSync(path.join(dataDir, 'state.json'), 'utf8')); } catch (e) { return {}; } })();
                await waitFor(() => { try { return 'secret:voice.llm' in JSON.parse(fs.readFileSync(path.join(dataDir, 'state.json'), 'utf8')); } catch (e) { return false; } }, 10000, 500);
                const storedText = (() => { try { return fs.readFileSync(path.join(dataDir, 'state.json'), 'utf8'); } catch (e) { return ''; } })();
                check('음성 설정: 저장되고, 키는 설정 파일에 그대로 남지 않는다', saved.s.llm === 'custom' && saved.s.llmModel === 'voice-test' && saved.s.speak === false && saved.keyBox === '' && /저장돼 있음/.test(saved.hint) && storedText.includes('"voice"') && !storedText.includes('voice-key'), { saved, hasSecret: storedText.includes('secret:voice.llm'), stored: Object.keys(stored) });
                const talk = await evaluate('voice.html', "(async () => { const w = window.__voice; await w.handleText('내 말 들려?'); return { msgs: [...document.querySelectorAll('#log .msg')].map(m => m.className.replace('msg ', '') + ':' + m.firstChild.textContent), history: w.history.map(h => h.role), state: w.state }; })()");
                const vr = voiceRequests[voiceRequests.length - 1];
                check('음성 대화: 건 말에 LLM 이 답하고, 요청에 대화 지침과 키가 실린다', talk && talk.msgs[0] === 'user:내 말 들려?' && /^assistant:네, \*\*들립니다/.test(talk.msgs[1] || '') && talk.history.join() === 'user,assistant' && talk.state === 'idle' && vr && vr.auth === 'Bearer voice-key' && vr.body.model === 'voice-test' && /음성 대화 어시스턴트/.test(vr.body.messages[0].content) && vr.body.messages[1].content === '내 말 들려?', { talk, vr });
                // 받아쓰기 → 스튜디오 입력창
                await evaluate('voice.html', "(async () => { const r = document.querySelector('input[name=target][value=studio]'); r.checked = true; await r.onchange(); await window.__voice.handleText('음성으로 넣은 요청입니다'); return true; })()");
                const studioValue = await waitFor(async () => (await evaluate('studio.html', "document.getElementById('promptInput').value")) === '음성으로 넣은 요청입니다', 15000, 500);
                check('음성 받아쓰기: 말한 내용이 스튜디오 입력창에 들어간다 (실행은 하지 않는다)', studioValue && voiceRequests.length === 1, { studioValue, requests: voiceRequests.length });
                await evaluate('studio.html', "(() => { const el = document.getElementById('promptInput'); el.value = ''; el.dispatchEvent(new Event('input', { bubbles: true })); return true; })()");
                // PC 안 음성 인식: 모델을 받아 둔 곳이 있을 때만 (약 80MB 를 점검 때마다 받지 않으려고)
                const fixture = path.join(__dirname, 'test-fixtures', 'voice-en.wav');
                if (process.env.HYPERAGENT_VOICE_MODELS && fs.existsSync(fixture)) {
                    const pcm = fs.readFileSync(fixture).subarray(44).toString('base64');
                    const heardText = await evaluate('voice.html', `(async () => { const w = window.__voice; const r = document.querySelector('input[name=target][value=chat]'); r.checked = true; await r.onchange(); const $ = (id) => document.getElementById(id); w.showSettings(); $('sLanguage').value = 'en'; await w.save(); $('btnSettingsClose').click(); const raw = atob(${JSON.stringify(pcm)}); const n = raw.length >> 1; const f = new Float32Array(n); for (let i = 0; i < n; i++) { let v = raw.charCodeAt(i * 2) | (raw.charCodeAt(i * 2 + 1) << 8); if (v >= 32768) v -= 65536; f[i] = v / 32768; } return await w.handleAudio(f); })()`);
                    check('음성 인식(PC 안): 녹음된 영어 문장을 받아쓰고, 그 말로 대화가 이어진다', /notice board/i.test(String(heardText)) && voiceRequests.length === 2 && /notice board/i.test(voiceRequests[1].body.messages.slice(-1)[0].content) && /voice: recognized [\d.]+s in \d+ms \(local base\)/.test(readLog()), { heardText, requests: voiceRequests.length });
                } else console.log('    (PC 안 음성 인식 점검은 건너뜁니다 — HYPERAGENT_VOICE_MODELS 에 모델을 받아 둘 폴더를 주면 돌립니다)');
                // 설정의 LLM 연결 시험 · 한도에 걸렸을 때 안내 · 모델 받아 두기
                const tested = await evaluate('voice.html', "(async () => { const w = window.__voice, $ = (id) => document.getElementById(id); w.showSettings(); const r = await w.testLlm(); return { ok: r.ok, reply: r.reply, shown: $('llmTest').textContent }; })()");
                check('음성 설정: LLM 연결 시험이 짧은 질문을 보내 답을 보여 준다', tested && tested.ok && /들립니다/.test(tested.reply) && /✅ [\d.]+초 만에 답했습니다/.test(tested.shown), tested);
                const limited = await evaluate('voice.html', "(async () => { const w = window.__voice, $ = (id) => document.getElementById(id); $('sLlmModel').value = 'limited'; const r = await w.testLlm(); $('sLlmModel').value = 'voice-test'; await w.save(); $('btnSettingsClose').click(); return { error: r.error, retryAfter: r.retryAfter }; })()");
                check('음성: 요청 한도에 걸리면 몇 초 뒤에 다시 할 수 있는지 알려 준다', limited && /요청 한도에 걸렸습니다/.test(limited.error) && /30초 뒤에 다시/.test(limited.error) && limited.retryAfter === 30, limited);
                const prep = process.env.HYPERAGENT_VOICE_MODELS ? 'await w.prepareModel()' : 'null';
                const model = await evaluate('voice.html', `(async () => { const w = window.__voice, $ = (id) => document.getElementById(id); w.showSettings(); $('sLocalModel').value = 'base'; await w.refreshModelState(); const before = $('modelState').textContent; const r = ${prep}; const after = $('modelState').textContent; $('btnSettingsClose').click(); return { before, after, r }; })()`);
                check('음성 설정: 모델을 받아 두었는지 보여 주고, 받아 둔 모델은 미리 불러 둔다', process.env.HYPERAGENT_VOICE_MODELS ? (model && /받아 두었습니다/.test(model.before) && model.r && model.r.ok && /불러 두었습니다/.test(model.after) && /voice: model base ready in \d+ms/.test(readLog())) : (model && /아직 받지 않았습니다/.test(model.before)), model);
                {
                    // 읽어 주기를 Fish 음성 서버로: 받은 WAV 를 틀고, 서버가 꺼져 있으면 Windows 음성으로 읽는다
                    const fishBase = `http://127.0.0.1:${llm.address().port}`;
                    const fishOn = await evaluate('voice.html', `(async () => { const w = window.__voice, $ = (id) => document.getElementById(id); const r = document.querySelector('input[name=target][value=chat]'); r.checked = true; await r.onchange(); w.showSettings(); $('sSpeak').checked = true; $('sTts').value = 'fish'; $('sTts').oninput(); $('sFishUrl').value = ${JSON.stringify(fishBase)}; $('sFishReference').value = 'ref-1'; $('sFishKey').value = 'fish-key'; const c = await w.checkFish(); const shown = $('fishState').textContent; $('btnSettingsClose').click(); await w.handleText('목소리 바꿔서 읽어 줘'); return { c, shown, engine: w.lastEngine, s: w.settings, notes: [...document.querySelectorAll('#log .msg.note')].filter(m => /Fish/.test(m.textContent)).length }; })()`);
                    const fr = fishRequests[fishRequests.length - 1];
                    check('음성 읽기(Fish): 연결 확인이 되고, 답을 Fish 서버로 읽는다 (목소리 ID · 키를 싣는다)', fishOn && fishOn.c && fishOn.c.ok && /켜져 있습니다/.test(fishOn.shown) && fishOn.engine === 'fish' && fishOn.s.tts === 'fish' && fishOn.notes === 0 && fr && fr.body.reference_id === 'ref-1' && fr.auth === 'Bearer fish-key' && fr.body.format === 'wav' && /들립니다/.test(fr.body.text) && !/\*\*|`/.test(fr.body.text) && /voice: fish tts \d+ chars in \d+ms/.test(readLog()), { fishOn, fr });
                    const dead = await new Promise(resolve => { const s = http.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); }); });
                    const fishOff = await evaluate('voice.html', `(async () => { const w = window.__voice, $ = (id) => document.getElementById(id); w.showSettings(); $('sFishUrl').value = 'http://127.0.0.1:${dead}'; const c = await w.checkFish(); $('btnSettingsClose').click(); await w.handleText('서버가 꺼졌을 때'); const notes = [...document.querySelectorAll('#log .msg.note')].map(m => m.textContent); w.showSettings(); $('sTts').value = 'windows'; $('sTts').oninput(); $('sSpeak').checked = false; await w.save(); $('btnSettingsClose').click(); return { c, engine: w.lastEngine, notes, s: w.settings }; })()`);
                    const cloudOn = await evaluate('voice.html', `(async () => { const w = window.__voice, $ = (id) => document.getElementById(id); w.showSettings(); $('sSpeak').checked = true; $('sTts').value = 'fish-cloud'; $('sTts').oninput(); const links = [$('fishKeyLink').href, $('fishVoiceLink').href]; const shownBox = $('fishCloudBox').style.display !== 'none' && $('fishBox').style.display === 'none'; $('sFishModel').value = 's3-pro'; $('sFishCloudVoice').value = 'kor-voice-1'; $('sFishCloudKey').value = 'cloud-key'; const c = await w.checkFish(); const shown = $('fishState').textContent; $('btnSettingsClose').click(); await w.handleText('클라우드 목소리로 읽어 줘'); const after = { engine: w.lastEngine, s: w.settings }; w.showSettings(); $('sFishCloudKey').value = 'no-credit'; const nc = await w.checkFish(); $('sFishCloudKey').value = 'no-scope'; const ns = await w.checkFish(); $('sTts').value = 'windows'; $('sTts').oninput(); $('sSpeak').checked = false; await w.save(); $('btnSettingsClose').click(); return { links, shownBox, c, shown, nc, ns, ...after }; })()`);
                    const cr = fishRequests.filter(r => r.cloud);
                    check('음성 읽기(Fish Audio 클라우드): 키 · 목소리 링크를 보여 주고, 본인 키와 모델 머리말로 답을 읽으며, 크레딧이 없으면 충전 안내를 한다', cloudOn && cloudOn.shownBox && /fish\.audio\/app\/api-keys/.test(cloudOn.links[0]) && /fish\.audio\/app\/discovery/.test(cloudOn.links[1]) && cloudOn.c && cloudOn.c.ok && /키가 맞고/.test(cloudOn.shown) && cloudOn.engine === 'fish' && cloudOn.s.tts === 'fish-cloud' && cloudOn.s.fishModel === 's3-pro'
                        && cr.length >= 2 && cr.every(r => r.model === 's3-pro') && cr.some(r => r.auth === 'Bearer cloud-key' && r.body.reference_id === 'kor-voice-1' && r.body.language === 'ko' && /들립니다/.test(r.body.text)) && /크레딧/.test(cloudOn.nc.error || '') && /TTS\) 권한이 없습니다/.test(cloudOn.ns.error || '') && /voice: fish tts \(cloud s3-pro\)/.test(readLog()) && !fs.readFileSync(path.join(dataDir, 'state.json'), 'utf8').includes('cloud-key'), { cloudOn, cr: cr.map(r => ({ model: r.model, auth: r.auth, ref: r.body.reference_id })) });
                    check('음성 읽기(Fish): 서버가 꺼져 있으면 알려 주고 같은 답을 Windows 음성으로 읽는다', fishOff && fishOff.c && /연결하지 못했습니다/.test(fishOff.c.error) && fishOff.engine === 'windows' && fishOff.notes.some(n => /Windows 음성으로 읽습니다/.test(n)) && fishOff.s.tts === 'windows' && /voice: fish tts unavailable: 연결하지 못했습니다/.test(readLog()), fishOff);
                }
                {
                    // Gemini: 붙여넣기 → 저장 → 확인 → 테스트(받아쓰기 → 답 → 읽기) → 모두 Gemini 로 → 지우기
                    let savedClip = null;
                    const setClip = (t) => cp.execFileSync('powershell', ['-NoProfile', '-Command', `Set-Clipboard -Value '${t}'`], { stdio: 'ignore' });
                    if (process.platform === 'win32') { try { savedClip = cp.execFileSync('powershell', ['-NoProfile', '-Command', 'Get-Clipboard -Raw'], { encoding: 'utf8' }); } catch (e) { savedClip = ''; } setClip('AIzaTest-gem-key-0123456789'); }
                    const g1 = await evaluate('voice.html', `(async () => { const w = window.__voice, $ = (id) => document.getElementById(id); const r = document.querySelector('input[name=target][value=chat]'); r.checked = true; await r.onchange(); w.showSettings(); const link = $('geminiKeyLink').href; ${process.platform === 'win32' ? "const pasted = await w.geminiPaste();" : "$('sGeminiKey').value = 'AIzaTest-gem-key-0123456789'; const pasted = true;"} const typed = $('sGeminiKey').value; $('sGeminiVoice').value = 'Puck'; const saved = await w.geminiSave(); const afterSave = { box: $('sGeminiKey').value, hint: $('sGeminiKey').placeholder }; const c = await w.geminiCheck(); const checkShown = $('geminiState').textContent; const t = await w.geminiTest(); const testShown = $('geminiState').textContent; return { link, pasted, typed, saved, afterSave, c, checkShown, t: { ok: t.ok, heard: t.heard, reply: t.reply, steps: (t.steps || []).map(x => x.name + ':' + x.ok), audio: Boolean(t.audio) }, testShown }; })()`);
                    if (savedClip !== null) { try { setClip(String(savedClip).replace(/'/g, "''").replace(/\r?\n$/, '')); } catch (e) { /* 무시 */ } }
                    const stored = fs.readFileSync(path.join(dataDir, 'state.json'), 'utf8');
                    const gTts = geminiRequests.filter(r => /-tts$/.test(r.body.model)), gStt = geminiRequests.filter(r => Array.isArray(r.body.input) && r.body.input.some(x => x.type === 'audio')), gChat = geminiRequests.filter(r => r.body.system_instruction);
                    check('Gemini 설정: AI Studio 링크 · 붙여넣기 · 저장(키는 암호화) · 확인이 된다', g1 && /aistudio\.google\.com\/apikey/.test(g1.link) && g1.pasted && g1.typed === 'AIzaTest-gem-key-0123456789' && g1.saved && g1.afterSave.box === '' && /저장돼 있음/.test(g1.afterSave.hint) && g1.c && g1.c.ok && g1.c.models === 4 && /키가 맞습니다/.test(g1.checkShown) && !stored.includes('AIzaTest-gem-key-0123456789') && stored.includes('secret:voice.gemini'), g1);
                    check('Gemini 테스트: 소리 내기 → 받아쓰기 → 답 → 읽기를 차례로 하고 단계마다 결과를 보여 준다', g1 && g1.t.ok && g1.t.audio && g1.t.heard === '안녕하세요, 시험입니다. 오늘 날씨 어때요?' && /맑고/.test(g1.t.reply) && g1.t.steps.length === 5 && g1.t.steps.every(x => x.endsWith(':true')) && (g1.testShown.match(/✅/g) || []).length === 5
                        && gTts.length >= 2 && gTts.every(r => r.body.generation_config.speech_config[0].voice === 'Puck' && r.body.store === false) && gStt.length === 1 && gStt[0].body.model === 'gemini-4-neon' && gStt[0].body.input[1].mime_type === 'audio/wav' && gChat.length === 1 && gChat[0].body.input.slice(-1)[0].content[0].text === '안녕하세요, 시험입니다. 오늘 날씨 어때요?' && /voice: gemini test passed/.test(readLog()), { t: g1 && g1.t, shown: g1 && g1.testShown, tts: gTts.length, stt: gStt.length, chat: gChat.length });
                    const g2 = await evaluate('voice.html', `(async () => { const w = window.__voice, $ = (id) => document.getElementById(id); $('sSpeak').checked = true; await w.geminiAll(); const s = w.settings; $('btnSettingsClose').click(); await w.handleText('오늘 어때?'); const engine = w.lastEngine; const tone = new Float32Array(16000); for (let i = 0; i < tone.length; i++) tone[i] = Math.sin(i / 16000 * 2 * Math.PI * 300) * 0.3; const heard = await w.handleAudio(tone); return { s: { stt: s.stt, llm: s.llm, tts: s.tts }, engine, heard, msgs: [...document.querySelectorAll('#log .msg')].slice(-4).map(m => m.className.replace('msg ', '') + ':' + m.firstChild.textContent) }; })()`);
                    check('Gemini 로 모두 쓰기: 받아쓰기 · 답 · 읽어 주기가 모두 Gemini 로 바뀌고, 말과 글 모두 대화가 이어진다', g2 && g2.s.stt === 'gemini' && g2.s.llm === 'gemini' && g2.s.tts === 'gemini' && g2.engine === 'gemini' && g2.heard === '안녕하세요, 시험입니다. 오늘 날씨 어때요?' && g2.msgs.some(m => /^assistant:오늘은 \*\*맑고/.test(m)) && /voice: recognized [\d.]+s in \d+ms \(gemini gemini-4-neon\)/.test(readLog()) && /voice: gemini tts gemini-3\.8-flash-tts/.test(readLog()), g2);
                    const g3 = await evaluate('voice.html', `(async () => { const w = window.__voice, $ = (id) => document.getElementById(id); w.showSettings(); $('sGeminiKey').value = 'bad-key'; const bad = await w.geminiCheck(); await w.geminiClear(); const cleared = { box: $('sGeminiKey').value, hint: $('sGeminiKey').placeholder, shown: $('geminiState').textContent }; const none = await w.geminiCheck(); $('sStt').value = 'local'; $('sLlm').value = 'custom'; $('sLlm').oninput(); $('sLlmModel').value = 'voice-test'; $('sTts').value = 'windows'; $('sTts').oninput(); $('sSpeak').checked = false; await w.save(); $('btnSettingsClose').click(); return { bad, cleared, none, s: w.settings }; })()`);
                    check('Gemini 설정: 틀린 키는 알려 주고, 지우기는 저장된 키까지 지운다', g3 && /키가 맞지 않거나/.test(g3.bad.error || '') && g3.cleared.box === '' && /AI Studio/.test(g3.cleared.hint) && /지웠습니다/.test(g3.cleared.shown) && /키가 없습니다/.test(g3.none.error || '') && /voice: gemini key removed/.test(readLog()) && g3.s.llm === 'custom' && g3.s.tts === 'windows', g3);
                }
                await evaluate('voice.html', 'window.close()').catch(() => {});
                check('음성: 창을 닫으면 정리된다', await waitFor(() => /voice: window closed/.test(readLog()), 15000, 500));
            }
        }
        // Git 쪽만 바뀌는 일: 가지 바꾸기 · 원격보다 앞섬 · HEAD 분리 — 작업 폴더의 파일은 하나도 달라지지 않는다
        if (hasGit) {
            const g = (...args) => cp.spawnSync('git', ['-c', 'user.name=test', '-c', 'user.email=test@example.invalid', ...args], { cwd: workspaceRoot, encoding: 'utf8' });
            const branch = () => evaluate('workbench.html', "({ text: document.getElementById('stBranch').textContent, title: document.getElementById('stBranch').title })");
            const shows = (text) => waitFor(async () => (await branch()).text === text, 30000, 500);
            const original = g('symbolic-ref', '--short', 'HEAD').stdout.trim();
            g('checkout', '-q', '-b', 'feature-x');
            check('상태 줄: 터미널에서 가지를 바꾸면 따라 바뀐다 (파일이 달라지지 않아도)', await shows('Git: feature-x'), await branch());
            const remote = fs.mkdtempSync(path.join(os.tmpdir(), 'hyperagent-remote-'));
            g('init', '-q', '--bare', remote); g('remote', 'add', 'origin', remote); g('push', '-q', '-u', 'origin', 'feature-x');
            // index 는 건드리지 않고 빈 커밋 하나를 가지 끝에 붙인다
            const tip = g('commit-tree', 'HEAD^{tree}', '-p', 'HEAD', '-m', 'ahead').stdout.trim();
            g('update-ref', 'refs/heads/feature-x', tip);
            const aheadShown = await shows('Git: feature-x ↑1');
            const aheadInfo = await branch();
            check('상태 줄: 원격보다 앞선 커밋 수가 보인다', aheadShown && aheadInfo.title.includes('origin/feature-x') && aheadInfo.title.includes('1개 앞'), aheadInfo);
            g('checkout', '-q', '--detach');
            check('상태 줄: 특정 커밋을 보고 있으면 HEAD 분리됨으로 보인다', await shows('Git: HEAD 분리됨'), await branch());
            g('checkout', '-q', original); g('remote', 'remove', 'origin');
            await shows(`Git: ${original}`);
            fs.rmSync(remote, { recursive: true, force: true });
        }
        // 탭 다루기: 우클릭 메뉴, 닫은 탭 다시 열기, Ctrl+Tab, 자동 줄바꿈
        {
            const names = ['tabs-a.txt', 'tabs-b.txt', 'tabs-c.txt'];
            for (const n of names) fs.writeFileSync(path.join(workspaceRoot, n), n + '\n' + 'x '.repeat(400) + '\n');
            for (const n of names) { await evaluate('workbench.html', `window.__workbench.openFile(${JSON.stringify(path.join(workspaceRoot, n))}).then(() => true)`); await waitFor(() => evaluate('workbench.html', `[...window.__workbench.tabs.values()].some(t => t.title === ${JSON.stringify(n)})`), 20000, 300); }
            const titles = () => evaluate('workbench.html', "[...window.__workbench.tabs.values()].map(t => t.title)");
            const active = () => evaluate('workbench.html', "(document.querySelector('#tabs .tab.active .nm') || {}).textContent || ''");
            const menu = (title) => evaluate('workbench.html', `(() => { const el = [...document.querySelectorAll('#tabs .tab')].find(x => x.querySelector('.nm').textContent === ${JSON.stringify(title)}); if (!el) return null; el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 300, clientY: 60 })); const ctx = document.getElementById('ctx'); return ctx.style.display === 'block' ? [...ctx.querySelectorAll('div')].map(d => d.textContent) : null; })()`);
            const pick = (label) => evaluate('workbench.html', `(() => { const d = [...document.querySelectorAll('#ctx div')].find(x => x.textContent === ${JSON.stringify(label)}); if (!d) return false; d.click(); return true; })()`);
            const items = await menu('tabs-b.txt');
            check('탭 우클릭: 닫기 · 다른 탭 닫기 · 오른쪽 탭 닫기 · 모두 닫기 · 경로 복사 메뉴가 뜬다', items && ['닫기', '다른 탭 닫기', '오른쪽 탭 닫기', '모두 닫기', '파일 탐색기에서 보기', '경로 복사'].every(x => items.includes(x)), items);
            await pick('오른쪽 탭 닫기');
            const afterRight = await titles();
            check('탭 우클릭: 오른쪽 탭 닫기는 그 탭 오른쪽만 닫는다', !afterRight.includes('tabs-c.txt') && afterRight.includes('tabs-a.txt') && afterRight.includes('tabs-b.txt'), afterRight);
            await evaluate('workbench.html', "window.__workbench.reopenClosed().then(() => true)");
            const reopened = await waitFor(async () => (await active()) === 'tabs-c.txt', 20000, 300);
            check('닫은 탭 다시 열기: 방금 닫은 파일이 다시 열리고 활성화된다', reopened, { titles: await titles(), active: await active() });
            // Ctrl+Tab: 마지막 탭에서 누르면 첫 탭으로 돌고, Ctrl+Shift+Tab 은 되돌아온다
            const key = (shift) => evaluate('workbench.html', `document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', ctrlKey: true, shiftKey: ${shift}, bubbles: true, cancelable: true }))`);
            const all0 = await titles(); await key(false); const next = await active(); await key(true); const back = await active();
            check('Ctrl+Tab · Ctrl+Shift+Tab 으로 탭을 오간다', next === all0[0] && back === 'tabs-c.txt', { first: all0[0], next, back });
            // 저장하지 않은 탭은 한꺼번에 닫을 때 남는다
            await evaluate('workbench.html', "(() => { const t = [...window.__workbench.tabs.values()].find(x => x.title === 'tabs-a.txt'); t.model.pushEditOperations([], [{ range: { startLineNumber: 1, startColumn: 1, endLineNumber: 1, endColumn: 1 }, text: 'edited ' }], () => null); return true; })()");
            await menu('tabs-b.txt'); await pick('다른 탭 닫기');
            const afterOthers = await titles();
            check('탭 우클릭: 다른 탭 닫기는 저장하지 않은 탭을 남긴다', afterOthers.length === 2 && afterOthers.includes('tabs-a.txt') && afterOthers.includes('tabs-b.txt') && (await active()) === 'tabs-b.txt', afterOthers);
            await evaluate('workbench.html', "window.__workbench.saveAll().then(() => true)");
            await waitFor(() => fs.readFileSync(path.join(workspaceRoot, 'tabs-a.txt'), 'utf8').startsWith('edited '), 10000, 300);
            // 자동 줄바꿈
            const wrap = await evaluate('workbench.html', "(() => { const w = window.__workbench, opt = w.monaco.editor.EditorOption.wordWrap; const a = { label: document.getElementById('stWrap').textContent, opt: w.editor.getOption(opt) }; w.toggleWrap(); const b = { label: document.getElementById('stWrap').textContent, opt: w.editor.getOption(opt), saved: localStorage.getItem('hyperagent.wordWrap') }; w.toggleWrap(); return { a, b, c: w.editor.getOption(opt) }; })()");
            check('자동 줄바꿈: 켜고 끄면 편집기와 상태 줄에 반영되고 기억된다', wrap && wrap.a.opt === 'off' && wrap.a.label === '줄바꿈: 끔' && wrap.b.opt === 'on' && wrap.b.label === '줄바꿈: 켬' && wrap.b.saved === 'on' && wrap.c === 'off', wrap);
        }
        // 창 크기 · 위치 기억
        await ensureWindowShown('창 크기 점검');
        const winSize = await evaluate('workbench.html', '({ w: window.outerWidth, h: window.outerHeight, x: window.screenX, y: window.screenY })');
        // 점검 도중 창이 최소화돼 있으면(-32000) 지금 값으로는 알 수 없다: 그때는 뜰 때 남긴 로그로 확인한다
        const minimizedNow = winSize && winSize.x <= -30000;
        const openedAt = (/window: restored (\d+)x(\d+) at (-?\d+),(-?\d+)/.exec(readLog()) || []).slice(1).map(Number);
        const liveOk = winSize && Math.abs(winSize.w - 1240) <= 20 && Math.abs(winSize.h - 760) <= 60 && Math.abs(winSize.x - 60) <= 20 && Math.abs(winSize.y - 40) <= 20;
        const loggedOk = openedAt.length === 4 && Math.abs(openedAt[0] - 1240) <= 20 && Math.abs(openedAt[1] - 760) <= 60 && Math.abs(openedAt[2] - 60) <= 20 && Math.abs(openedAt[3] - 40) <= 20;
        // 판정은 앱이 뜰 때 남긴 로그로 한다: 점검이 도는 몇 분 사이에 창을 밖에서(사람이) 옮기거나 내릴 수 있기 때문이다
        check('창: 저장해 둔 크기 · 위치로 뜬다', loggedOk, [winSize, openedAt, readLog().split('\n').filter(l => l.includes('window:'))]);
        if (loggedOk && !liveOk) console.log(`    (뜬 뒤에 창이 밖에서 옮겨지거나 내려졌습니다 — 지금 ${JSON.stringify(winSize)}${minimizedNow ? ', 최소화됨' : ''})`);
        // 이미 실행 중일 때 또 실행: 같은 폴더면 창만 앞으로, 다른 폴더면 열지 묻는다 (묻는 창은 누르지 않는다)
        {
            const env2 = { ...env }; delete env2.HYPERAGENT_DESKTOP_DEBUG_PORT;
            const again = (folder) => new Promise((resolve) => { const c = packagedExe ? cp.spawn(packagedExe, [folder], { env: env2, stdio: 'ignore' }) : cp.spawn(electron, [__dirname, folder], { env: env2, stdio: 'ignore' }); extraChildren.push(c); const timer = setTimeout(() => { try { c.kill(); } catch (e) { /* 무시 */ } resolve(null); }, 90000); c.on('exit', (code) => { clearTimeout(timer); resolve(code); }); });
            const code1 = await again(workspaceRoot);
            check('두 번째 실행: 바로 끝나고, 같은 폴더면 열기를 묻지 않는다', code1 !== null && await waitFor(() => readLog().includes('second instance: same folder'), 15000, 500) && !readLog().includes('second instance: open request'), code1);
            const other = fs.mkdtempSync(path.join(process.env.TEMP || os.tmpdir(), 'hyperagent-desktop-other-'));
            const code2 = await again(other);
            check('두 번째 실행: 다른 폴더를 넘기면 실행 중인 앱이 그 폴더를 열지 묻는다', code2 !== null && await waitFor(() => readLog().includes(`second instance: open request ${other}`), 15000, 500), [code2, readLog().split('\n').filter(l => l.includes('second instance'))]);
            check('두 번째 실행: 묻기만 하고 앱은 그대로 있다', await evaluate('workbench.html', 'Boolean(window.__workbench.ready)'));
            // 두 번째 실행이 켜져 있는 앱의 로그를 넘겨 버리면 안 된다: 이번 실행의 첫 줄과 직전 실행의 기록이 그대로 있어야 한다
            check('두 번째 실행: 켜져 있는 앱의 로그를 건드리지 않는다', /workspace: /.test(readLog()) && readLog().includes('studio view resolved') && (() => { try { return fs.readFileSync(`${logFile}.1`, 'utf8').includes('previous-session-marker'); } catch (e) { return false; } })(), readLog().split('\n').slice(0, 3));
            fs.rmSync(other, { recursive: true, force: true });
        }
        const log = readLog();
        check('앱 로그에 오류 · 미구현 API 가 없다', !/uncaughtException|unhandledRejection|구현하지 않은 API|failed/.test(log), log.split('\n').filter(l => /uncaught|unhandled|구현하지 않은|failed/.test(l)).slice(0, 5));
    } finally {
        for (const c of [child, ...extraChildren]) {
            if (c.exitCode !== null) continue;
            try { if (process.platform === 'win32') cp.execFileSync('taskkill', ['/pid', String(c.pid), '/T', '/F'], { stdio: 'ignore' }); else c.kill(); } catch (e) { /* 이미 끝남 */ }
        }
        llm.close();
        await sleep(1500);
        // HYPERAGENT_TEST_KEEP=1 이면 앱 데이터(로그)를 지우지 않고 위치를 알려준다 (실패 원인을 볼 때)
        if (process.env.HYPERAGENT_TEST_KEEP) { console.log(`앱 데이터를 남겼습니다: ${dataDir}`); return; }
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
