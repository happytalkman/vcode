/**
 * 작업대(파일 탐색기 + 편집기) 창의 preload. 필요한 통로만 window.desktop 으로 내준다.
 */
const { contextBridge, ipcRenderer } = require('electron');

const EVENTS = new Set(['layout', 'toast', 'ui-request', 'open-file', 'open-virtual', 'set-text', 'status', 'output', 'file-changed', 'command', 'panel', 'fs-changed', 'agent', 'help']);

contextBridge.exposeInMainWorld('desktop', {
    info: () => ipcRenderer.invoke('workbench:info'),
    list: (dir) => ipcRenderer.invoke('workbench:list', dir),
    read: (file) => ipcRenderer.invoke('workbench:read', file),
    write: (file, text) => ipcRenderer.invoke('workbench:write', file, text),
    unwatch: (file) => ipcRenderer.send('workbench:unwatch', file),
    editorState: (state) => ipcRenderer.send('workbench:editor-state', state),
    uiResponse: (id, value) => ipcRenderer.send('workbench:ui-response', { id, value }),
    command: (id) => ipcRenderer.send('workbench:command', id),
    studioPrompt: (text) => ipcRenderer.invoke('workbench:studio-prompt', text),
    resizeStudio: (width) => ipcRenderer.send('workbench:resize-studio', width),
    openFolder: () => ipcRenderer.send('workbench:open-folder'),
    reveal: (file) => ipcRenderer.send('workbench:reveal', file),
    changes: () => ipcRenderer.invoke('workbench:changes'),
    gitRevert: (file, status) => ipcRenderer.invoke('workbench:git-revert', file, status),
    fsOp: (request) => ipcRenderer.invoke('workbench:fs-op', request),
    dirty: (count) => ipcRenderer.send('workbench:dirty', count),
    timing: (marks) => ipcRenderer.send('workbench:timing', marks),
    runBase: (file) => ipcRenderer.invoke('workbench:run-base', file),
    runRevert: (file) => ipcRenderer.invoke('workbench:run-revert', file),
    shell: (command) => ipcRenderer.send('workbench:shell', command),
    stat: (file) => ipcRenderer.invoke('workbench:stat', file),
    panelBounds: (id, rect) => ipcRenderer.send('workbench:panel-bounds', { id, rect }),
    panelClose: (id) => ipcRenderer.send('workbench:panel-close', id),
    diagnostics: (file, items) => ipcRenderer.send('workbench:diagnostics', { path: file, items }),
    openFiles: (files) => ipcRenderer.send('workbench:open-files', files),
    inline: (request) => ipcRenderer.invoke('workbench:inline', request),
    inlineCancel: (id) => ipcRenderer.send('workbench:inline-cancel', id),
    files: () => ipcRenderer.invoke('workbench:files'),
    search: (query, options) => ipcRenderer.invoke('workbench:search', query, options),
    gitBase: (file) => ipcRenderer.invoke('workbench:git-base', file),
    run: (command) => ipcRenderer.send('workbench:run', command),
    runStop: () => ipcRenderer.send('workbench:run-stop'),
    on: (name, handler) => { if (EVENTS.has(name)) ipcRenderer.on(`workbench:${name}`, (event, payload) => handler(payload)); }
});
