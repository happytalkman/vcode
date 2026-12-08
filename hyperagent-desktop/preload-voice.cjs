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
    modelStatus: (model) => ipcRenderer.invoke('voice:model-status', model),
    prepareModel: (model) => ipcRenderer.invoke('voice:prepare-model', model),
    testLlm: () => ipcRenderer.invoke('voice:test-llm'),
    fishSpeak: (text) => ipcRenderer.invoke('voice:fish-speak', text),
    fishCheck: () => ipcRenderer.invoke('voice:fish-check'),
    geminiSpeak: (text) => ipcRenderer.invoke('voice:gemini-speak', text),
    geminiCheck: () => ipcRenderer.invoke('voice:gemini-check'),
    geminiTest: () => ipcRenderer.invoke('voice:gemini-test'),
    paste: () => ipcRenderer.invoke('voice:paste'),
    forgetKey: (name) => ipcRenderer.invoke('voice:forget-key', name),
    toStudio: (text) => ipcRenderer.invoke('voice:studio', text),
    onAgentDone: (handler) => ipcRenderer.on('voice:agent-done', (event, payload) => handler(payload)),
    onProgress: (handler) => ipcRenderer.on('voice:progress', (event, payload) => handler(payload))
});
