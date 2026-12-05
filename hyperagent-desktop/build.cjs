/**
 * HyperAgent Studio 배포용 패키지 만들기.  node build.cjs [--out <폴더>] [--zip]
 *
 * 저장소 · Node 없이 실행되는 폴더를 만든다 (추가 도구를 내려받지 않는다):
 *   <out>/HyperAgent Studio-<platform>-<arch>/
 *     HyperAgent Studio(.exe)          ← 저장소에 설치된 Electron 실행 파일을 복사해 이름만 바꾼 것
 *     resources/app/                   ← 앱 (main.cjs 등) + Monaco(min) + extension(hyperagent-core)
 *
 * 한계: 실행 파일의 아이콘 · 버전 정보는 Electron 기본값 그대로다 (바꾸려면 rcedit 같은 도구가 필요).
 *       코드 서명 · 설치 프로그램은 만들지 않는다. macOS(.app) 는 지원하지 않는다.
 */
const fs = require('fs');
const path = require('path');
const cp = require('child_process');

const args = process.argv.slice(2);
const argOf = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : ''; };
const APP_DIR = __dirname;
const EXTENSION_DIR = process.env.HYPERAGENT_EXTENSION_DIR || path.join(APP_DIR, '..', 'hyperagent-data', 'extensions', 'hyperagent-core');
const PRODUCT = 'HyperAgent Studio';
const APP_FILES = ['main.cjs', 'vscode-shim.cjs', 'workspace-files.cjs', 'preload-shell.cjs', 'preload-webview.cjs', 'workbench.html', 'package.json'];

function fail(message) { console.error(message); process.exit(1); }

if (process.platform === 'darwin') fail('macOS 패키지는 지원하지 않습니다 (.app 묶음 구조가 다릅니다).');
let electronExe = '';
for (const base of [APP_DIR, path.join(APP_DIR, '..')]) { try { electronExe = require(require.resolve('electron', { paths: [base] })); break; } catch (e) { /* 다음 */ } }
if (!electronExe || !fs.existsSync(electronExe)) fail('Electron 을 찾지 못했습니다. 저장소 루트에서 npm install 을 먼저 하세요.');
const monacoDir = path.join(APP_DIR, 'node_modules', 'monaco-editor');
if (!fs.existsSync(path.join(monacoDir, 'min', 'vs', 'loader.js'))) fail('monaco-editor 가 없습니다. hyperagent-desktop 에서 npm install 을 먼저 하세요.');
if (!fs.existsSync(path.join(EXTENSION_DIR, 'extension.js'))) fail(`확장을 찾지 못했습니다: ${EXTENSION_DIR}`);

const outRoot = path.resolve(argOf('--out') || path.join(APP_DIR, 'dist'));
const target = path.join(outRoot, `${PRODUCT}-${process.platform}-${process.arch}`);
const electronDist = path.dirname(electronExe);
const started = Date.now();

console.log(`패키지 위치: ${target}`);
fs.rmSync(target, { recursive: true, force: true });
fs.mkdirSync(target, { recursive: true });

// 1) Electron 실행 환경
fs.cpSync(electronDist, target, { recursive: true });
const exeName = process.platform === 'win32' ? `${PRODUCT}.exe` : 'hyperagent-studio';
fs.renameSync(path.join(target, path.basename(electronExe)), path.join(target, exeName));
fs.rmSync(path.join(target, 'resources', 'default_app.asar'), { force: true });

// 2) 앱
const appOut = path.join(target, 'resources', 'app');
fs.mkdirSync(appOut, { recursive: true });
for (const f of APP_FILES) fs.copyFileSync(path.join(APP_DIR, f), path.join(appOut, f));

// 3) Monaco (실행에 필요한 min 만)
const monacoOut = path.join(appOut, 'node_modules', 'monaco-editor');
fs.mkdirSync(monacoOut, { recursive: true });
fs.cpSync(path.join(monacoDir, 'min'), path.join(monacoOut, 'min'), { recursive: true });
for (const f of ['package.json', 'LICENSE', 'ThirdPartyNotices.txt']) { if (fs.existsSync(path.join(monacoDir, f))) fs.copyFileSync(path.join(monacoDir, f), path.join(monacoOut, f)); }

// 4) 확장 (엔진 + 스튜디오 화면)
fs.cpSync(EXTENSION_DIR, path.join(appOut, 'extension'), { recursive: true, filter: (src) => !/[\\/](node_modules|\.git)([\\/]|$)/.test(src) });

const extVersion = JSON.parse(fs.readFileSync(path.join(EXTENSION_DIR, 'package.json'), 'utf8')).version;
const appVersion = JSON.parse(fs.readFileSync(path.join(APP_DIR, 'package.json'), 'utf8')).version;
fs.writeFileSync(path.join(target, 'BUILD-INFO.txt'), [
    `${PRODUCT} ${appVersion}`,
    `extension hyperagent-core ${extVersion}`,
    `electron ${JSON.parse(fs.readFileSync(path.join(electronDist, '..', 'package.json'), 'utf8')).version}`,
    `built ${new Date().toISOString()}`,
    '',
    `실행: ${exeName} [작업 폴더]`,
    '앱 데이터(설정 · 로그): 사용자 홈의 .hyperagent/desktop (HYPERAGENT_DESKTOP_DATA 로 바꿀 수 있음)',
    ''
].join('\n'));

const sizeOf = (dir) => { let total = 0; for (const e of fs.readdirSync(dir, { withFileTypes: true })) { const p = path.join(dir, e.name); total += e.isDirectory() ? sizeOf(p) : fs.statSync(p).size; } return total; };
console.log(`완료: ${Math.round(sizeOf(target) / 1024 / 1024)}MB, ${((Date.now() - started) / 1000).toFixed(1)}초`);
console.log(`실행 파일: ${path.join(target, exeName)}`);

if (args.includes('--zip')) {
    const zip = `${target}.zip`;
    fs.rmSync(zip, { force: true });
    // Windows 10+ 와 대부분의 유닉스에 있는 tar(bsdtar)로 zip 을 만든다
    const res = cp.spawnSync('tar', ['-a', '-c', '-f', zip, '-C', outRoot, path.basename(target)], { stdio: 'inherit' });
    if (res.status === 0 && fs.existsSync(zip)) console.log(`압축 파일: ${zip} (${Math.round(fs.statSync(zip).size / 1024 / 1024)}MB)`);
    else console.error('zip 을 만들지 못했습니다 (tar 를 쓸 수 없음). 폴더를 직접 압축하세요.');
}
