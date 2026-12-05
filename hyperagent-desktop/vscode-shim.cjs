/**
 * vscode-shim - Electron 앱에서 기존 VS Code 확장 코드(extension.js)를 그대로 구동하기 위한 `vscode` 모듈 대역.
 *
 * 확장이 실제로 쓰는 API 만 구현한다. 화면에 관한 일은 host 에 넘긴다 (main.cjs 가 구현):
 *   host.workspaceRoot                      작업 폴더
 *   host.dialog({ type, message, items, modal })  → 고른 항목(문자열) 또는 undefined
 *   host.toast(type, message)               알림 한 줄
 *   host.input(options) / host.pick(items, options)
 *   host.openFile(fsPath, options)          내장 편집기에서 파일 열기
 *   host.openVirtual({ title, content, language })   읽기 전용 문서 열기
 *   host.getActiveEditor()                  { fsPath, text, languageId, selection: { start, end } } | null   (start/end = { line, character })
 *   host.applyEditorText(fsPath, text)      편집기의 내용을 바꾼다 (저장은 하지 않는다)
 *   host.createPanel({ viewType, title })   → { setHtml, post, onMessage, reveal, dispose, onDispose, setTitle }
 *   host.openExternal(url)
 *   host.setStatusItem(id, { text, tooltip, command, visible })
 *   host.state                              { get(key, fallback), set(key, value) }  (디스크에 남는다)
 *   host.runInTerminal(name, command)       명령 실행 (내장 터미널이 없으므로 출력 창으로)
 *   host.events                             Node EventEmitter: 'activeEditor', 'selection', 'saved'(fsPath), 'diagnostics'(fsPath[])
 *   host.getDiagnostics()                   (선택) Map<fsPath, [{ severity(0 오류..3 힌트), message, line, character, endLine, endCharacter, source }]>
 *   host.getOpenFiles()                     (선택) 편집기에 열려 있는 파일 경로 목록
 *
 * 구현하지 않은 API 는 아무 일도 하지 않는 함수로 대신하고, 처음 불릴 때 한 번 기록한다 (host.log).
 */

const path = require('path');
const fs = require('fs');
const { findFiles } = require('./workspace-files.cjs');

function createVscodeShim(host) {
    const log = (msg) => { try { (host.log || console.log)(`[vscode-shim] ${msg}`); } catch (e) { /* 무시 */ } };
    const disposable = (fn) => ({ dispose: () => { if (fn) { try { fn(); } catch (e) { /* 무시 */ } fn = null; } } });

    // ── 기본 자료형 ──
    class EventEmitter {
        constructor() { this.listeners = new Set(); this.event = (listener) => { this.listeners.add(listener); return disposable(() => this.listeners.delete(listener)); }; }
        fire(value) { for (const l of Array.from(this.listeners)) { try { l(value); } catch (e) { log(`listener error: ${e.message}`); } } }
        dispose() { this.listeners.clear(); }
    }

    class Uri {
        constructor(scheme, authority, p, query, fragment) { this.scheme = scheme; this.authority = authority || ''; this.path = p || ''; this.query = query || ''; this.fragment = fragment || ''; }
        static file(p) { const abs = path.resolve(String(p)); return new Uri('file', '', '/' + abs.replace(/\\/g, '/').replace(/^\//, '')); }
        static parse(value) {
            const m = /^([a-zA-Z][\w+.-]*):(?:\/\/([^/?#]*))?([^?#]*)(?:\?([^#]*))?(?:#(.*))?$/.exec(String(value));
            if (!m) return Uri.file(String(value));
            return new Uri(m[1], m[2], m[3], m[4], m[5]);
        }
        static joinPath(base, ...parts) { return base.scheme === 'file' ? Uri.file(path.join(base.fsPath, ...parts)) : new Uri(base.scheme, base.authority, path.posix.join(base.path, ...parts)); }
        get fsPath() {
            if (this.scheme !== 'file') return this.path;
            let p = this.path;
            if (/^\/[a-zA-Z]:/.test(p)) p = p.slice(1);
            return path.normalize(p);
        }
        with(change) { return new Uri(change.scheme || this.scheme, change.authority !== undefined ? change.authority : this.authority, change.path !== undefined ? change.path : this.path, change.query !== undefined ? change.query : this.query, change.fragment !== undefined ? change.fragment : this.fragment); }
        toString() { return `${this.scheme}:${this.authority || this.scheme === 'file' ? '//' + this.authority : ''}${this.path}${this.query ? '?' + this.query : ''}${this.fragment ? '#' + this.fragment : ''}`; }
        toJSON() { return { scheme: this.scheme, authority: this.authority, path: this.path, fsPath: this.fsPath }; }
    }

    class Position {
        constructor(line, character) { this.line = Math.max(0, Number(line) || 0); this.character = Math.max(0, Number(character) || 0); }
        isBefore(o) { return this.line < o.line || (this.line === o.line && this.character < o.character); }
        isEqual(o) { return this.line === o.line && this.character === o.character; }
        translate(dl = 0, dc = 0) { return new Position(this.line + dl, this.character + dc); }
    }
    class Range {
        constructor(a, b, c, d) {
            let start = a instanceof Position ? a : new Position(a, b);
            let end = a instanceof Position ? (b instanceof Position ? b : a) : new Position(c, d);
            if (end.isBefore(start)) { const t = start; start = end; end = t; }
            this.start = start; this.end = end;
        }
        get isEmpty() { return this.start.isEqual(this.end); }
    }
    class Selection extends Range {
        constructor(a, b, c, d) { super(a, b, c, d); this.anchor = this.start; this.active = this.end; }
    }

    // ── 문서 · 편집기 ──
    const LANG_BY_EXT = { '.js': 'javascript', '.cjs': 'javascript', '.mjs': 'javascript', '.ts': 'typescript', '.tsx': 'typescriptreact', '.jsx': 'javascriptreact', '.java': 'java', '.xml': 'xml', '.json': 'json', '.md': 'markdown', '.html': 'html', '.css': 'css', '.py': 'python', '.sql': 'sql', '.yml': 'yaml', '.yaml': 'yaml', '.jsp': 'jsp', '.properties': 'properties', '.sh': 'shellscript', '.gradle': 'groovy' };
    const languageOf = (p) => LANG_BY_EXT[path.extname(String(p)).toLowerCase()] || 'plaintext';

    function makeDocument(uri, text, languageId) {
        const getLines = () => text.split('\n');
        const offsetAt = (pos) => { const lines = getLines(); let off = 0; for (let i = 0; i < Math.min(pos.line, lines.length); i++) off += lines[i].length + 1; return Math.min(text.length, off + Math.min(pos.character, (lines[pos.line] || '').length)); };
        return {
            uri,
            fileName: uri.fsPath,
            languageId: languageId || languageOf(uri.fsPath),
            isDirty: false,
            isUntitled: uri.scheme !== 'file',
            version: 1,
            get lineCount() { return getLines().length; },
            getText(range) { return range ? text.slice(offsetAt(range.start), offsetAt(range.end)) : text; },
            lineAt(n) { const line = typeof n === 'number' ? n : n.line; const t = getLines()[line] || ''; return { text: t, lineNumber: line, range: new Range(line, 0, line, t.length) }; },
            offsetAt,
            positionAt(offset) { const before = text.slice(0, Math.max(0, Math.min(text.length, offset))).split('\n'); return new Position(before.length - 1, before[before.length - 1].length); },
            save: async () => true,
            _setText(next) { text = next; }
        };
    }

    function makeEditor(state) {
        const doc = makeDocument(Uri.file(state.fsPath), String(state.text || ''), state.languageId);
        const sel = state.selection || { start: { line: 0, character: 0 }, end: { line: 0, character: 0 } };
        const editor = {
            document: doc,
            selection: new Selection(new Position(sel.start.line, sel.start.character), new Position(sel.end.line, sel.end.character)),
            viewColumn: 1,
            revealRange(range) { if (range && range.start) host.openFile(state.fsPath, { line: range.start.line, character: range.start.character, focus: false }); },
            async edit(callback) {
                // 편집기 내용을 바꾼다. 여러 편집은 뒤에서부터 적용해 위치가 어긋나지 않게 한다.
                const ops = [];
                const builder = {
                    replace(target, value) { const r = target.start ? target : new Range(target, target); ops.push({ start: doc.offsetAt(r.start), end: doc.offsetAt(r.end), value: String(value) }); },
                    insert(pos, value) { const o = doc.offsetAt(pos); ops.push({ start: o, end: o, value: String(value) }); },
                    delete(r) { ops.push({ start: doc.offsetAt(r.start), end: doc.offsetAt(r.end), value: '' }); }
                };
                callback(builder);
                let text = doc.getText();
                for (const op of ops.sort((a, b) => b.start - a.start)) text = text.slice(0, op.start) + op.value + text.slice(op.end);
                doc._setText(text);
                await host.applyEditorText(state.fsPath, text);
                return true;
            }
        };
        return editor;
    }

    const contentProviders = new Map(); // scheme → provider

    async function openTextDocument(arg) {
        if (arg && typeof arg === 'object' && !(arg instanceof Uri) && (arg.content !== undefined || arg.language !== undefined)) {
            const doc = makeDocument(new Uri('untitled', '', `Untitled-${Date.now()}`), String(arg.content || ''), arg.language);
            doc._virtual = { title: '제목 없음', content: String(arg.content || ''), language: arg.language || 'plaintext' };
            return doc;
        }
        const uri = arg instanceof Uri ? arg : (typeof arg === 'string' ? Uri.file(arg) : Uri.file(String(arg && arg.fsPath)));
        if (uri.scheme !== 'file') {
            const provider = contentProviders.get(uri.scheme);
            const content = provider ? String(await provider.provideTextDocumentContent(uri) || '') : '';
            const doc = makeDocument(uri, content, languageOf(uri.path));
            doc._virtual = { title: path.posix.basename(uri.path) || uri.scheme, content, language: languageOf(uri.path) };
            return doc;
        }
        return makeDocument(uri, fs.readFileSync(uri.fsPath, 'utf8'));
    }

    async function showTextDocument(docOrUri, options = {}) {
        const doc = docOrUri && docOrUri.getText ? docOrUri : await openTextDocument(docOrUri);
        if (doc._virtual) {
            await host.openVirtual(doc._virtual);
            return makeEditor({ fsPath: doc.uri.path, text: doc.getText(), languageId: doc.languageId });
        }
        const selection = options && options.selection;
        await host.openFile(doc.uri.fsPath, selection && selection.start ? { line: selection.start.line, character: selection.start.character } : {});
        return makeEditor({ fsPath: doc.uri.fsPath, text: doc.getText(), languageId: doc.languageId, selection: selection ? { start: selection.start, end: selection.end } : undefined });
    }

    // ── 명령 ──
    const commands = new Map();
    const QUIET_COMMANDS = /^(workbench\.|hyperagent\.chatView\.focus$|setContext$|editor\.action\.)/;
    const commandsApi = {
        registerCommand(id, handler) { commands.set(id, handler); return disposable(() => commands.delete(id)); },
        async executeCommand(id, ...args) {
            const handler = commands.get(id);
            if (handler) return handler(...args);
            if (id === 'vscode.open' && args[0]) return host.openExternal(String(args[0]));
            if (!QUIET_COMMANDS.test(id)) log(`명령을 찾을 수 없습니다: ${id}`);
            return undefined;
        },
        getCommands: async () => Array.from(commands.keys())
    };

    // ── 이벤트 ──
    const onDidChangeActiveTextEditor = new EventEmitter();
    const onDidChangeTextEditorSelection = new EventEmitter();
    const onDidSaveTextDocument = new EventEmitter();
    const onDidChangeDiagnostics = new EventEmitter();
    const inlineProviders = new Set();
    const samePath = (a, b) => path.resolve(String(a)).toLowerCase() === path.resolve(String(b)).toLowerCase();
    const toDiagnostic = (d) => ({ severity: Number(d.severity) || 0, message: String(d.message || ''), source: d.source || '', code: d.code, range: new Range(d.line || 0, d.character || 0, d.endLine === undefined ? (d.line || 0) : d.endLine, d.endCharacter === undefined ? (d.character || 0) : d.endCharacter) });
    const diagnosticsMap = () => { try { return (host.getDiagnostics && host.getDiagnostics()) || new Map(); } catch (e) { return new Map(); } };
    const activeEditor = () => { const st = host.getActiveEditor(); return st && st.fsPath ? makeEditor(st) : undefined; };
    if (host.events) {
        host.events.on('activeEditor', () => onDidChangeActiveTextEditor.fire(activeEditor()));
        host.events.on('selection', () => { const ed = activeEditor(); if (ed) onDidChangeTextEditorSelection.fire({ textEditor: ed, selections: [ed.selection] }); });
        host.events.on('diagnostics', (paths) => onDidChangeDiagnostics.fire({ uris: (paths || []).map(p => Uri.file(p)) }));
        host.events.on('saved', (fsPath) => { try { onDidSaveTextDocument.fire(makeDocument(Uri.file(fsPath), fs.readFileSync(fsPath, 'utf8'))); } catch (e) { /* 지워진 파일 */ } });
    }

    // ── 창 ──
    const message = (type) => async (text, ...rest) => {
        const options = rest.length && rest[0] && typeof rest[0] === 'object' && !Array.isArray(rest[0]) && rest[0].title === undefined ? rest.shift() : {};
        const items = rest.map(i => (typeof i === 'string' ? i : i && i.title)).filter(Boolean);
        if (items.length === 0 && !options.modal) { host.toast(type, String(text)); return undefined; }
        return host.dialog({ type, message: String(text), items, modal: Boolean(options.modal) });
    };

    const webviewViewProviders = new Map();
    let statusSeq = 0;

    const windowApi = {
        showInformationMessage: message('info'),
        showWarningMessage: message('warning'),
        showErrorMessage: message('error'),
        showInputBox: (options = {}) => host.input(options),
        showQuickPick: async (items, options = {}) => {
            const list = await items;
            const picked = await host.pick((list || []).map(i => (typeof i === 'string' ? { label: i } : { label: i.label, description: i.description || '', detail: i.detail || '' })), options);
            if (picked === undefined || picked === null) return undefined;
            return (list || [])[picked];
        },
        withProgress: async (options, task) => {
            if (options && options.title) host.toast('info', String(options.title));
            const token = { isCancellationRequested: false, onCancellationRequested: () => disposable() };
            return task({ report: () => {} }, token);
        },
        showTextDocument,
        get activeTextEditor() { return activeEditor(); },
        get visibleTextEditors() { const ed = activeEditor(); return ed ? [ed] : []; },
        onDidChangeActiveTextEditor: onDidChangeActiveTextEditor.event,
        onDidChangeTextEditorSelection: onDidChangeTextEditorSelection.event,
        registerWebviewViewProvider(id, provider) { webviewViewProviders.set(id, provider); return disposable(() => webviewViewProviders.delete(id)); },
        createWebviewPanel(viewType, title, showOptions, options = {}) {
            const impl = host.createPanel({ viewType, title, options });
            const onDidReceiveMessage = new EventEmitter();
            const onDidDispose = new EventEmitter();
            impl.onMessage((m) => onDidReceiveMessage.fire(m));
            impl.onDispose(() => onDidDispose.fire());
            let html = '';
            let panelTitle = title;
            const panel = {
                viewType,
                webview: {
                    options,
                    cspSource: "'self'",
                    get html() { return html; },
                    set html(value) { html = String(value); impl.setHtml(html); },
                    postMessage: async (m) => { impl.post(m); return true; },
                    onDidReceiveMessage: onDidReceiveMessage.event,
                    asWebviewUri: (uri) => Uri.parse('file:///' + uri.fsPath.replace(/\\/g, '/'))
                },
                get title() { return panelTitle; },
                set title(value) { panelTitle = String(value); impl.setTitle(panelTitle); },
                visible: true,
                active: true,
                reveal: () => impl.reveal(),
                dispose: () => impl.dispose(),
                onDidDispose: onDidDispose.event,
                onDidChangeViewState: () => disposable()
            };
            return panel;
        },
        createStatusBarItem(alignment, priority) {
            const id = `status${++statusSeq}`;
            const item = { alignment, priority, text: '', tooltip: '', command: undefined, _visible: false };
            const push = () => host.setStatusItem(id, { text: item.text, tooltip: typeof item.tooltip === 'string' ? item.tooltip : '', command: typeof item.command === 'string' ? item.command : (item.command && item.command.command) || '', visible: item._visible, priority: priority || 0 });
            return new Proxy(item, {
                set(target, key, value) { target[key] = value; if (key === 'text' || key === 'tooltip' || key === 'command') push(); return true; },
                get(target, key) {
                    if (key === 'show') return () => { target._visible = true; push(); };
                    if (key === 'hide') return () => { target._visible = false; push(); };
                    if (key === 'dispose') return () => { target._visible = false; push(); };
                    return target[key];
                }
            });
        },
        createTerminal(nameOrOptions) {
            const name = typeof nameOrOptions === 'string' ? nameOrOptions : (nameOrOptions && nameOrOptions.name) || '터미널';
            return { name, show: () => {}, hide: () => {}, dispose: () => {}, sendText: (command) => host.runInTerminal(name, String(command)) };
        },
        createOutputChannel(name) { return { name, append: () => {}, appendLine: (line) => log(`[${name}] ${line}`), show: () => {}, clear: () => {}, dispose: () => {} }; },
        setStatusBarMessage: (text) => { host.toast('info', String(text)); return disposable(); }
    };

    // ── 작업 폴더 ──
    const rootUri = Uri.file(host.workspaceRoot);
    const workspaceApi = {
        get workspaceFolders() { return [{ uri: rootUri, name: path.basename(host.workspaceRoot), index: 0 }]; },
        get rootPath() { return host.workspaceRoot; },
        get textDocuments() {
            // 활성 편집기 + 편집기에 열려 있는 다른 파일 (내용은 디스크 기준)
            const ed = activeEditor();
            const docs = ed ? [ed.document] : [];
            let open = [];
            try { open = (host.getOpenFiles && host.getOpenFiles()) || []; } catch (e) { open = []; }
            for (const p of open) {
                if (docs.some(d => samePath(d.uri.fsPath, p))) continue;
                try { docs.push(makeDocument(Uri.file(p), fs.readFileSync(p, 'utf8'))); } catch (e) { /* 지워진 파일 */ }
            }
            return docs;
        },
        openTextDocument,
        registerTextDocumentContentProvider(scheme, provider) { contentProviders.set(scheme, provider); return disposable(() => contentProviders.delete(scheme)); },
        onDidSaveTextDocument: onDidSaveTextDocument.event,
        onDidChangeTextDocument: () => disposable(),
        onDidOpenTextDocument: () => disposable(),
        onDidCloseTextDocument: () => disposable(),
        onDidChangeConfiguration: () => disposable(),
        onDidChangeWorkspaceFolders: () => disposable(),
        getConfiguration: () => ({ get: (key, fallback) => fallback, has: () => false, update: async () => {}, inspect: () => undefined }),
        getWorkspaceFolder: () => ({ uri: rootUri, name: path.basename(host.workspaceRoot), index: 0 }),
        asRelativePath: (p) => path.relative(host.workspaceRoot, typeof p === 'string' ? p : p.fsPath).replace(/\\/g, '/'),
        findFiles: async (include, exclude, maxResults) => findFiles(host.workspaceRoot, include, exclude, maxResults).map(p => Uri.file(p)),
        applyEdit: async () => false,
        fs: { readFile: async (uri) => fs.readFileSync(uri.fsPath), writeFile: async (uri, data) => fs.writeFileSync(uri.fsPath, data), stat: async (uri) => fs.statSync(uri.fsPath) }
    };

    // 구현하지 않은 것은 아무 일도 하지 않게 하고, 무엇이 불렸는지 한 번만 남긴다
    const warned = new Set();
    const lenient = (name, target) => new Proxy(target, {
        get(obj, key) {
            if (key in obj || typeof key === 'symbol') return obj[key];
            const full = `${name}.${String(key)}`;
            if (!warned.has(full)) { warned.add(full); log(`구현하지 않은 API: ${full}`); }
            return () => disposable();
        }
    });

    const api = {
        version: '1.90.0-hyperagent-desktop',
        Uri, Position, Range, Selection, EventEmitter,
        Disposable: class { constructor(fn) { this.fn = fn; } dispose() { if (this.fn) this.fn(); } static from(...items) { return disposable(() => items.forEach(i => i && i.dispose && i.dispose())); } },
        InlineCompletionItem: class { constructor(insertText, range) { this.insertText = insertText; this.range = range; } },
        InlineCompletionList: class { constructor(items) { this.items = items; } },
        ThemeColor: class { constructor(id) { this.id = id; } },
        ThemeIcon: class { constructor(id) { this.id = id; } },
        MarkdownString: class { constructor(value = '') { this.value = value; } appendMarkdown(v) { this.value += v; return this; } appendText(v) { this.value += v; return this; } },
        ViewColumn: { Active: -1, Beside: -2, One: 1, Two: 2, Three: 3 },
        StatusBarAlignment: { Left: 1, Right: 2 },
        ProgressLocation: { SourceControl: 1, Window: 10, Notification: 15 },
        TextEditorRevealType: { Default: 0, InCenter: 1, InCenterIfOutsideViewport: 2, AtTop: 3 },
        DiagnosticSeverity: { Error: 0, Warning: 1, Information: 2, Hint: 3 },
        ConfigurationTarget: { Global: 1, Workspace: 2, WorkspaceFolder: 3 },
        ExtensionMode: { Production: 1, Development: 2, Test: 3 },
        window: lenient('vscode.window', windowApi),
        workspace: lenient('vscode.workspace', workspaceApi),
        commands: commandsApi,
        languages: lenient('vscode.languages', {
            // 진단은 내장 편집기(Monaco)가 열린 파일에 대해 알려준 것이다. 인자가 없으면 [uri, 진단[]] 목록.
            getDiagnostics: (uri) => {
                const map = diagnosticsMap();
                if (uri) { for (const [p, items] of map) if (samePath(p, uri.fsPath)) return items.map(toDiagnostic); return []; }
                return Array.from(map, ([p, items]) => [Uri.file(p), items.map(toDiagnostic)]);
            },
            onDidChangeDiagnostics: onDidChangeDiagnostics.event,
            registerInlineCompletionItemProvider: (selector, provider) => { inlineProviders.add(provider); return disposable(() => inlineProviders.delete(provider)); }
        }),
        env: lenient('vscode.env', {
            appName: 'HyperAgent Studio',
            language: 'ko',
            machineId: 'hyperagent-desktop',
            uriScheme: 'hyperagent',
            openExternal: async (uri) => { await host.openExternal(typeof uri === 'string' ? uri : uri.toString()); return true; },
            clipboard: { writeText: async (t) => host.clipboardWrite && host.clipboardWrite(String(t)), readText: async () => (host.clipboardRead ? host.clipboardRead() : '') }
        }),
        extensions: { getExtension: () => undefined, all: [] }
    };

    /** 확장의 activate() 에 넘길 context. */
    function createContext(extensionPath) {
        const memento = (prefix) => ({
            get: (key, fallback) => host.state.get(prefix + key, fallback),
            update: async (key, value) => { host.state.set(prefix + key, value); },
            keys: () => host.state.keys().filter(k => k.startsWith(prefix)).map(k => k.slice(prefix.length)),
            setKeysForSync: () => {}
        });
        return {
            subscriptions: [],
            extensionPath,
            extensionUri: Uri.file(extensionPath),
            extensionMode: 1,
            globalState: memento('global:'),
            workspaceState: memento(`workspace:${host.workspaceRoot}:`),
            secrets: { get: async (key) => host.state.get('secret:' + key), store: async (key, value) => host.state.set('secret:' + key, value), delete: async (key) => host.state.set('secret:' + key, undefined), onDidChange: () => disposable() },
            globalStorageUri: Uri.file(path.join(host.dataDir || extensionPath, 'globalStorage')),
            storageUri: Uri.file(path.join(host.dataDir || extensionPath, 'workspaceStorage')),
            logUri: Uri.file(path.join(host.dataDir || extensionPath, 'logs')),
            asAbsolutePath: (rel) => path.join(extensionPath, rel),
            environmentVariableCollection: { replace: () => {}, append: () => {}, prepend: () => {}, clear: () => {} }
        };
    }

    /** 내장 편집기의 커서 위치에서 확장의 인라인 완성 제공자를 부른다. 결과는 삽입할 문자열 목록. */
    async function provideInlineCompletions(request, token) {
        const doc = makeDocument(Uri.file(request.fsPath), String(request.text || ''), request.languageId);
        const position = new Position(request.line, request.character);
        const out = [];
        for (const provider of inlineProviders) {
            if (token && token.isCancellationRequested) break;
            try {
                const res = await provider.provideInlineCompletionItems(doc, position, { triggerKind: 1, selectedCompletionInfo: undefined }, token);
                const items = res ? (Array.isArray(res) ? res : res.items || []) : [];
                for (const item of items) {
                    const text = typeof item.insertText === 'string' ? item.insertText : item.insertText && item.insertText.value;
                    if (text) out.push(String(text));
                }
            } catch (e) { log(`inline completion failed: ${e.message}`); }
        }
        return out.slice(0, 3);
    }

    return { api: lenient('vscode', api), createContext, webviewViewProviders, commands, EventEmitter, Uri, provideInlineCompletions };
}

/** require('vscode') 가 대역을 돌려주게 한다. */
function installVscodeModule(api) {
    const Module = require('module');
    const originalLoad = Module._load;
    Module._load = function (request, parent, isMain) {
        if (request === 'vscode') return api;
        return originalLoad.call(this, request, parent, isMain);
    };
    return () => { Module._load = originalLoad; };
}

module.exports = { createVscodeShim, installVscodeModule };
