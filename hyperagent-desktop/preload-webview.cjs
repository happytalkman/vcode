/**
 * 스튜디오 화면과 패널 창의 preload.
 * VS Code 웹뷰가 주는 acquireVsCodeApi() 를 흉내 낸다: 화면이 보낸 메시지는 메인 프로세스(확장)로,
 * 확장이 보낸 메시지는 window 의 message 이벤트로 전달한다. 그래서 웹뷰 HTML 을 고치지 않고 그대로 쓴다.
 */
const { contextBridge, ipcRenderer } = require('electron');

let webviewState;
try { webviewState = JSON.parse(sessionStorage.getItem('__hyperagent_webview_state') || 'null') || undefined; } catch (e) { webviewState = undefined; }

const api = {
    postMessage: (message) => { ipcRenderer.send('webview:post', message); },
    getState: () => webviewState,
    setState: (value) => { webviewState = value; try { sessionStorage.setItem('__hyperagent_webview_state', JSON.stringify(value)); } catch (e) { /* 무시 */ } return value; }
};

contextBridge.exposeInMainWorld('acquireVsCodeApi', () => api);

ipcRenderer.on('webview:message', (event, message) => {
    window.postMessage(message, '*');
});
