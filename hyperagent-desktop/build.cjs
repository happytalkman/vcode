/**
 * HyperAgent Studio 배포용 패키지 만들기.  node build.cjs [--out <폴더>] [--zip] [--installer] [--fast]
 *
 * 저장소 · Node 없이 실행되는 폴더를 만든다 (추가 도구를 내려받지 않는다):
 *   <out>/HyperAgent Studio-<platform>-<arch>/
 *     HyperAgent Studio(.exe)          ← 저장소에 설치된 Electron 실행 파일을 복사한 것
 *     resources/app/                   ← 앱 (main.cjs 등) + help · legal + Monaco(min) + extension(hyperagent-core)
 *     Manual.html                      ← 사용 설명서 (help/manual.ko.md 를 한 장짜리 HTML 로 만든 것)
 *     LICENSE.txt · ThirdPartyNotices.txt · BUILD-INFO.txt
 *
 *   --installer   Windows 설치 프로그램도 만든다: <out>/HyperAgent-Studio-Setup-<버전>-x64.exe (build-installer.cjs)
 *   --fast        설치 프로그램을 빠르게 압축한다 (파일이 조금 커진다)
 *
 * Windows 에서는 저장소의 rcedit 로 실행 파일의 아이콘 · 버전 정보를 앱 것으로 바꾼다 (없으면 Electron 기본값 그대로).
 * 한계: 코드 서명은 하지 않는다. macOS(.app) 는 지원하지 않는다.
 */
const fs = require('fs');
const path = require('path');
const cp = require('child_process');

const args = process.argv.slice(2);
const argOf = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : ''; };
const APP_DIR = __dirname;
const EXTENSION_DIR = process.env.HYPERAGENT_EXTENSION_DIR || path.join(APP_DIR, '..', 'hyperagent-data', 'extensions', 'hyperagent-core');
const PRODUCT = 'HyperAgent Studio';
const APP_FILES = ['main.cjs', 'vscode-shim.cjs', 'workspace-files.cjs', 'search-runner.cjs', 'search-worker.cjs', 'voice-main.cjs', 'voice-engine.cjs', 'voice-audio.cjs', 'voice-stt-local.cjs', 'voice-stt-worker.cjs', 'preload-voice.cjs', 'voice.html', 'run-checkpoint.cjs', 'app-icon.cjs', 'update-check.cjs', 'env-check.cjs', 'changelog.cjs', 'preload-shell.cjs', 'preload-webview.cjs', 'workbench.html', 'markdown.js', 'package.json'];
const MANUAL_NAME = 'Manual.html';
const APP_PKG = JSON.parse(fs.readFileSync(path.join(APP_DIR, 'package.json'), 'utf8'));
const META = {
    publisher: (APP_PKG.hyperagent && APP_PKG.hyperagent.publisher) || 'HyperAgent',
    copyright: (APP_PKG.hyperagent && APP_PKG.hyperagent.copyright) || '',
    homepage: APP_PKG.homepage || '',
    issues: (APP_PKG.bugs && APP_PKG.bugs.url) || '',
    releases: (APP_PKG.hyperagent && APP_PKG.hyperagent.releasesUrl) || ''
};
const LICENSE_FILE = path.join(APP_DIR, '..', 'LICENSE.txt');

function fail(message) { console.error(message); process.exit(1); }

if (process.platform === 'darwin') fail('macOS 패키지는 지원하지 않습니다 (.app 묶음 구조가 다릅니다).');
let electronExe = '';
for (const base of [APP_DIR, path.join(APP_DIR, '..')]) { try { electronExe = require(require.resolve('electron', { paths: [base] })); break; } catch (e) { /* 다음 */ } }
if (!electronExe || !fs.existsSync(electronExe)) fail('Electron 을 찾지 못했습니다. 저장소 루트에서 npm install 을 먼저 하세요.');
const monacoDir = path.join(APP_DIR, 'node_modules', 'monaco-editor');
if (!fs.existsSync(path.join(monacoDir, 'min', 'vs', 'loader.js'))) fail('monaco-editor 가 없습니다. hyperagent-desktop 에서 npm install 을 먼저 하세요.');
if (!fs.existsSync(path.join(EXTENSION_DIR, 'extension.js'))) fail(`확장을 찾지 못했습니다: ${EXTENSION_DIR}`);
if (!fs.existsSync(LICENSE_FILE)) fail(`사용권 파일을 찾지 못했습니다: ${LICENSE_FILE}`);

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

// 1-1) Windows: 실행 파일의 아이콘 · 버전 정보를 앱 것으로 바꾼다 (저장소에 rcedit 가 있을 때)
const appVersionEarly = JSON.parse(fs.readFileSync(path.join(APP_DIR, 'package.json'), 'utf8')).version;
if (process.platform === 'win32') {
    let rcedit = '';
    for (const base of [APP_DIR, path.join(APP_DIR, '..')]) { try { rcedit = path.join(path.dirname(require.resolve('rcedit/package.json', { paths: [base] })), 'bin', 'rcedit.exe'); if (fs.existsSync(rcedit)) break; rcedit = ''; } catch (e) { rcedit = ''; } }
    if (rcedit) {
        const iconFile = path.join(target, 'resources', 'hyperagent-studio.ico');
        fs.writeFileSync(iconFile, require('./app-icon.cjs').makeIconIco());
        const res = cp.spawnSync(rcedit, [path.join(target, exeName), '--set-icon', iconFile, '--set-version-string', 'ProductName', PRODUCT, '--set-version-string', 'FileDescription', PRODUCT, '--set-version-string', 'CompanyName', META.publisher, '--set-version-string', 'LegalCopyright', META.copyright, '--set-version-string', 'InternalName', 'hyperagent-studio', '--set-version-string', 'OriginalFilename', exeName, '--set-file-version', appVersionEarly, '--set-product-version', appVersionEarly], { stdio: 'inherit' });
        console.log(res.status === 0 ? '실행 파일 아이콘 · 버전 정보 적용' : `rcedit 실패 (종료 코드 ${res.status}) — Electron 기본 아이콘 그대로 둡니다.`);
    } else console.log('rcedit 가 없어 실행 파일 아이콘은 Electron 기본값 그대로입니다.');
}

// 2) 앱
const appOut = path.join(target, 'resources', 'app');
fs.mkdirSync(appOut, { recursive: true });
for (const f of APP_FILES) fs.copyFileSync(path.join(APP_DIR, f), path.join(appOut, f));

// 2-1) 도움말 · 사용권: 앱 안(도움말 메뉴)과 패키지 루트(탐색기에서 바로 열기) 양쪽에 둔다
fs.cpSync(path.join(APP_DIR, 'help'), path.join(appOut, 'help'), { recursive: true });
fs.cpSync(path.join(APP_DIR, 'legal'), path.join(appOut, 'legal'), { recursive: true });
const licenseText = fs.readFileSync(LICENSE_FILE, 'utf8');
fs.writeFileSync(path.join(appOut, 'legal', 'LICENSE.txt'), licenseText);
fs.writeFileSync(path.join(target, 'LICENSE.txt'), licenseText);
fs.copyFileSync(path.join(APP_DIR, 'legal', 'ThirdPartyNotices.txt'), path.join(target, 'ThirdPartyNotices.txt'));
require('./manual-html.cjs').writeManual(path.join(target, MANUAL_NAME), { appDir: APP_DIR, product: PRODUCT, version: APP_PKG.version, copyright: META.copyright });

// 3) Monaco (실행에 필요한 min 만)
const monacoOut = path.join(appOut, 'node_modules', 'monaco-editor');
fs.mkdirSync(monacoOut, { recursive: true });
fs.cpSync(path.join(monacoDir, 'min'), path.join(monacoOut, 'min'), { recursive: true });
for (const f of ['package.json', 'LICENSE', 'ThirdPartyNotices.txt']) { if (fs.existsSync(path.join(monacoDir, f))) fs.copyFileSync(path.join(monacoDir, f), path.join(monacoOut, f)); }

// 3-1) 음성 인식 실행 환경 (PC 안 Whisper): 실행에 필요한 파일만, Windows x64 것만
{
    const nm = path.join(APP_DIR, 'node_modules'), nmOut = path.join(appOut, 'node_modules');
    const need = (rel) => { const p = path.join(nm, rel); if (!fs.existsSync(p)) fail(`${rel} 가 없습니다. hyperagent-desktop 에서 npm install 을 먼저 하세요.`); return p; };
    const copy = (rel, filter) => fs.cpSync(need(rel), path.join(nmOut, rel), { recursive: true, ...(filter ? { filter } : {}) });
    const files = (pkg, list) => { fs.mkdirSync(path.join(nmOut, pkg), { recursive: true }); for (const f of list) { const src = path.join(nm, pkg, f); if (fs.existsSync(src)) { fs.mkdirSync(path.dirname(path.join(nmOut, pkg, f)), { recursive: true }); fs.copyFileSync(src, path.join(nmOut, pkg, f)); } } };
    const noMaps = (src) => !/\.(map|d\.ts|md)$/i.test(src) || /licen[sc]e/i.test(src);
    files('@huggingface/transformers', ['package.json', 'LICENSE', 'dist/transformers.node.cjs']);
    need('@huggingface/transformers/dist/transformers.node.cjs');
    files('onnxruntime-node', ['package.json', 'README.md']);
    copy('onnxruntime-node/dist', noMaps);
    const ortBin = fs.readdirSync(need('onnxruntime-node/bin')).find(d => fs.existsSync(path.join(nm, 'onnxruntime-node', 'bin', d, 'win32', 'x64')));
    if (!ortBin) fail('onnxruntime-node 의 Windows x64 실행 파일이 없습니다.');
    copy(path.join('onnxruntime-node', 'bin', ortBin, 'win32', 'x64'));
    files('onnxruntime-common', ['package.json', 'README.md']);
    copy('onnxruntime-common/dist/cjs', noMaps);
    for (const pkg of ['sharp', '@img/sharp-win32-x64', '@img/colour', 'detect-libc', 'semver']) copy(pkg, (src) => noMaps(src) && !/[\\/]sharp[\\/](src|install)([\\/]|$)/.test(src));
}

// 4) 확장 (엔진 + 스튜디오 화면)
fs.cpSync(EXTENSION_DIR, path.join(appOut, 'extension'), { recursive: true, filter: (src) => !/[\\/](node_modules|\.git)([\\/]|$)/.test(src) });

const extVersion = JSON.parse(fs.readFileSync(path.join(EXTENSION_DIR, 'package.json'), 'utf8')).version;
const appVersion = JSON.parse(fs.readFileSync(path.join(APP_DIR, 'package.json'), 'utf8')).version;
fs.writeFileSync(path.join(target, 'BUILD-INFO.txt'), [
    `${PRODUCT} ${appVersion}`,
    META.copyright,
    `extension hyperagent-core ${extVersion}`,
    `electron ${JSON.parse(fs.readFileSync(path.join(electronDist, '..', 'package.json'), 'utf8')).version}`,
    `built ${new Date().toISOString()}`,
    '',
    `실행: ${exeName} [작업 폴더]`,
    `사용 설명서: ${MANUAL_NAME} (앱에서는 F1)`,
    '사용권: LICENSE.txt, ThirdPartyNotices.txt, LICENSE(Electron), LICENSES.chromium.html',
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

if (args.includes('--installer')) {
    try {
        const t0 = Date.now();
        const installer = require('./build-installer.cjs').buildInstaller({ appDir: APP_DIR, packageDir: target, outRoot, product: PRODUCT, version: appVersion, exeName, manualName: MANUAL_NAME, licenseText, meta: META, fast: args.includes('--fast') });
        console.log(`설치 프로그램: ${installer} (${Math.round(fs.statSync(installer).size / 1024 / 1024)}MB, ${((Date.now() - t0) / 1000).toFixed(0)}초)`);
    } catch (err) { fail(`설치 프로그램을 만들지 못했습니다: ${err.message}`); }
}
