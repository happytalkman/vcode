const vscode = require('vscode');
const net = require('net');
const fs = require('fs');
const path = require('path');

const PORTS = { Eureka: 8761, Config: 8888, Gateway: 9000, Notice: 9100, Complaint: 9101, UI: 8080 };
const UI_URL = 'http://localhost:8080';

function findRoot() {
  const cfg = vscode.workspace.getConfiguration('egovvibe').get('root');
  const candidates = [cfg];
  for (const f of vscode.workspace.workspaceFolders || []) {
    candidates.push(f.uri.fsPath, path.join(f.uri.fsPath, 'egovvibe-output'));
  }
  return candidates.find(c => c && fs.existsSync(path.join(c, 'run', 'start.ps1')));
}

function probe(port) {
  return new Promise(resolve => {
    const s = net.connect({ port, host: '127.0.0.1', timeout: 800 });
    s.on('connect', () => { s.destroy(); resolve(true); });
    s.on('error', () => resolve(false));
    s.on('timeout', () => { s.destroy(); resolve(false); });
  });
}

async function status() {
  const out = {};
  for (const [k, p] of Object.entries(PORTS)) out[k] = await probe(p);
  return out;
}

function runInTerminal(name, cmd) {
  const t = vscode.window.createTerminal({ name });
  t.show(true);
  t.sendText(cmd);
}

function start() {
  const root = findRoot();
  if (!root) return vscode.window.showErrorMessage('egovvibe-output 폴더를 찾을 수 없습니다. 설정 egovvibe.root 를 지정하세요.');
  runInTerminal('eGovVibe Start', `powershell -ExecutionPolicy Bypass -File "${path.join(root, 'run', 'start.ps1')}"`);
}

function stop() {
  const ports = Object.values(PORTS).join(',');
  runInTerminal('eGovVibe Stop',
    `Get-NetTCPConnection -State Listen -LocalPort ${ports} -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess -Unique | ForEach-Object { Stop-Process -Id $_ -Force }`);
}

let editorPanel;
function openEditor() {
  if (editorPanel) return editorPanel.reveal();
  editorPanel = vscode.window.createWebviewPanel('egovvibe.editor', 'eGovVibe 민원/공지', vscode.ViewColumn.Beside, { enableScripts: true, retainContextWhenHidden: true });
  editorPanel.webview.html = frameHtml();
  editorPanel.onDidDispose(() => (editorPanel = undefined));
}

function frameHtml() {
  return `<!doctype html><html><head><meta http-equiv="Content-Security-Policy" content="default-src 'none'; frame-src http://localhost:8080; style-src 'unsafe-inline';">
<style>html,body,iframe{margin:0;padding:0;width:100%;height:100vh;border:0;background:#fff}</style></head>
<body><iframe src="${UI_URL}"></iframe></body></html>`;
}

function sidebarHtml() {
  return `<!doctype html><html><head><meta http-equiv="Content-Security-Policy" content="default-src 'none'; frame-src http://localhost:8080; style-src 'unsafe-inline'; script-src 'unsafe-inline';">
<style>
body{font-family:var(--vscode-font-family);color:var(--vscode-foreground);padding:6px}
button{width:100%;margin:3px 0;padding:6px;background:var(--vscode-button-background);color:var(--vscode-button-foreground);border:0;cursor:pointer}
button.s{background:var(--vscode-button-secondaryBackground);color:var(--vscode-button-secondaryForeground)}
ul{list-style:none;padding:0;margin:8px 0}li{padding:2px 0}
.d{display:inline-block;width:9px;height:9px;border-radius:50%;margin-right:6px;background:#c33}.d.on{background:#3a3}
iframe{width:100%;height:60vh;border:1px solid var(--vscode-panel-border);background:#fff;margin-top:6px}
</style></head><body>
<button onclick="m('start')">▶ 서비스 시작</button>
<button class="s" onclick="m('stop')">■ 서비스 중지</button>
<button class="s" onclick="m('editor')">에디터에서 크게 열기</button>
<ul id="st"></ul>
<div id="f"></div>
<script>
const vs=acquireVsCodeApi();function m(c){vs.postMessage({c})}
let framed=false;
window.addEventListener('message',e=>{const s=e.data;
 document.getElementById('st').innerHTML=Object.entries(s).map(([k,v])=>'<li><span class="d '+(v?'on':'')+'"></span>'+k+'</li>').join('');
 if(s.UI&&!framed){framed=true;document.getElementById('f').innerHTML='<iframe src="${UI_URL}"></iframe>'}
 if(!s.UI&&framed){framed=false;document.getElementById('f').innerHTML=''}});
m('refresh');
</script></body></html>`;
}

function activate(ctx) {
  ctx.subscriptions.push(
    vscode.commands.registerCommand('egovvibe.start', start),
    vscode.commands.registerCommand('egovvibe.stop', stop),
    vscode.commands.registerCommand('egovvibe.openEditor', openEditor),
    vscode.window.registerWebviewViewProvider('egovvibe.panel', {
      resolveWebviewView(view) {
        view.webview.options = { enableScripts: true };
        view.webview.html = sidebarHtml();
        const push = async () => view.visible && view.webview.postMessage(await status());
        const timer = setInterval(push, 3000);
        view.onDidDispose(() => clearInterval(timer));
        view.webview.onDidReceiveMessage(m => {
          if (m.c === 'start') start();
          else if (m.c === 'stop') stop();
          else if (m.c === 'editor') openEditor();
          else if (m.c === 'refresh') push();
        });
      }
    }, { webviewOptions: { retainContextWhenHidden: true } })
  );
}

module.exports = { activate, deactivate() {} };
