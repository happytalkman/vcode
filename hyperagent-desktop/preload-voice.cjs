/**
 * 음성 대화 창의 preload. 필요한 통로만 window.voice 로 내준다.
 */
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('voice', {
    init: () => ipcRenderer.invoke('voice:init'),
    save: (settings, keys) => ipcRenderer.invoke('voice:save', settings, keys),
    transcribe: (samples) => ipcRenderer.invoke('voice:transcribe', samples),
    chat: (history) => ipcRenderer.invoke('voice:chat', history),
    ollamaModels: () => ipcRenderer.invoke('voice:ollama-models'),
    toStudio: (text) => ipcRenderer.invoke('voice:studio', text),
    onProgress: (handler) => ipcRenderer.on('voice:progress', (event, payload) => handler(payload))
});
