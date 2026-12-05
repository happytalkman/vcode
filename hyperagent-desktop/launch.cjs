/**
 * HyperAgent Studio 실행기.  node launch.cjs [작업 폴더]
 * 저장소에 이미 설치된 Electron 을 찾아 앱으로 띄운다.
 * ELECTRON_RUN_AS_NODE 가 켜져 있으면 Electron 이 그냥 Node 로 돌기 때문에 환경에서 지운다.
 */
const path = require('path');
const fs = require('fs');
const cp = require('child_process');

function findElectron() {
    if (process.env.HYPERAGENT_ELECTRON && fs.existsSync(process.env.HYPERAGENT_ELECTRON)) return process.env.HYPERAGENT_ELECTRON;
    for (const base of [__dirname, path.join(__dirname, '..')]) {
        try {
            const exe = require(require.resolve('electron', { paths: [base] }));
            if (typeof exe === 'string' && fs.existsSync(exe)) return exe;
        } catch (e) { /* 다음 후보 */ }
    }
    return '';
}

const electron = findElectron();
if (!electron) {
    console.error('Electron 을 찾지 못했습니다. 저장소 루트에서 npm install 을 하거나 HYPERAGENT_ELECTRON 에 electron 실행 파일 경로를 지정하세요.');
    process.exit(1);
}
if (!fs.existsSync(path.join(__dirname, 'node_modules', 'monaco-editor'))) {
    console.error('편집기(monaco-editor)가 설치되지 않았습니다. hyperagent-desktop 폴더에서 npm install 을 실행하세요.');
    process.exit(1);
}

const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;
const args = [__dirname, ...process.argv.slice(2)];
const wait = process.env.HYPERAGENT_DESKTOP_WAIT === '1';
const child = cp.spawn(electron, args, { env, detached: !wait, stdio: wait ? 'inherit' : 'ignore', windowsHide: false });
if (wait) child.on('exit', (code) => process.exit(code == null ? 1 : code));
else child.unref();
