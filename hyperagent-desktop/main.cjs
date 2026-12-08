/**
 * HyperAgent Studio (Electron) - 메인 프로세스
 *
 * 화면 구성: 한 창 안에 왼쪽은 HyperAgent 스튜디오(기존 사이드바 화면), 오른쪽은 작업대(파일 탐색기 + Monaco 편집기).
 * 엔진과 화면은 VS Code 확장(hyperagent-core)의 코드를 그대로 쓴다: vscode-shim 이 `vscode` 모듈을 대신하고,
 * 이 파일이 그 대역의 "화면 쪽 일"(대화상자, 파일 열기, 패널 창 등)을 맡는다.
 *
 * 실행: electron main.cjs [작업 폴더]
 *   HYPERAGENT_WORKSPACE            작업 폴더 (인자가 없을 때)
 *   HYPERAGENT_DESKTOP_DATA         앱 데이터 폴더 (설정 · 캐시)
 *   HYPERAGENT_DESKTOP_DEBUG_PORT   Chromium 원격 디버깅 포트 (자동 점검용)
 */

const { app, BrowserWindow, WebContentsView, ipcMain, dialog, shell, Menu, clipboard, safeStorage, nativeImage, screen, net, session } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const cp = require('child_process');
const NodeEvents = require('events');
const { createVscodeShim, installVscodeModule } = require('./vscode-shim.cjs');
const { listFiles, parseBranchLine, IGNORE_DIRS } = require('./workspace-files.cjs');
const { runBase, runChanges, runRevert } = require('./run-checkpoint.cjs');
const { makeIconPng } = require('./app-icon.cjs');

const APP_DIR = __dirname;
// 확장 위치: 배포 패키지에서는 앱 안의 extension 폴더, 저장소에서는 hyperagent-data 아래
const EXTENSION_DIR = process.env.HYPERAGENT_EXTENSION_DIR || (fs.existsSync(path.join(APP_DIR, 'extension', 'extension.js')) ? path.join(APP_DIR, 'extension') : path.join(APP_DIR, '..', 'hyperagent-data', 'extensions', 'hyperagent-core'));
const STUDIO_MIN = 320;
const STUDIO_DEFAULT = 460;
const MAX_EDITOR_FILE = 2 * 1024 * 1024;

// 앱 데이터는 저장소 옆(hyperagent-data/desktop-data)에 둔다. 없으면 홈 폴더.
const repoData = path.join(APP_DIR, '..', 'hyperagent-data');
const DATA_DIR = process.env.HYPERAGENT_DESKTOP_DATA || (fs.existsSync(repoData) ? path.join(repoData, 'desktop-data') : path.join(os.homedir(), '.hyperagent', 'desktop'));
fs.mkdirSync(DATA_DIR, { recursive: true });
app.setPath('userData', DATA_DIR);
app.setName('HyperAgent Studio');
if (process.platform === 'win32') app.setAppUserModelId('HyperAgent.Studio');
if (process.env.HYPERAGENT_DESKTOP_DEBUG_PORT) {
    app.commandLine.appendSwitch('remote-debugging-port', String(process.env.HYPERAGENT_DESKTOP_DEBUG_PORT));
    // 자동 점검 중에는 창이 다른 창에 완전히 가려져도 화면이 계속 갱신되게 한다. 가려진 창은 Chromium 이 숨은 것으로 보아
    // 크기 변화 알림(ResizeObserver)과 뷰 크기 반영을 다시 보일 때까지 미루므로, 자리 · 배율을 재는 점검이 옛 값을 읽는다.
    // 만들 때 한 번 거는 것으로는 모자라다: 이미 가려진 창에 붙는 뷰(스튜디오 · 패널)는 붙는 순간 숨은 상태가 되고,
    // 그러면 배율을 원래대로 돌려도 그 뷰만 예전 배율에 남는다. 숨은 뷰는 다시 걸어야 깨어나므로 주기적으로 다시 건다.
    const keepRendering = () => { for (const c of require('electron').webContents.getAllWebContents()) { try { if (!c.isDestroyed()) c.setBackgroundThrottling(false); } catch (err) { /* 닫히는 중 */ } } };
    app.on('web-contents-created', keepRendering);
    setInterval(keepRendering, 1000).unref();
}

const logFile = path.join(DATA_DIR, 'desktop.log');
// 시작할 때 이전 실행의 로그를 desktop.log.1 로 남긴다 (문제가 생긴 뒤 다시 켜도 직전 기록을 볼 수 있게).
// 이미 켜져 있는 앱에 폴더만 넘기고 끝나는 "두 번째 실행"은 로그를 넘기면 안 되므로, 단일 실행 잠금을 얻은 뒤에 부른다.
function rotateLog() {
    try { if (fs.existsSync(logFile) && fs.statSync(logFile).size > 0) { fs.rmSync(`${logFile}.1`, { force: true }); fs.renameSync(logFile, `${logFile}.1`); } } catch (e) { /* 무시 */ }
    try { fs.writeFileSync(logFile, ''); } catch (e) { /* 무시 */ }
}
const log = (msg) => { const line = `${new Date().toISOString()} ${msg}\n`; try { fs.appendFileSync(logFile, line); } catch (e) { /* 무시 */ } if (process.env.HYPERAGENT_DESKTOP_VERBOSE) process.stdout.write(line); };

// ── 설정 저장 (JSON 파일) ──
const stateFile = path.join(DATA_DIR, 'state.json');
let stateData = {};
try { stateData = JSON.parse(fs.readFileSync(stateFile, 'utf8')) || {}; } catch (e) { stateData = {}; }
let stateTimer = null;
const state = {
    // 'secret:' 로 시작하는 값(API 키 등)은 운영체제의 보호 저장소로 암호화해서 남긴다
    get: (key, fallback) => {
        if (!Object.prototype.hasOwnProperty.call(stateData, key) || stateData[key] === undefined) return fallback;
        const value = stateData[key];
        if (value && typeof value === 'object' && typeof value.__enc === 'string') {
            try { return JSON.parse(safeStorage.decryptString(Buffer.from(value.__enc, 'base64'))); } catch (e) { log(`secret decrypt failed: ${key}`); return fallback; }
        }
        return value;
    },
    set: (key, value) => {
        if (value === undefined) delete stateData[key];
        else if (String(key).startsWith('secret:') && app.isReady() && safeStorage.isEncryptionAvailable()) stateData[key] = { __enc: safeStorage.encryptString(JSON.stringify(value)).toString('base64') };
        else stateData[key] = value;
        if (!stateTimer) stateTimer = setTimeout(() => { stateTimer = null; try { fs.writeFileSync(stateFile, JSON.stringify(stateData, null, 1)); } catch (e) { log(`state save failed: ${e.message}`); } }, 200);
    },
    keys: () => Object.keys(stateData),
    flush: () => { if (stateTimer) { clearTimeout(stateTimer); stateTimer = null; } try { fs.writeFileSync(stateFile, JSON.stringify(stateData, null, 1)); } catch (e) { /* 무시 */ } }
};

function pickWorkspace() {
    const arg = folderFromArgs(process.argv, process.cwd());
    for (const candidate of [arg, process.env.HYPERAGENT_WORKSPACE, state.get('lastWorkspace', '')]) {
        if (candidate && fs.existsSync(candidate) && fs.statSync(candidate).isDirectory()) return path.resolve(candidate);
    }
    return '';
}

let win = null;
let studioView = null;
let studioWidth = Number(state.get('studioWidth', STUDIO_DEFAULT)) || STUDIO_DEFAULT;
// 화면 배율: Chromium 의 확대 단계(한 단계 = 1.2배). 0 이 100%.
const ZOOM_MIN = -3, ZOOM_MAX = 5;
const clampZoom = (level) => Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, Math.round(Number(level) || 0)));
let zoomLevel = clampZoom(state.get('zoomLevel', 0));
const zoomFactor = () => Math.pow(1.2, zoomLevel);
let workspaceRoot = '';
let shim = null;
let editorState = null;                 // 작업대가 알려준 현재 편집기 상태
const hostEvents = new NodeEvents();
const webviews = new Map();             // webContents.id → { onMessage(fn 목록), queue, ready }
const uiRequests = new Map();           // 입력창 · 선택창 요청 id → resolve
let uiSeq = 0;
let panelSeq = 0;
const watchers = new Map();             // 파일 경로 → fs.FSWatcher
const panels = new Map();               // 패널 id → { view, close }
const diagnostics = new Map();          // 파일 경로 → 내장 편집기가 알려준 진단 목록
let openFiles = [];                     // 편집기에 열려 있는 파일 경로
const running = new Set();              // 출력 창에서 실행 중인 명령 (자식 프로세스)
const inlineRequests = new Map();       // 인라인 완성 요청 id → 취소 함수
let dirtyCount = 0;                     // 저장하지 않은 편집기 탭 수 (창을 닫을 때 묻는다)
let closeAfterSave = false;
let forceClose = false;

const git = (args, cwd) => new Promise((resolve) => {
    cp.execFile('git', args, { cwd, maxBuffer: 8 * 1024 * 1024, windowsHide: true }, (err, stdout, stderr) => resolve({ ok: !err, out: String(stdout || ''), err: String(stderr || (err && err.message) || '') }));
});
const BAD_NAME = /[\\/:*?"<>|]/;
const validName = (name) => { const n = String(name || '').trim(); return n && n !== '.' && n !== '..' && !BAD_NAME.test(n) ? n : ''; };

/** 명령을 작업 폴더에서 실행하고 출력을 작업대의 출력 창에 보여준다 (내장 터미널 대신). */
function runCommand(name, command) {
    toShell('workbench:output', { name, text: `> ${command}\n` });
    try {
        const child = cp.spawn(command, { cwd: workspaceRoot, shell: true, windowsHide: true });
        running.add(child);
        toShell('workbench:output', { name, running: running.size });
        const done = (text) => { if (running.delete(child)) toShell('workbench:output', { name, text, running: running.size }); };
        child.stdout.on('data', d => toShell('workbench:output', { name, text: d.toString() }));
        child.stderr.on('data', d => toShell('workbench:output', { name, text: d.toString() }));
        child.on('close', code => done(`\n[종료 코드 ${code}]\n`));
        child.on('error', err => done(`\n[실행 실패: ${err.message}]\n`));
    } catch (err) { toShell('workbench:output', { name, text: `[실행 실패: ${err.message}]\n` }); }
}
// 셸 세션: 한 번 띄운 셸에 명령을 이어서 보낸다. 그래서 cd · 환경 변수가 다음 명령까지 유지된다 (대화형 터미널은 아니다).
let shellProc = null;
function shellSend(command) {
    const name = '셸';
    if (!shellProc) {
        try {
            shellProc = process.platform === 'win32'
                ? cp.spawn('cmd.exe', ['/Q', '/D', '/K', 'chcp 65001>nul'], { cwd: workspaceRoot, windowsHide: true })
                : cp.spawn(process.env.SHELL || '/bin/sh', [], { cwd: workspaceRoot });
        } catch (err) { toShell('workbench:output', { name, text: `[셸을 시작하지 못했습니다: ${err.message}]\n` }); shellProc = null; return; }
        const proc = shellProc;
        proc.stdout.on('data', d => toShell('workbench:output', { name, text: d.toString() }));
        proc.stderr.on('data', d => toShell('workbench:output', { name, text: d.toString() }));
        const ended = (text) => { if (shellProc === proc) { shellProc = null; toShell('workbench:output', { name, text, shell: false }); } };
        proc.on('close', code => ended(`\n[셸 종료 (코드 ${code})]\n`));
        proc.on('error', err => ended(`\n[셸 오류: ${err.message}]\n`));
        toShell('workbench:output', { name, shell: true });
    }
    if (process.platform !== 'win32') toShell('workbench:output', { name, text: `$ ${command}\n` });
    try { shellProc.stdin.write(command + (process.platform === 'win32' ? '\r\n' : '\n')); } catch (err) { toShell('workbench:output', { name, text: `[입력 실패: ${err.message}]\n` }); }
}
function stopShell() {
    const proc = shellProc;
    if (!proc) return;
    try { if (process.platform === 'win32') cp.execFile('taskkill', ['/pid', String(proc.pid), '/T', '/F'], () => {}); else proc.kill(); } catch (e) { /* 이미 끝남 */ }
}
function stopCommands() {
    stopShell();
    for (const child of running) {
        try { if (process.platform === 'win32') cp.execFile('taskkill', ['/pid', String(child.pid), '/T', '/F'], () => {}); else child.kill(); } catch (e) { /* 이미 끝남 */ }
    }
}

const toShell = (channel, payload) => { if (win && !win.isDestroyed()) win.webContents.send(channel, payload); };

/** 웹뷰(스튜디오 · 패널)를 등록한다. 페이지가 뜨기 전에 보낸 메시지는 모아 두었다가 보낸다. */
function registerWebview(contents) {
    const entry = { contents, listeners: [], queue: [], ready: false };
    webviews.set(contents.id, entry);
    contents.on('did-finish-load', () => { entry.ready = true; for (const m of entry.queue.splice(0)) contents.send('webview:message', m); });
    contents.on('did-start-navigation', (e, url, isInPlace, isMainFrame) => { if (isMainFrame && !isInPlace) entry.ready = false; });
    contents.on('destroyed', () => webviews.delete(contents.id));
    contents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
    contents.on('will-navigate', (e, url) => { if (/^https?:/.test(url)) { e.preventDefault(); shell.openExternal(url); } });
    return {
        post: (m) => { if (contents.isDestroyed()) return; if (entry.ready) contents.send('webview:message', m); else entry.queue.push(m); },
        onMessage: (fn) => entry.listeners.push(fn)
    };
}

/** 웹뷰 HTML 은 파일로 써서 띄운다 (큰 문서도 되고, file:// 기준이라 상대 경로가 없다). */
function loadHtml(contents, name, html) {
    const dir = path.join(DATA_DIR, 'webviews');
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, `${name}.html`);
    fs.writeFileSync(file, html, 'utf8');
    const entry = webviews.get(contents.id);
    if (entry) entry.ready = false;
    return contents.loadFile(file);
}

const insideWorkspace = (p) => {
    const abs = path.resolve(workspaceRoot, String(p || ''));
    const rel = path.relative(workspaceRoot, abs);
    return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel)) ? abs : null;
};

function watchFile(file) {
    if (watchers.has(file)) return;
    try {
        let timer = null;
        const watcher = fs.watch(file, () => { clearTimeout(timer); timer = setTimeout(() => toShell('workbench:file-changed', { path: file }), 150); });
        watcher.on('error', () => { watchers.delete(file); });
        watchers.set(file, watcher);
    } catch (e) { /* 볼 수 없는 파일 */ }
}

// ── vscode 대역이 화면에 시키는 일 ──
function createHost() {
    return {
        workspaceRoot,
        dataDir: DATA_DIR,
        state,
        events: hostEvents,
        log,
        async dialog({ type, message, items, modal }) {
            const buttons = items.length ? [...items, '취소'] : ['확인'];
            const res = await dialog.showMessageBox(win, { type: type === 'error' ? 'error' : type === 'warning' ? 'warning' : 'info', message: String(message).slice(0, 2000), buttons, cancelId: buttons.length - 1, defaultId: 0, noLink: true, title: 'HyperAgent Studio' });
            return items.length && res.response < items.length ? items[res.response] : undefined;
        },
        toast(type, message) { log(`[${type}] ${message}`); toShell('workbench:toast', { type, message: String(message).slice(0, 600) }); },
        input(options) { return new Promise(resolve => { const id = ++uiSeq; uiRequests.set(id, resolve); toShell('workbench:ui-request', { id, kind: 'input', prompt: options.prompt || options.title || '', value: options.value || '', placeHolder: options.placeHolder || '', password: Boolean(options.password) }); }); },
        pick(items, options) { return new Promise(resolve => { const id = ++uiSeq; uiRequests.set(id, resolve); toShell('workbench:ui-request', { id, kind: 'pick', prompt: options.placeHolder || options.title || '', items }); }); },
        async openFile(fsPath, options = {}) { toShell('workbench:open-file', { path: path.resolve(fsPath), line: options.line, character: options.character, focus: options.focus !== false }); },
        async openVirtual(doc) { toShell('workbench:open-virtual', doc); },
        getActiveEditor() { return editorState; },
        async applyEditorText(fsPath, text) { toShell('workbench:set-text', { path: path.resolve(fsPath), text }); if (editorState && editorState.fsPath === path.resolve(fsPath)) editorState.text = text; },
        createPanel({ title }) {
            // 패널은 별도 창이 아니라 작업대의 편집기 영역에 탭으로 뜬다 (작업대가 알려주는 자리에 뷰를 겹쳐 놓는다).
            const view = new WebContentsView({ webPreferences: { preload: path.join(APP_DIR, 'preload-webview.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true } });
            view.setBackgroundColor('#f4f7fa');
            view.setVisible(false);
            win.contentView.addChildView(view);
            const channel = registerWebview(view.webContents);
            const id = ++panelSeq;
            const disposeListeners = [];
            let closed = false;
            const close = (fromWorkbench) => {
                if (closed) return;
                closed = true;
                panels.delete(id);
                try { if (win && !win.isDestroyed()) win.contentView.removeChildView(view); } catch (e) { /* 무시 */ }
                try { view.webContents.close(); } catch (e) { /* 무시 */ }
                if (!fromWorkbench) toShell('workbench:panel', { id, action: 'close' });
                disposeListeners.forEach(fn => { try { fn(); } catch (e) { /* 무시 */ } });
            };
            panels.set(id, { view, close });
            toShell('workbench:panel', { id, action: 'open', title: title || 'HyperAgent' });
            return {
                setHtml: (html) => { if (!closed) loadHtml(view.webContents, `panel-${id}`, html).catch(err => { if (!closed) log(`panel load failed: ${err.message}`); }); },   // 닫히면서 취소된 로드는 오류가 아니다
                post: channel.post,
                onMessage: channel.onMessage,
                reveal: () => { if (!closed) toShell('workbench:panel', { id, action: 'reveal' }); },
                dispose: () => close(false),
                onDispose: (fn) => disposeListeners.push(fn),
                setTitle: (t) => { if (!closed) toShell('workbench:panel', { id, action: 'title', title: t }); }
            };
        },
        openExternal: (url) => shell.openExternal(url),
        setStatusItem(id, item) { toShell('workbench:status', { id, ...item }); },
        runInTerminal: runCommand,
        getDiagnostics: () => diagnostics,
        getOpenFiles: () => openFiles,
        clipboardWrite: (t) => clipboard.writeText(t),
        clipboardRead: () => clipboard.readText()
    };
}

let layoutSize = null;   // 마지막으로 본 (최소화되지 않은) 창 안쪽 크기
function layout() {
    if (!win || win.isDestroyed() || !studioView) return;
    // 최소화된 동안에는 창 크기가 0 에 가깝게 나온다: 그 값으로 스튜디오 폭을 줄이면 되살렸을 때 좁아진 채 남으므로
    // 최소화되기 전의 창 크기를 기억해 두었다가 그 크기를 기준으로 자리를 잡는다 (최소화된 채로 폭 · 배율을 바꿔도 맞게).
    if (!win.isMinimized()) layoutSize = win.getContentSize();
    if (layoutSize) {
        const [w, h] = layoutSize;
        studioWidth = Math.max(STUDIO_MIN, Math.min(studioWidth, Math.max(STUDIO_MIN, w - 360)));
        studioView.setBounds({ x: 0, y: 0, width: studioWidth, height: h });
    }
    toShell('workbench:layout', { studioWidth: studioWidth / zoomFactor() });
}

/** 지금 배율을 모든 화면(작업대 · 스튜디오 · 패널)에 건다. 개발자 도구는 건드리지 않는다. */
function applyZoom() {
    for (const c of require('electron').webContents.getAllWebContents()) {
        try { if (!c.isDestroyed() && !c.getURL().startsWith('devtools://')) c.setZoomLevel(zoomLevel); } catch (e) { /* 닫히는 중 */ }
    }
}
/** 화면 배율을 바꾼다 (보기 → 화면 크게 / 작게 / 원래대로). 다음에 켜도 유지된다. */
function setZoom(level) {
    const next = clampZoom(level);
    const percent = (l) => Math.round(Math.pow(1.2, l) * 100);
    if (next === zoomLevel) { toShell('workbench:toast', { type: 'info', message: `화면 배율 ${percent(zoomLevel)}%${level > zoomLevel ? ' (가장 큼)' : level < zoomLevel ? ' (가장 작음)' : ''}` }); return; }
    zoomLevel = next;
    state.set('zoomLevel', zoomLevel);
    applyZoom();
    layout();
    log(`zoom: ${zoomLevel} (${percent(zoomLevel)}%)`);
    toShell('workbench:toast', { type: 'info', message: `화면 배율 ${percent(zoomLevel)}%` });
}

// ── 앱 정보 · 도움말 ──
const APP_PKG = (() => { try { return JSON.parse(fs.readFileSync(path.join(APP_DIR, 'package.json'), 'utf8')); } catch (e) { return {}; } })();
const APP_META = {
    name: APP_PKG.productName || 'HyperAgent Studio',
    version: APP_PKG.version || '0.0.0',
    copyright: (APP_PKG.hyperagent && APP_PKG.hyperagent.copyright) || '',
    license: APP_PKG.license || '',
    homepage: APP_PKG.homepage || '',
    issues: (APP_PKG.bugs && APP_PKG.bugs.url) || '',
    releases: (APP_PKG.hyperagent && APP_PKG.hyperagent.releasesUrl) || '',
    updateUrl: process.env.HYPERAGENT_UPDATE_URL || (APP_PKG.hyperagent && APP_PKG.hyperagent.updateUrl) || ''
};
const readFirst = (...candidates) => { for (const p of candidates) { try { return fs.readFileSync(p, 'utf8'); } catch (e) { /* 다음 후보 */ } } return ''; };
const extensionVersion = () => { try { return JSON.parse(fs.readFileSync(path.join(EXTENSION_DIR, 'package.json'), 'utf8')).version; } catch (e) { return '?'; } };

/** 사용 설명서를 편집기 영역의 탭으로 연다. */
function showManual() {
    const text = readFirst(path.join(APP_DIR, 'help', 'manual.ko.md'));
    if (!text) { toShell('workbench:toast', { type: 'warning', message: '사용 설명서 파일을 찾지 못했습니다.' }); return; }
    toShell('workbench:help', { title: '사용 설명서', text });
}

/** 시작하기 화면: 준비 상태(JDK · Maven · Git)와 요청 예시를 탭으로 연다. */
let welcomeBusy = false;
async function showWelcome(firstRun) {
    if (welcomeBusy) return;
    welcomeBusy = true;
    try {
        const envCheck = require('./env-check.cjs');
        // 환경 점검(JDK · Maven · Git 버전 확인)은 느린 PC 에서 오래 걸린다: 화면을 먼저 띄우고, 끝나면 표를 채운다
        toShell('workbench:help', { title: '시작하기', prompts: true, text: envCheck.buildWelcome({ product: APP_META.name, version: APP_META.version, env: null, firstRun: Boolean(firstRun) }) });
        log('welcome: shown, checking environment');
        const env = await envCheck.inspect(workspaceRoot);
        log(`environment: java ${env.java.major || '-'}, maven ${env.maven || env.mavenSource || '-'}, git ${env.git || '-'}`);
        toShell('workbench:help', { title: '시작하기', prompts: true, update: true, text: envCheck.buildWelcome({ product: APP_META.name, version: APP_META.version, env, firstRun: Boolean(firstRun) }) });
    } catch (err) { log(`welcome failed: ${err && err.message}`); } finally { welcomeBusy = false; }
}
/** 새로운 기능: 변경 내역을 탭으로 연다. previous 는 올리기 전 버전 (올린 뒤 처음 켰을 때만). */
function showWhatsNew(previous) {
    const text = readFirst(path.join(APP_DIR, 'help', 'changelog.ko.md'));
    if (!text) { toShell('workbench:toast', { type: 'warning', message: '변경 내역 파일을 찾지 못했습니다.' }); return; }
    toShell('workbench:help', { title: '새로운 기능', text: require('./changelog.cjs').whatsNewMarkdown(text, APP_META.version, previous || '') });
}
/** 진단 정보: 문제를 알릴 때 함께 보낼 버전 · 환경 요약을 탭으로 연다 (복사 단추가 달린다). */
async function showDiagnostics() {
    try {
        const envCheck = require('./env-check.cjs');
        const os = require('os');
        const env = await envCheck.inspect(workspaceRoot);
        toShell('workbench:help', { title: '진단 정보', text: envCheck.buildDiagnostics({ product: APP_META.name, version: APP_META.version, extension: extensionVersion(), versions: process.versions, system: `${os.type()} ${os.release()} ${os.arch()}`, locale: app.getLocale(), packaged: app.isPackaged, env }) });
    } catch (err) { log(`diagnostics failed: ${err && err.message}`); }
}
/**
 * 작업대가 준비됐을 때: 이 컴퓨터에서 처음 켠 것이면 시작하기 화면을, 더 높은 버전으로 올린 뒤 처음 켠 것이면
 * 새로운 기능 화면을 한 번 보여준다. 그리고 하루에 한 번 새 버전이 있는지 알아본다.
 */
function onWorkbenchReady() {
    const previous = String(state.get('lastVersion', '') || '');
    const view = require('./changelog.cjs').startupView({ welcomed: state.get('welcomed', false), lastVersion: previous }, APP_META.version);
    if (previous !== APP_META.version) state.set('lastVersion', APP_META.version);
    if (view === 'welcome') { state.set('welcomed', true); showWelcome(true); }
    else if (view === 'whatsnew') { log(`what's new: ${previous || '(이전 버전)'} → ${APP_META.version}`); showWhatsNew(previous || '이전 버전'); }
    autoCheckUpdates().catch(err => log(`update check (auto) failed: ${err && err.message}`));
}

/** 사용권 전문과 포함된 오픈 소스 고지를 읽기 전용 문서로 연다. */
function showLicenses() {
    const license = readFirst(path.join(APP_DIR, 'legal', 'LICENSE.txt'), path.join(APP_DIR, '..', 'LICENSE.txt'));
    const notices = readFirst(path.join(APP_DIR, 'legal', 'ThirdPartyNotices.txt'));
    const line = '='.repeat(78);
    toShell('workbench:open-virtual', {
        title: '오픈 소스 라이선스',
        language: 'plaintext',
        content: [`${APP_META.name} ${APP_META.version}`, APP_META.copyright, '', line, 'LICENSE (Apache License 2.0)', line, '', license || '(사용권 파일을 찾지 못했습니다)', '', line, 'THIRD-PARTY NOTICES', line, '', notices || '(고지 파일을 찾지 못했습니다)', ''].join('\n')
    });
}

const escapeHtml = (value) => String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
let aboutWin = null;
/** 정보 창: 로고, 버전, 저작권, 구성 요소 버전. */
function showAbout() {
    if (aboutWin && !aboutWin.isDestroyed()) { aboutWin.focus(); return; }
    const rows = [
        ['버전', APP_META.version],
        ['에이전트 엔진', `hyperagent-core ${extensionVersion()}`],
        ['Electron', process.versions.electron],
        ['Chromium', process.versions.chrome],
        ['Node.js', process.versions.node],
        ['운영체제', `${os.type()} ${os.release()} (${process.arch})`]
    ];
    const info = `${APP_META.name} ${APP_META.version}\n` + rows.slice(1).map(r => `${r[0]}: ${r[1]}`).join('\n');
    const link = (url, text) => (url ? `<a href="${escapeHtml(url)}" target="_blank" rel="noreferrer">${escapeHtml(text)}</a>` : '');
    const html = `<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8"><title>${escapeHtml(APP_META.name)} 정보</title>
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
<style>
  html, body { margin: 0; height: 100%; background: #0f172b; color: #d7e0ee; font: 13px/1.5 "Segoe UI", "Malgun Gothic", sans-serif; user-select: none; }
  .wrap { padding: 26px 30px 20px; display: flex; flex-direction: column; align-items: center; text-align: center; height: 100%; box-sizing: border-box; }
  img { width: 88px; height: 88px; }
  h1 { margin: 12px 0 2px; font-size: 21px; font-weight: 600; color: #fff; }
  .tag { color: #8496b3; margin-bottom: 14px; }
  table { border-collapse: collapse; margin: 4px 0 14px; text-align: left; user-select: text; }
  td { padding: 2px 10px; } td:first-child { color: #8496b3; text-align: right; }
  .legal { color: #8496b3; font-size: 12px; margin-top: auto; }
  .links { margin: 8px 0 12px; display: flex; gap: 14px; flex-wrap: wrap; justify-content: center; }
  a { color: #7fb0ff; text-decoration: none; } a:hover { text-decoration: underline; }
  button { background: #22335a; color: #fff; border: 1px solid #34487a; border-radius: 5px; padding: 5px 14px; font: inherit; cursor: pointer; }
  button:hover { background: #2b4070; }
</style></head><body><div class="wrap">
  <img alt="" src="data:image/png;base64,${makeIconPng(176).toString('base64')}">
  <h1>${escapeHtml(APP_META.name)}</h1>
  <div class="tag">AI 코딩 에이전트 + 코드 편집기</div>
  <table id="info">${rows.map(r => `<tr><td>${escapeHtml(r[0])}</td><td>${escapeHtml(r[1])}</td></tr>`).join('')}</table>
  <button id="copy">버전 정보 복사</button>
  <div class="links">${link(APP_META.homepage, '홈페이지')}${link(APP_META.releases, '릴리스 · 업데이트')}${link(APP_META.issues, '문제 신고')}</div>
  <div class="legal">${escapeHtml(APP_META.copyright)}<br>${escapeHtml(APP_META.license)} 사용권으로 배포되며 보증 없이 제공됩니다.<br>포함된 오픈 소스의 사용권은 도움말 → 오픈 소스 라이선스 에서 볼 수 있습니다.</div>
</div><script>
  const text = ${JSON.stringify(info)};
  const button = document.getElementById('copy');
  button.onclick = async () => { try { await navigator.clipboard.writeText(text); button.textContent = '복사했습니다'; } catch (e) { button.textContent = '복사하지 못했습니다'; } setTimeout(() => { button.textContent = '버전 정보 복사'; }, 1500); };
  addEventListener('keydown', (e) => { if (e.key === 'Escape') window.close(); });
</script></body></html>`;
    const file = path.join(DATA_DIR, 'webviews', 'about.html');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, html, 'utf8');
    aboutWin = new BrowserWindow({
        width: Math.round(460 * zoomFactor()), height: Math.round(560 * zoomFactor()), resizable: false, minimizable: false, maximizable: false, parent: win || undefined, modal: false,
        title: `${APP_META.name} 정보`, backgroundColor: '#0f172b', autoHideMenuBar: true,
        icon: (() => { try { return nativeImage.createFromBuffer(makeIconPng(256)); } catch (e) { return undefined; } })(),
        webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true }
    });
    aboutWin.setMenuBarVisibility(false);
    aboutWin.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
    aboutWin.webContents.on('will-navigate', (e) => e.preventDefault());
    aboutWin.on('closed', () => { aboutWin = null; });
    aboutWin.loadFile(file);
}
function buildMenu(pkg) {
    const toAccelerator = (key) => String(key || '').split('+').map(p => ({ ctrl: 'Ctrl', alt: 'Alt', shift: 'Shift', cmd: 'Cmd', meta: 'Super' }[p.toLowerCase()] || p.toUpperCase())).join('+');
    const keys = new Map(((pkg.contributes && pkg.contributes.keybindings) || []).map(k => [k.command, toAccelerator(k.key)]));
    const commandItems = ((pkg.contributes && pkg.contributes.commands) || []).map(c => ({
        label: c.title.replace(/^HyperAgent\s*/, ''),
        accelerator: keys.get(c.command),
        click: () => shim.api.commands.executeCommand(c.command).then(() => {}, err => log(`command ${c.command} failed: ${err && err.message}`))
    }));
    Menu.setApplicationMenu(Menu.buildFromTemplate([
        {
            label: '파일', submenu: [
                { label: '폴더 열기…', accelerator: 'Ctrl+K Ctrl+O', click: openFolder },
                { label: '최근 폴더', submenu: (() => { const items = recentWorkspaces().filter(p => p.toLowerCase() !== workspaceRoot.toLowerCase() && fs.existsSync(p)).slice(0, 10).map(p => ({ label: p.replace(/&/g, '&&'), click: () => switchWorkspace(p) })); return items.length ? items : [{ label: '(없음)', enabled: false }]; })() },
                { label: '파일 빠르게 열기…', accelerator: 'Ctrl+P', click: () => toShell('workbench:command', { id: 'quickOpen' }) },
                { label: '파일에서 찾기…', accelerator: 'Ctrl+Shift+F', click: () => toShell('workbench:command', { id: 'search' }) },
                { label: '저장', accelerator: 'Ctrl+S', click: () => toShell('workbench:command', { id: 'save' }) },
                { label: '모두 저장', accelerator: 'Ctrl+K S', click: () => toShell('workbench:command', { id: 'saveAll' }) },
                { label: '닫은 탭 다시 열기', accelerator: 'Ctrl+Shift+T', click: () => toShell('workbench:command', { id: 'reopenTab' }) },
                { type: 'separator' },
                { label: '끝내기', role: 'quit' }
            ]
        },
        { label: '편집', submenu: [{ role: 'undo', label: '실행 취소' }, { role: 'redo', label: '다시 실행' }, { type: 'separator' }, { role: 'cut', label: '잘라내기' }, { role: 'copy', label: '복사' }, { role: 'paste', label: '붙여넣기' }, { role: 'selectAll', label: '모두 선택' }] },
        { label: 'HyperAgent', submenu: [{ label: '음성 대화 (어시스턴트)', accelerator: 'Ctrl+Alt+V', click: showVoice }, { type: 'separator' }, ...commandItems] },
        {
            label: '보기', submenu: [
                { label: '스튜디오 넓히기', accelerator: 'Ctrl+Alt+Right', click: () => { studioWidth += 60; state.set('studioWidth', studioWidth); layout(); } },
                { label: '스튜디오 좁히기', accelerator: 'Ctrl+Alt+Left', click: () => { studioWidth -= 60; state.set('studioWidth', studioWidth); layout(); } },
                { type: 'separator' },
                { label: '화면 크게', accelerator: 'Ctrl+=', click: () => setZoom(zoomLevel + 1) },
                { label: '화면 작게', accelerator: 'Ctrl+-', click: () => setZoom(zoomLevel - 1) },
                { label: '화면 크기 원래대로', accelerator: 'Ctrl+0', click: () => setZoom(0) },
                { type: 'separator' },
                { label: '변경 비교 (열린 파일)', accelerator: 'Ctrl+Alt+C', click: () => toShell('workbench:command', { id: 'diff' }) },
                { label: '출력 창 · 명령 실행', accelerator: 'Ctrl+`', click: () => toShell('workbench:command', { id: 'output' }) },
                { label: '자동 줄바꿈 켜기/끄기', accelerator: 'Alt+Z', click: () => toShell('workbench:command', { id: 'toggleWrap' }) },
                { label: 'AI 인라인 완성 켜기/끄기', click: () => toShell('workbench:command', { id: 'toggleInline' }) },
                { label: '에이전트 따라가기 켜기/끄기', click: () => toShell('workbench:command', { id: 'toggleFollow' }) },
                { type: 'separator' },
                { label: '다시 불러오기', accelerator: 'Ctrl+Shift+R', click: () => { app.relaunch(); app.exit(0); } },
                { label: '개발자 도구 (작업대)', click: () => win.webContents.openDevTools({ mode: 'detach' }) },
                { label: '개발자 도구 (스튜디오)', click: () => studioView.webContents.openDevTools({ mode: 'detach' }) },
                { label: '로그 파일 열기', click: () => shell.openPath(logFile) }
            ]
        },
        {
            label: '도움말', submenu: [
                { label: '시작하기 · 환경 점검', click: () => { showWelcome(false); } },
                { label: '사용 설명서', accelerator: 'F1', click: showManual },
                { label: '새로운 기능 (변경 내역)', click: () => showWhatsNew('') },
                { label: '오픈 소스 라이선스', click: showLicenses },
                { type: 'separator' },
                { label: '업데이트 확인', enabled: Boolean(APP_META.updateUrl || APP_META.releases), click: () => { checkForUpdates().catch(err => log(`update check failed: ${err && err.message}`)); } },
                { label: '시작할 때 새 버전 확인', type: 'checkbox', checked: state.get('autoUpdateCheck', true) !== false, enabled: Boolean(APP_META.updateUrl || APP_META.releases), click: (item) => { state.set('autoUpdateCheck', Boolean(item.checked)); log(`auto update check: ${item.checked ? 'on' : 'off'}`); } },
                { label: '홈페이지 · 내려받기', enabled: Boolean(APP_META.homepage), click: () => shell.openExternal(APP_META.homepage) },
                { label: '문제 신고', enabled: Boolean(APP_META.issues), click: () => shell.openExternal(APP_META.issues) },
                { label: '진단 정보 (문제 신고용)', click: () => { showDiagnostics(); } },
                { type: 'separator' },
                { label: '로그 파일 열기', click: () => shell.openPath(logFile) },
                { label: '앱 데이터 폴더 열기', click: () => shell.openPath(DATA_DIR) },
                { type: 'separator' },
                { label: `${APP_META.name} 정보`, click: showAbout }
            ]
        }
    ]));
}

async function openFolder() {
    const res = await dialog.showOpenDialog(win || undefined, { title: '작업 폴더 열기', properties: ['openDirectory'] });
    if (res.canceled || !res.filePaths[0]) return false;
    if (workspaceRoot) switchWorkspace(res.filePaths[0]);
    return res.filePaths[0];
}

/** 다른 작업 폴더로 바꾼다 (앱을 그 폴더로 다시 띄운다). 저장하지 않은 편집이 있으면 먼저 묻는다. */
let switchAfterSave = '';
function relaunchInto(folder) {
    state.set('lastWorkspace', folder);
    state.flush();
    app.relaunch({ args: app.isPackaged ? [folder] : [APP_DIR, folder] });
    app.exit(0);
}
function switchWorkspace(folder) {
    if (dirtyCount > 0 && win && !win.isDestroyed()) {
        const choice = dialog.showMessageBoxSync(win, { type: 'warning', title: 'HyperAgent Studio', message: `저장하지 않은 파일이 ${dirtyCount}개 있습니다.`, detail: `폴더를 바꾸면 앱이 다시 시작됩니다.\n${folder}`, buttons: ['모두 저장 후 전환', '저장하지 않고 전환', '취소'], defaultId: 0, cancelId: 2, noLink: true });
        if (choice === 2) return;
        if (choice === 0) { switchAfterSave = folder; toShell('workbench:command', { id: 'saveAll' }); return; }
    }
    relaunchInto(folder);
}

/** 실행 인자에서 작업 폴더를 찾는다 (이미 실행 중일 때 두 번째 실행이 넘긴 인자에도 쓴다). */
function folderFromArgs(argv, cwd) {
    const plain = (argv || []).slice(1).filter(a => typeof a === 'string' && a && !a.startsWith('-'));
    for (const a of app.isPackaged ? plain : plain.slice(1)) {
        try { const abs = path.resolve(cwd || process.cwd(), a); if (fs.statSync(abs).isDirectory()) return abs; } catch (e) { /* 폴더가 아님 */ }
    }
    return '';
}

/** 이미 실행 중인데 또 실행했을 때: 창을 앞으로 가져오고, 다른 폴더를 넘겼으면 그 폴더로 바꿀지 묻는다. */
let openRequestBusy = false;
async function onSecondInstance(argv, cwd) {
    if (!win || win.isDestroyed()) return;
    if (win.isMinimized()) win.restore();
    win.show(); win.focus();
    const folder = folderFromArgs(argv, cwd);
    if (!folder || !workspaceRoot || folder.toLowerCase() === workspaceRoot.toLowerCase()) { log(`second instance: ${folder ? 'same folder' : 'no folder'}`); return; }
    log(`second instance: open request ${folder}`);
    if (openRequestBusy) return;
    openRequestBusy = true;
    try {
        const res = await dialog.showMessageBox(win, { type: 'question', title: 'HyperAgent Studio', message: '이 폴더를 작업 폴더로 열까요?', detail: `${folder}\n\n지금 열려 있는 폴더(${workspaceRoot})는 닫히고 앱이 다시 시작됩니다.`, buttons: ['열기', '취소'], defaultId: 0, cancelId: 1, noLink: true });
        if (res.response === 0) switchWorkspace(folder);
    } finally { openRequestBusy = false; }
}

// ── 창 크기 · 위치 기억 ──
function savedWindowBounds() {
    const b = state.get('window', null);
    if (!b || !(b.width >= 900 && b.height >= 600) || !Number.isFinite(b.x) || !Number.isFinite(b.y)) return null;
    // 저장한 자리가 지금 연결된 화면 안에 (제목 줄을 잡을 수 있을 만큼) 보일 때만 쓴다
    const visible = screen.getAllDisplays().some(d => { const w = d.workArea; return b.x + 120 < w.x + w.width && b.x + b.width - 120 > w.x && b.y >= w.y - 10 && b.y + 40 < w.y + w.height; });
    return visible ? { x: Math.round(b.x), y: Math.round(b.y), width: Math.round(b.width), height: Math.round(b.height), maximized: Boolean(b.maximized) } : null;
}
function trackWindowBounds(w) {
    const save = () => {
        if (w.isDestroyed() || w.isMinimized() || w.isFullScreen()) return;
        const prev = state.get('window', null) || {};
        state.set('window', w.isMaximized() ? { ...prev, maximized: true } : { ...w.getBounds(), maximized: false });
    };
    w.on('resize', save); w.on('move', save); w.on('maximize', save); w.on('unmaximize', save);
}

// ── 업데이트 확인 (사용자가 메뉴에서 고를 때만 네트워크에 접속한다) ──
let updateCheckBusy = false;
/** 버전 정보를 읽어 판정한다 (창은 띄우지 않는다). label 은 로그에 남길 이름. */
async function fetchUpdateStatus(label, timeoutMs = 15000) {
    const updates = require('./update-check.cjs');
    const api = updates.releasesApiUrl(APP_META.releases);
    const headersOf = (accept) => ({ Accept: accept, 'User-Agent': 'HyperAgent-Studio' });
    let result = { status: 'unknown', reason: 'no-url' };
    // 1) 배포 사이트의 version.json
    try {
        if (updates.isAllowedUpdateUrl(APP_META.updateUrl)) {
            const res = await net.fetch(APP_META.updateUrl, { headers: headersOf('application/json'), cache: 'no-store', signal: AbortSignal.timeout(timeoutMs) });
            result = updates.evaluateSite(APP_META.version, res.status, res.status === 200 ? await res.json() : null, APP_META.updateUrl);
        }
    } catch (err) { result = { status: 'unknown', reason: String(err && err.message) }; }
    // 2) 거기서 알 수 없으면 GitHub 릴리스 목록
    if (result.status === 'unknown') try {
        if (api) {
            const res = await net.fetch(api, { headers: headersOf('application/vnd.github+json'), signal: AbortSignal.timeout(timeoutMs) });
            result = updates.evaluate(APP_META.version, res.status, res.status === 200 ? await res.json() : null);
        }
    } catch (err) { if (result.status === 'unknown') result = { status: 'unknown', reason: String(err && err.message) }; }
    log(`${label}: ${result.status}${result.latest ? ' ' + result.latest.version : ''}${result.reason ? ' (' + result.reason + ')' : ''}`);
    return result;
}

/**
 * 켤 때 하는 확인: 하루에 한 번, 새 버전이 있을 때만 조용히 알린다 (창을 띄우지 않는다).
 * 도움말 → "시작할 때 새 버전 확인" 으로 끌 수 있다. 확인하지 못했으면 다음에 켤 때 다시 해 본다.
 */
async function autoCheckUpdates() {
    if (!(APP_META.updateUrl || APP_META.releases) || updateCheckBusy) return;
    if (!require('./update-check.cjs').shouldAutoCheck(Date.now(), state.get('lastUpdateCheck', 0), state.get('autoUpdateCheck', true))) return;
    // 켠 직후에는 첫 네트워크 요청이 느릴 수 있다 (프록시 자동 찾기 등): 잠깐 기다렸다가, 넉넉한 제한 시간으로 읽는다
    await new Promise(r => setTimeout(r, 4000));
    if (updateCheckBusy) return;
    const result = await fetchUpdateStatus('update check (auto)', 45000);
    if (result.status === 'unknown') return;
    state.set('lastUpdateCheck', Date.now());
    if (result.status === 'newer') toShell('workbench:toast', { type: 'info', message: `새 버전 ${result.latest.version} 이 있습니다 (지금 ${APP_META.version}). 여기를 누르면 내려받기 안내를 엽니다.`, duration: 60000, command: 'app.checkUpdates' });
}

async function checkForUpdates() {
    if (updateCheckBusy) return;
    updateCheckBusy = true;
    let result;
    try { result = await fetchUpdateStatus('update check'); } catch (err) { updateCheckBusy = false; throw err; }
    try {
        const parent = win && !win.isDestroyed() ? win : undefined;
        if (result.status === 'newer') {
            const r = await dialog.showMessageBox(parent, { type: 'info', title: '업데이트 확인', message: `새 버전 ${result.latest.version} 이 있습니다.`, detail: `지금 버전: ${APP_META.version}\n\n내려받기 쪽에서 설치 파일을 받아 실행하면 같은 위치에 덮어씁니다. 설정과 작업 폴더는 그대로 남습니다.`, buttons: ['내려받기 쪽 열기', '나중에'], defaultId: 0, cancelId: 1, noLink: true });
            if (r.response === 0) shell.openExternal(result.latest.url || APP_META.homepage || APP_META.releases);
        } else if (result.status === 'current') {
            await dialog.showMessageBox(parent, { type: 'info', title: '업데이트 확인', message: '최신 버전을 쓰고 있습니다.', detail: `지금 버전: ${APP_META.version}`, buttons: ['확인'], noLink: true });
        } else {
            const why = result.reason === 'not-found' ? '버전 정보를 찾을 수 없습니다.' : result.reason === 'no-release' ? '등록된 릴리스가 없습니다.' : '네트워크에 연결할 수 없거나 응답이 올바르지 않습니다.';
            const r = await dialog.showMessageBox(parent, { type: 'warning', title: '업데이트 확인', message: '새 버전이 있는지 확인하지 못했습니다.', detail: `${why}\n지금 버전: ${APP_META.version}`, buttons: APP_META.homepage ? ['내려받기 쪽 열기', '닫기'] : ['닫기'], defaultId: 0, cancelId: APP_META.homepage ? 1 : 0, noLink: true });
            if (APP_META.homepage && r.response === 0) shell.openExternal(APP_META.homepage);
        }
    } finally { updateCheckBusy = false; }
}
const recentWorkspaces = () => (Array.isArray(state.get('recentWorkspaces')) ? state.get('recentWorkspaces') : []).filter(p => typeof p === 'string');

/** 작업 폴더 전체를 감시해 탐색기 · 변경 목록을 바로 갱신하고, 에이전트가 건드린 파일을 따라갈 수 있게 한다. */
const ownWrites = new Map();            // 앱이 직접 저장한 파일 → 시각 (바깥 변경으로 치지 않는다)
function watchWorkspace() {
    let pending = new Set();
    let timer = null;
    const flush = () => {
        timer = null;
        const all = [...pending]; pending = new Set();
        const now = Date.now();
        const files = [];
        for (const abs of all.slice(0, 40)) {
            if (now - (ownWrites.get(abs) || 0) < 2000) continue;
            try { if (fs.statSync(abs).isFile()) files.push(abs); } catch (e) { /* 지워짐 */ }
        }
        for (const [p, at] of ownWrites) if (now - at > 5000) ownWrites.delete(p);
        toShell('workbench:fs-changed', { files, count: all.length });
    };
    try {
        const watcher = fs.watch(workspaceRoot, { recursive: true }, (event, filename) => {
            if (!filename) return;
            const rel = String(filename);
            if (rel.split(/[\\/]/).some(part => IGNORE_DIRS.has(part))) return;
            pending.add(path.join(workspaceRoot, rel));
            if (!timer) timer = setTimeout(flush, 350);
        });
        watcher.on('error', (err) => log(`workspace watch error: ${err.message}`));
        app.on('before-quit', () => { try { watcher.close(); } catch (e) { /* 무시 */ } });
    } catch (err) { log(`workspace watch unavailable: ${err.message}`); }
    // Git 쪽만 바뀌는 일(커밋 · 가지 바꾸기 · 가져오기 · 올리기)은 위 감시에 잡히지 않는다 (.git 은 건너뛰므로).
    // 저장소의 HEAD · index · refs 만 따로 보고, 바뀌면 변경된 파일 목록과 가지 표시를 새로 고치게 한다.
    git(['rev-parse', '--absolute-git-dir'], workspaceRoot).then((res) => {
        const gitDir = res.ok ? res.out.trim() : '';
        if (!gitDir) return;
        const NAMES = new Set(['HEAD', 'index', 'FETCH_HEAD', 'ORIG_HEAD', 'packed-refs', 'logs/HEAD']);
        let gitTimer = null;
        try {
            const gitWatcher = fs.watch(gitDir, { recursive: true }, (event, filename) => {
                const rel = String(filename || '').replace(/\\/g, '/');
                if (!NAMES.has(rel) && !rel.startsWith('refs/')) return;
                clearTimeout(gitTimer);
                gitTimer = setTimeout(() => toShell('workbench:fs-changed', { files: [], count: 0, git: true }), 600);
            });
            gitWatcher.on('error', (err) => log(`git watch error: ${err.message}`));
            app.on('before-quit', () => { try { gitWatcher.close(); } catch (e) { /* 무시 */ } });
        } catch (err) { log(`git watch unavailable: ${err.message}`); }
    });
}

function registerIpc() {
    // 웹뷰(스튜디오 · 패널) → 확장
    ipcMain.on('webview:post', (event, message) => {
        const entry = webviews.get(event.sender.id);
        if (!entry) return;
        for (const fn of entry.listeners) { try { const r = fn(message); if (r && typeof r.catch === 'function') r.catch(err => log(`webview handler failed: ${err && err.message}`)); } catch (err) { log(`webview handler failed: ${err.message}`); } }
    });

    // 작업대: 파일
    ipcMain.handle('workbench:info', () => ({ workspaceRoot, name: path.basename(workspaceRoot), studioWidth: studioWidth / zoomFactor(), monacoBase: path.join(APP_DIR, 'node_modules', 'monaco-editor', 'min').replace(/\\/g, '/') }));
    ipcMain.handle('workbench:list', (e, rel) => {
        const dir = insideWorkspace(rel || '.');
        if (!dir) return { error: '작업 폴더 밖입니다.' };
        try {
            const entries = fs.readdirSync(dir, { withFileTypes: true })
                .filter(d => d.name !== '.git')
                .map(d => ({ name: d.name, dir: d.isDirectory(), path: path.join(dir, d.name) }))
                .sort((a, b) => (a.dir === b.dir ? a.name.localeCompare(b.name, 'ko') : a.dir ? -1 : 1));
            return { entries: entries.slice(0, 2000), truncated: entries.length > 2000 };
        } catch (err) { return { error: err.message }; }
    });
    ipcMain.handle('workbench:read', (e, file) => {
        const abs = insideWorkspace(file);
        if (!abs) return { error: '작업 폴더 밖의 파일은 열 수 없습니다.' };
        try {
            const st = fs.statSync(abs);
            if (!st.isFile()) return { error: '파일이 아닙니다.' };
            if (st.size > MAX_EDITOR_FILE) return { error: `파일이 너무 큽니다 (${Math.round(st.size / 1024)}KB). 편집기는 2MB 까지 엽니다.` };
            const buf = fs.readFileSync(abs);
            if (buf.subarray(0, 8000).includes(0)) return { error: '이진 파일이라 편집기에서 열 수 없습니다.' };
            watchFile(abs);
            return { path: abs, text: buf.toString('utf8'), mtimeMs: st.mtimeMs };
        } catch (err) { return { error: err.message }; }
    });
    ipcMain.handle('workbench:write', (e, file, text) => {
        const abs = insideWorkspace(file);
        if (!abs) return { error: '작업 폴더 밖의 파일은 저장할 수 없습니다.' };
        try {
            ownWrites.set(abs, Date.now());
            fs.writeFileSync(abs, String(text), 'utf8');
            hostEvents.emit('saved', abs);
            return { ok: true, mtimeMs: fs.statSync(abs).mtimeMs };
        } catch (err) { return { error: err.message }; }
    });
    ipcMain.on('workbench:unwatch', (e, file) => { const w = watchers.get(file); if (w) { w.close(); watchers.delete(file); } });

    // 작업대: 편집기 상태 (확장의 activeTextEditor 가 된다)
    ipcMain.on('workbench:editor-state', (e, next) => {
        const prevPath = editorState && editorState.fsPath;
        editorState = next && next.fsPath ? next : null;
        if ((editorState && editorState.fsPath) !== prevPath) hostEvents.emit('activeEditor'); else hostEvents.emit('selection');
    });
    ipcMain.on('workbench:ui-response', (e, { id, value }) => { const resolve = uiRequests.get(id); if (resolve) { uiRequests.delete(id); resolve(value === null ? undefined : value); } });
    const APP_COMMANDS = { 'app.workbenchReady': onWorkbenchReady, 'app.welcome': () => { showWelcome(false); }, 'app.manual': showManual, 'app.licenses': showLicenses, 'app.about': showAbout, 'app.diagnostics': () => { showDiagnostics(); }, 'app.whatsNew': () => showWhatsNew(''), 'app.zoomIn': () => setZoom(zoomLevel + 1), 'app.zoomOut': () => setZoom(zoomLevel - 1), 'app.zoomReset': () => setZoom(0), 'app.voice': showVoice, 'app.checkUpdates': () => { checkForUpdates().catch(err => log(`update check failed: ${err && err.message}`)); } };
    ipcMain.on('workbench:command', (e, id) => { if (APP_COMMANDS[id]) { APP_COMMANDS[id](); return; } if (shim && id) shim.api.commands.executeCommand(id).then(() => {}, err => log(`command ${id} failed: ${err && err.message}`)); });
    ipcMain.on('workbench:resize-studio', (e, width) => { studioWidth = Math.round(Number(width) * zoomFactor()) || studioWidth; state.set('studioWidth', studioWidth); layout(); });
    ipcMain.on('workbench:open-folder', () => { openFolder(); });

    // 진단: 내장 편집기(Monaco)가 열린 파일의 문제를 알려준다 → 확장의 languages.getDiagnostics
    ipcMain.on('workbench:diagnostics', (e, { path: file, items }) => {
        const abs = insideWorkspace(file);
        if (!abs) return;
        if (Array.isArray(items) && items.length) diagnostics.set(abs, items.slice(0, 500)); else diagnostics.delete(abs);
        hostEvents.emit('diagnostics', [abs]);
    });
    ipcMain.on('workbench:open-files', (e, files) => {
        openFiles = (Array.isArray(files) ? files : []).map(f => insideWorkspace(f)).filter(Boolean);
        const closed = [...diagnostics.keys()].filter(p => !openFiles.includes(p));
        closed.forEach(p => diagnostics.delete(p));
        if (closed.length) hostEvents.emit('diagnostics', closed);
    });

    // AI 인라인 완성: 확장의 인라인 완성 제공자를 부른다
    ipcMain.handle('workbench:inline', async (e, request) => {
        if (!shim || !request || !insideWorkspace(request.fsPath)) return [];
        const listeners = [];
        const token = { isCancellationRequested: false, onCancellationRequested: (fn) => { listeners.push(fn); return { dispose() {} }; } };
        inlineRequests.set(request.id, () => { token.isCancellationRequested = true; listeners.forEach(fn => { try { fn(); } catch (err) { /* 무시 */ } }); });
        try { return await shim.provideInlineCompletions(request, token); } catch (err) { log(`inline failed: ${err.message}`); return []; } finally { inlineRequests.delete(request.id); }
    });
    ipcMain.on('workbench:inline-cancel', (e, id) => { const cancel = inlineRequests.get(id); if (cancel) cancel(); });

    // 빠른 열기 · 파일에서 찾기
    let fileCache = null;
    ipcMain.handle('workbench:files', () => {
        if (!fileCache || Date.now() - fileCache.at > 5000) fileCache = { at: Date.now(), ...listFiles(workspaceRoot) };
        return { files: fileCache.files, truncated: fileCache.truncated };
    });
    // 파일에서 찾기는 작업 스레드에서 돈다: 오래 걸리는 정규식이 프로그램을 멈추지 않고, 한도를 넘기면 끊는다
    const searchRunner = require('./search-runner.cjs').createSearchRunner();
    ipcMain.handle('workbench:search', async (e, query, options) => {
        const res = await searchRunner.search(workspaceRoot, query, options || {});
        if (res.timedOut) log('search: stopped after the time limit');
        return res;
    });

    // 변경 비교의 기준: Git HEAD 의 내용 (저장소가 아니거나 새 파일이면 null)
    ipcMain.handle('workbench:git-base', (e, file) => new Promise((resolve) => {
        const abs = insideWorkspace(file);
        if (!abs) { resolve(null); return; }
        const dir = path.dirname(abs);
        cp.execFile('git', ['show', `HEAD:./${path.basename(abs)}`], { cwd: dir, maxBuffer: 4 * 1024 * 1024, windowsHide: true }, (err, stdout) => resolve(err ? null : String(stdout)));
    }));

    // 출력 창의 명령 실행
    ipcMain.on('workbench:run', (e, command) => { const c = String(command || '').trim(); if (c) runCommand('명령', c); });
    ipcMain.on('workbench:run-stop', stopCommands);
    ipcMain.on('workbench:shell', (e, command) => { const c = String(command || '').trim(); if (c) shellSend(c); });
    ipcMain.handle('workbench:stat', (e, file) => { const abs = insideWorkspace(file); if (!abs) return { error: '작업 폴더 밖입니다.' }; try { const st = fs.statSync(abs); return { path: abs, size: st.size, mtimeMs: st.mtimeMs, file: st.isFile() }; } catch (err) { return { error: err.message }; } });
    // 패널 탭: 작업대가 자리를 알려주면 그 자리에 보이고, null 이면 숨긴다
    ipcMain.on('workbench:panel-bounds', (e, { id, rect }) => {
        const p = panels.get(id);
        if (!p) return;
        if (!rect || rect.width < 10 || rect.height < 10) { p.view.setVisible(false); return; }
        const f = zoomFactor();   // 작업대가 알려 준 자리는 쪽 좌표라 배율을 곱해 창 좌표로 바꾼다
        p.view.setBounds({ x: Math.round(rect.x * f), y: Math.round(rect.y * f), width: Math.round(rect.width * f), height: Math.round(rect.height * f) });
        p.view.setVisible(true);
    });
    ipcMain.on('workbench:panel-close', (e, id) => { const p = panels.get(id); if (p) p.close(true); });
    // 변경된 파일 (Git 기준). 작업 폴더가 저장소의 하위 폴더여도 된다.
    const gitChanges = async () => {
        const top = await git(['rev-parse', '--show-toplevel'], workspaceRoot);
        if (!top.ok) return { git: false, changes: [] };
        const status = await git(['--no-optional-locks', 'status', '--porcelain=v1', '-b', '-z', '--untracked-files=all', '--', '.'], workspaceRoot);      // index 를 고쳐 쓰지 않는다 (Git 감시가 되풀이되지 않게)
        if (!status.ok) return { git: true, changes: [], error: status.err.slice(0, 200) };
        const root = top.out.trim();
        const parts = status.out.split('\0');
        const branch = parts.length && parts[0].startsWith('## ') ? parseBranchLine(parts.shift()) : null;      // 첫 칸은 가지 정보
        const changes = [];
        for (let i = 0; i < parts.length; i++) {
            const entry = parts[i];
            if (entry.length < 4) continue;
            const code = entry.slice(0, 2);
            if (code[0] === 'R' || code[0] === 'C') i++;          // 이름 바꾸기 · 복사는 다음 칸이 원래 경로
            const abs = insideWorkspace(path.resolve(root, entry.slice(3)));
            if (!abs) continue;
            const kind = code === '??' ? 'U' : code.includes('D') ? 'D' : code.includes('A') ? 'A' : 'M';
            changes.push({ path: abs, rel: path.relative(workspaceRoot, abs).replace(/\\/g, '/'), status: kind });
            if (changes.length >= 300) return { git: true, branch, changes, truncated: true };
        }
        return { git: true, branch, changes };
    };
    // 변경된 파일 = Git 상태 + 가장 최근 에이전트 실행이 바꾼 파일(체크포인트 기준, Git 이 없어도 나온다)
    ipcMain.handle('workbench:changes', async () => {
        const res = await gitChanges();
        const byPath = new Map(res.changes.map(c => [c.path.toLowerCase(), { ...c, git: true }]));
        let run = { checkpoint: null, changes: [] };
        try { run = runChanges(workspaceRoot); } catch (err) { log(`run changes failed: ${err.message}`); }
        for (const c of run.changes) {
            const key = c.path.toLowerCase();
            const cur = byPath.get(key);
            byPath.set(key, cur ? { ...cur, run: true, runStatus: c.status } : { ...c, git: false, run: true, runStatus: c.status });
        }
        return { ...res, changes: [...byPath.values()], checkpoint: run.checkpoint };
    });
    ipcMain.handle('workbench:run-base', (e, file) => { const abs = insideWorkspace(file); try { return abs ? runBase(workspaceRoot, abs) : null; } catch (err) { return null; } });
    ipcMain.handle('workbench:run-revert', async (e, file) => {
        const abs = insideWorkspace(file);
        if (!abs || abs === workspaceRoot) return { error: '작업 폴더 밖입니다.' };
        try {
            const res = runRevert(workspaceRoot, abs);
            if (res.isNew) { if (fs.existsSync(abs)) await shell.trashItem(abs); return { ok: true, removed: true }; }
            return res;
        } catch (err) { return { error: err.message }; }
    });
    // 파일 하나를 Git HEAD 로 되돌린다. 새 파일(추적 안 됨 · 추가됨)은 휴지통으로 보낸다.
    ipcMain.handle('workbench:git-revert', async (e, file, status) => {
        const abs = insideWorkspace(file);
        if (!abs || abs === workspaceRoot) return { error: '작업 폴더 밖입니다.' };
        try {
            if (status === 'U' || status === 'A') {
                if (status === 'A') await git(['rm', '--cached', '-q', '--', abs], path.dirname(abs));
                if (fs.existsSync(abs)) await shell.trashItem(abs);
                return { ok: true, removed: true };
            }
            const dir = fs.existsSync(path.dirname(abs)) ? path.dirname(abs) : workspaceRoot;
            const res = await git(['checkout', 'HEAD', '--', abs], dir);
            return res.ok ? { ok: true } : { error: res.err.slice(0, 300) };
        } catch (err) { return { error: err.message }; }
    });
    // 탐색기의 파일 작업
    ipcMain.handle('workbench:fs-op', async (e, { op, path: target, name }) => {
        const abs = insideWorkspace(target || '.');
        if (!abs) return { error: '작업 폴더 밖입니다.' };
        try {
            if (op === 'create-file' || op === 'create-dir') {
                const n = validName(name);
                if (!n) return { error: '쓸 수 없는 이름입니다.' };
                const dest = path.join(abs, n);
                if (fs.existsSync(dest)) return { error: '같은 이름이 이미 있습니다.' };
                if (op === 'create-dir') fs.mkdirSync(dest); else fs.writeFileSync(dest, '', { flag: 'wx' });
                return { ok: true, path: dest };
            }
            if (abs === workspaceRoot) return { error: '작업 폴더 자체에는 할 수 없습니다.' };
            if (op === 'rename') {
                const n = validName(name);
                if (!n) return { error: '쓸 수 없는 이름입니다.' };
                const dest = path.join(path.dirname(abs), n);
                if (fs.existsSync(dest) && dest.toLowerCase() !== abs.toLowerCase()) return { error: '같은 이름이 이미 있습니다.' };
                fs.renameSync(abs, dest);
                return { ok: true, path: dest };
            }
            if (op === 'trash') { await shell.trashItem(abs); return { ok: true }; }
            return { error: '알 수 없는 작업입니다.' };
        } catch (err) { return { error: err.message }; }
    });
    // 작업대 화면이 스스로 잰 시작 시간 (쪽을 불러오기 시작한 때부터의 ms)
    ipcMain.on('workbench:timing', (e, marks) => {
        if (!marks || typeof marks !== 'object') return;
        const parts = Object.entries(marks).filter(([k, v]) => /^[a-z ]{1,24}$/i.test(k) && Number.isFinite(v)).slice(0, 12).map(([k, v]) => `${k} ${Math.round(v)}ms`);
        log(`startup: workbench page inside (${parts.join(', ')})`);
    });
    ipcMain.on('workbench:dirty', (e, count) => {
        dirtyCount = Number(count) || 0;
        if (closeAfterSave && dirtyCount === 0) { forceClose = true; if (win && !win.isDestroyed()) win.close(); }
        if (switchAfterSave && dirtyCount === 0) { const folder = switchAfterSave; switchAfterSave = ''; relaunchInto(folder); }
    });
    // 시작하기 화면의 요청 예시를 스튜디오(왼쪽)의 입력창에 넣는다. 실행은 사용자가 Enter 로 한다.
    ipcMain.handle('workbench:studio-prompt', (e, text) => putStudioPrompt(text));
    ipcMain.on('workbench:reveal', (e, file) => { const abs = insideWorkspace(file); if (abs) shell.showItemInFolder(abs); });
}

/** 스튜디오 입력창에 문장을 넣는다 (실행은 하지 않는다 — Enter 는 사용자가 누른다). 시작하기 화면과 음성 대화가 쓴다. */
async function putStudioPrompt(text) {
    {
        if (typeof text !== 'string' || !text.trim() || text.length > 4000 || !studioView || studioView.webContents.isDestroyed()) return false;
        try {
            const ok = await studioView.webContents.executeJavaScript(`(() => { const el = document.getElementById('promptInput'); if (!el) return false; if (typeof switchTab === 'function') switchTab('chat'); el.value = ${JSON.stringify(text)}; el.dispatchEvent(new Event('input', { bubbles: true })); el.focus(); el.setSelectionRange(el.value.length, el.value.length); return true; })()`);
            if (ok) studioView.webContents.focus();
            return Boolean(ok);
        } catch (err) { log(`studio prompt failed: ${err && err.message}`); return false; }
    }
}

/** 음성 대화 어시스턴트 (voice-main.cjs). 처음 열 때 만든다. */
let voice = null;
function ensureVoice() {
    if (!voice) {
        voice = require('./voice-main.cjs').createVoice({
            BrowserWindow, ipcMain, session, shell, clipboard, state, log, appDir: APP_DIR, dataDir: DATA_DIR, version: APP_META.version, zoomFactor,
            icon: () => { try { return nativeImage.createFromBuffer(makeIconPng(256)); } catch (e) { return undefined; } },
            parentWindow: () => (win && !win.isDestroyed() ? win : null), putStudioPrompt
        });
    }
    return voice;
}
function showVoice() { ensureVoice().show(); }

async function start() {
    workspaceRoot = pickWorkspace();
    if (!workspaceRoot) {
        const picked = await openFolder();
        if (!picked) { app.quit(); return; }
        workspaceRoot = picked;
    }
    state.set('lastWorkspace', workspaceRoot);
    state.set('recentWorkspaces', [workspaceRoot, ...recentWorkspaces().filter(p => p.toLowerCase() !== workspaceRoot.toLowerCase())].slice(0, 12));
    process.chdir(workspaceRoot);
    log(`workspace: ${workspaceRoot}`);
    log(`extension: ${EXTENSION_DIR}`);
    // 시작 단계마다 걸린 시간을 남긴다 ("켜는 데 오래 걸린다"가 어느 단계인지 볼 때 쓴다)
    const startupBegan = Date.now(), startupSteps = [];
    let startupLast = startupBegan;
    const step = (name) => { const now = Date.now(); startupSteps.push(`${name} ${now - startupLast}ms`); log(`startup: ${name} ${now - startupLast}ms`); startupLast = now; };
    log(`startup: main process ready ${Math.round(process.uptime() * 1000)}ms after launch`);

    registerIpc();
    ensureVoice();      // 창은 열지 않는다: 마이크를 음성 대화 창에만 내주는 규칙을 처음부터 걸어 둔다
    // 저장해 둔 화면 배율: 어느 화면이든 다 불러온 뒤에 건다 (새로 열리는 패널 · 정보 창 포함)
    app.on('web-contents-created', (e, contents) => { contents.on('did-finish-load', () => { try { if (!contents.getURL().startsWith('devtools://')) contents.setZoomLevel(zoomLevel); } catch (err) { /* 닫히는 중 */ } }); });

    const bounds = savedWindowBounds();
    const windowIcon = (() => { try { return nativeImage.createFromBuffer(makeIconPng(256)); } catch (e) { return undefined; } })();
    step('icon');
    win = new BrowserWindow({
        width: bounds ? bounds.width : 1500, height: bounds ? bounds.height : 940, ...(bounds ? { x: bounds.x, y: bounds.y } : {}), minWidth: 900, minHeight: 600,
        title: `${path.basename(workspaceRoot)} - HyperAgent Studio`,
        backgroundColor: '#0b1120',
        icon: windowIcon,
        webPreferences: { preload: path.join(APP_DIR, 'preload-shell.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: false }
    });
    step('window');
    if (bounds && bounds.maximized) win.maximize();
    trackWindowBounds(win);
    // 창이 어디에 어떤 크기로 떴는지, 언제 최소화 · 복원됐는지 남긴다 (창 상태 문제를 볼 때 쓴다)
    { const at = win.getBounds(); log(`window: ${bounds ? 'restored' : 'default'} ${at.width}x${at.height} at ${at.x},${at.y}${bounds && bounds.maximized ? ' (maximized)' : ''}`); }
    // 화면이나 보조 프로세스가 죽거나 멈추면 남긴다 (원인을 알 수 없는 "갑자기 꺼짐" · "빈 화면"을 볼 때 쓴다)
    win.webContents.on('render-process-gone', (e, details) => log(`workbench render process gone: ${details && details.reason} (exit ${details && details.exitCode})`));
    win.webContents.on('did-start-navigation', (e, url, isInPlace, isMainFrame) => { if (isMainFrame && !isInPlace) log(`workbench navigation: ${String(url).slice(0, 120)}`); });
    win.on('unresponsive', () => log('window: unresponsive'));
    win.on('responsive', () => log('window: responsive again'));
    win.on('closed', () => log('window: closed'));
    app.on('child-process-gone', (e, details) => log(`child process gone: ${details && details.type} ${details && details.reason} (exit ${details && details.exitCode})`));
    app.on('will-quit', () => log('app: quitting'));
    // 앱은 스스로 창을 내리지 않는다 (minimize 를 부르는 곳이 없다). 내려졌다면 밖에서 온 것이므로(작업 표시줄 · Win+D 등),
    // 그때 창이 앞에 있었는지를 함께 남겨 둔다: 앞에 없던 창이 내려졌다면 사용자가 이 창을 눌러서가 아니라 한꺼번에 내려진 것이다.
    let blurredAt = win.isFocused() ? 0 : Date.now();
    win.on('blur', () => { blurredAt = Date.now(); });
    win.on('focus', () => { blurredAt = 0; });
    win.on('minimize', () => log(`window: minimized (${blurredAt && Date.now() - blurredAt > 300 ? `in the background for ${Math.round((Date.now() - blurredAt) / 1000)}s` : 'was in front'})`));
    win.on('restore', () => log('window: restored from minimize'));
    win.on('page-title-updated', (e) => e.preventDefault());
    win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
    win.webContents.on('will-navigate', (e) => e.preventDefault());

    studioView = new WebContentsView({ webPreferences: { preload: path.join(APP_DIR, 'preload-webview.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true } });
    studioView.setBackgroundColor('#0b1120');
    win.contentView.addChildView(studioView);
    const studio = registerWebview(studioView.webContents);
    win.on('resize', layout);
    win.on('restore', layout);
    win.on('close', (e) => {
        // 저장하지 않은 편집이 있으면 닫기 전에 묻는다
        if (forceClose || dirtyCount === 0) return;
        e.preventDefault();
        const choice = dialog.showMessageBoxSync(win, { type: 'warning', title: 'HyperAgent Studio', message: `저장하지 않은 파일이 ${dirtyCount}개 있습니다.`, buttons: ['모두 저장 후 닫기', '저장하지 않고 닫기', '취소'], defaultId: 0, cancelId: 2, noLink: true });
        if (choice === 0) { closeAfterSave = true; toShell('workbench:command', { id: 'saveAll' }); }
        else if (choice === 1) { forceClose = true; win.close(); }
    });
    win.on('closed', () => { win = null; });
    layout();

    // 확장을 구동한다
    shim = createVscodeShim(createHost());
    installVscodeModule(shim.api);
    const pkg = JSON.parse(fs.readFileSync(path.join(EXTENSION_DIR, 'package.json'), 'utf8'));
    buildMenu(pkg);
    step('studio view, menu');
    await win.loadFile(path.join(APP_DIR, 'workbench.html'));
    layout();
    step('workbench page');

    const extension = require(path.join(EXTENSION_DIR, 'extension.js'));
    step('extension load');
    const context = shim.createContext(EXTENSION_DIR);
    await extension.activate(context);
    step('extension activate');
    log(`extension activated: ${shim.commands.size} commands`);
    watchWorkspace();
    // 에이전트 실행 상태를 작업대에 알린다 (실행 중 표시 · 따라가기 · 끝났을 때 요약)
    try {
        const { sharedEngineTrace } = require(path.join(EXTENSION_DIR, 'engineTrace.js'));
        let wasRunning = false;
        sharedEngineTrace.onChange(() => {
            const run = sharedEngineTrace.run;
            const running = Boolean(run && run.status === 'running');
            if (running === wasRunning) return;
            wasRunning = running;
            toShell('workbench:agent', { running, status: run ? run.status : '' });
            // 음성 대화에서 넘긴 작업이면 음성 창이 결과를 보여 주고 읽어 준다
            if (!running && run && voice) { try { voice.agentRunEnded(run); } catch (err) { log(`voice run notice failed: ${err.message}`); } }
        });
    } catch (err) { log(`engine trace unavailable: ${err.message}`); }

    const provider = shim.webviewViewProviders.get('hyperagent.chatView');
    if (!provider) throw new Error('확장이 hyperagent.chatView 화면을 등록하지 않았습니다.');
    const viewDispose = new shim.EventEmitter();
    const viewMessages = new shim.EventEmitter();
    studio.onMessage((m) => viewMessages.fire(m));
    let studioHtml = '';
    const webviewView = {
        viewType: 'hyperagent.chatView',
        visible: true,
        title: 'HyperAgent Studio',
        webview: {
            options: {},
            cspSource: "'self'",
            get html() { return studioHtml; },
            set html(value) { studioHtml = String(value); loadHtml(studioView.webContents, 'studio', studioHtml).catch(err => log(`studio load failed: ${err.message}`)); },
            postMessage: async (m) => { studio.post(m); return true; },
            onDidReceiveMessage: viewMessages.event,
            asWebviewUri: (uri) => uri
        },
        onDidDispose: viewDispose.event,
        onDidChangeVisibility: () => ({ dispose() {} }),
        show: () => {}
    };
    await provider.resolveWebviewView(webviewView, {}, { isCancellationRequested: false });
    step('studio view resolve');
    log(`startup: ready in ${Date.now() - startupBegan}ms (${startupSteps.join(', ')})`);
    log('studio view resolved');
    app.on('before-quit', () => { state.flush(); try { viewDispose.fire(); if (extension.deactivate) extension.deactivate(); } catch (e) { /* 무시 */ } for (const w of watchers.values()) w.close(); stopCommands(); });
}

const single = app.requestSingleInstanceLock();
if (!single) {
    app.quit();
} else {
    rotateLog();
    app.on('second-instance', (event, argv, cwd) => { onSecondInstance(argv, cwd).catch(err => log(`second instance failed: ${err && err.message}`)); });
    app.on('window-all-closed', () => app.quit());
    process.on('uncaughtException', (err) => log(`uncaughtException: ${err && err.stack}`));
    process.on('unhandledRejection', (err) => log(`unhandledRejection: ${err && (err.stack || err)}`));
    app.whenReady().then(start).catch(err => { log(`start failed: ${err && err.stack}`); dialog.showErrorBox('HyperAgent Studio 를 시작하지 못했습니다', String(err && err.message)); app.quit(); });
}
