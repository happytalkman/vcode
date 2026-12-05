/**
 * 작업대(파일 탐색기 + 편집기) 창의 preload. 필요한 통로만 window.desktop 으로 내준다.
 */
const { contextBridge, ipcRenderer } = require('electron');

const EVENTS = new Set(['layout', 'toast', 'ui-request', 'open-file', 'open-virtual', 'set-text', 'status', 'output', 'file-changed', 'command', 'panel']);

contextBridge.exposeInMainWorld('desktop', {
    info: () => ipcRenderer.invoke('workbench:info'),
    list: (dir) => ipcRenderer.invoke('workbench:list', dir),
    read: (file) => ipcRenderer.invoke('workbench:read', file),
    write: (file, text) => ipcRenderer.invoke('workbench:write', file, text),
    unwatch: (file) => ipcRenderer.send('workbench:unwatch', file),
    editorState: (state) => ipcRenderer.send('workbench:editor-state', state),
    uiResponse: (id, value) => ipcRenderer.send('workbench:ui-response', { id, value }),
    command: (id) => ipcRenderer.send('workbench:command', id),
    resizeStudio: (width) => ipcRenderer.send('workbench:resize-studio', width),
    openFolder: () => ipcRenderer.send('workbench:open-folder'),
    reveal: (file) => ipcRenderer.send('workbench:reveal', file),
    panelBounds: (id, rect) => ipcRenderer.send('workbench:panel-bounds', { id, rect }),
    panelClose: (id) => ipcRenderer.send('workbench:panel-close', id),
    on: (name, handler) => { if (EVENTS.has(name)) ipcRenderer.on(`workbench:${name}`, (event, payload) => handler(payload)); }
});
