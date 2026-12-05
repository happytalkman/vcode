/**
 * Windows 설치 프로그램 만들기 (Inno Setup).  build.cjs 가 --installer 일 때 부른다.
 *
 * 저장소에 이미 설치된 Inno Setup 컴파일러(node_modules/innosetup)를 쓴다. 따로 내려받지 않는다.
 * 만들어지는 것: <out>/HyperAgent-Studio-Setup-<버전>-x64.exe
 *
 * 설치 프로그램의 동작
 *   - 관리자 권한 없이 현재 사용자용으로 설치한다 (기본 위치: %LOCALAPPDATA%\Programs\HyperAgent Studio).
 *     설치할 때 "모든 사용자용"을 고르면 관리자 권한으로 Program Files 에 설치한다.
 *   - 시작 메뉴 바로 가기, (선택) 바탕 화면 바로 가기, (선택) 폴더 우클릭 메뉴 "HyperAgent Studio 로 열기".
 *   - 제어판의 프로그램 제거에 등록된다. 제거해도 앱 데이터(~/.hyperagent/desktop)와 작업 폴더는 건드리지 않는다.
 *   - 코드 서명은 하지 않는다 → 내려받은 설치 파일은 Windows SmartScreen 경고가 뜰 수 있다.
 */
const fs = require('fs');
const path = require('path');
const cp = require('child_process');

// 설치본을 식별하는 고정 값. 바꾸면 기존 설치를 다른 프로그램으로 취급해 덮어쓰지 못한다.
const APP_ID = '{{7C0E0B5E-3D1B-4B55-9B5A-2A6E7B9D41C7}';

function findIscc(appDir) {
    if (process.env.HYPERAGENT_ISCC && fs.existsSync(process.env.HYPERAGENT_ISCC)) return process.env.HYPERAGENT_ISCC;
    for (const base of [appDir, path.join(appDir, '..')]) {
        try {
            const pkg = require.resolve('innosetup/package.json', { paths: [base] });
            const exe = path.join(path.dirname(pkg), 'bin', 'ISCC.exe');
            if (fs.existsSync(exe)) return exe;
        } catch (e) { /* 다음 후보 */ }
    }
    return '';
}

const q = (value) => String(value).replace(/"/g, '""');

function issScript({ product, version, exeName, sourceDir, outDir, baseName, iconFile, compression }) {
    return [
        '; build-installer.cjs 가 만든 파일입니다. 직접 고치지 마세요.',
        '[Setup]',
        `AppId=${APP_ID}`,
        `AppName=${product}`,
        `AppVersion=${version}`,
        `AppVerName=${product} ${version}`,
        'AppPublisher=HyperAgent',
        `DefaultDirName={autopf}\\${product}`,
        `DefaultGroupName=${product}`,
        'DisableProgramGroupPage=yes',
        'PrivilegesRequired=lowest',
        'PrivilegesRequiredOverridesAllowed=dialog',
        'ArchitecturesAllowed=x64compatible',
        'ArchitecturesInstallIn64BitMode=x64compatible',
        `OutputDir=${outDir}`,
        `OutputBaseFilename=${baseName}`,
        `SetupIconFile=${iconFile}`,
        `UninstallDisplayIcon={app}\\hyperagent-studio.ico`,
        `UninstallDisplayName=${product}`,
        `Compression=${compression}`,
        'SolidCompression=yes',
        'WizardStyle=modern',
        'CloseApplications=yes',
        'RestartApplications=no',
        'ShowLanguageDialog=auto',
        `VersionInfoVersion=${version.split('.').concat(['0', '0', '0']).slice(0, 4).join('.')}`,
        `VersionInfoProductName=${product}`,
        `VersionInfoDescription=${product} Setup`,
        '',
        '[Languages]',
        'Name: "korean"; MessagesFile: "compiler:Languages\\Korean.isl"',
        'Name: "english"; MessagesFile: "compiler:Default.isl"',
        '',
        '[CustomMessages]',
        'korean.DesktopIcon=바탕 화면에 바로 가기 만들기',
        'english.DesktopIcon=Create a desktop shortcut',
        `korean.FolderMenu=폴더 우클릭 메뉴에 "${product} 로 열기" 추가`,
        `english.FolderMenu=Add "Open with ${product}" to the folder context menu`,
        `korean.FolderMenuText=${product} 로 열기`,
        `english.FolderMenuText=Open with ${product}`,
        `korean.LaunchApp=${product} 실행`,
        `english.LaunchApp=Launch ${product}`,
        '',
        '[Tasks]',
        'Name: "desktopicon"; Description: "{cm:DesktopIcon}"',
        'Name: "foldermenu"; Description: "{cm:FolderMenu}"',
        '',
        '[Files]',
        `Source: "${q(sourceDir)}\\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs`,
        `Source: "${q(iconFile)}"; DestDir: "{app}"; DestName: "hyperagent-studio.ico"; Flags: ignoreversion`,
        '',
        '[Icons]',
        `Name: "{autoprograms}\\${product}"; Filename: "{app}\\${exeName}"; IconFilename: "{app}\\hyperagent-studio.ico"`,
        `Name: "{autodesktop}\\${product}"; Filename: "{app}\\${exeName}"; IconFilename: "{app}\\hyperagent-studio.ico"; Tasks: desktopicon`,
        '',
        '[Registry]',
        '; 폴더 · 폴더 빈 곳 우클릭 → 그 폴더를 작업 폴더로 연다',
        'Root: HKA; Subkey: "Software\\Classes\\Directory\\shell\\HyperAgentStudio"; ValueType: string; ValueName: ""; ValueData: "{cm:FolderMenuText}"; Flags: uninsdeletekey; Tasks: foldermenu',
        'Root: HKA; Subkey: "Software\\Classes\\Directory\\shell\\HyperAgentStudio"; ValueType: string; ValueName: "Icon"; ValueData: "{app}\\hyperagent-studio.ico"; Tasks: foldermenu',
        `Root: HKA; Subkey: "Software\\Classes\\Directory\\shell\\HyperAgentStudio\\command"; ValueType: string; ValueName: ""; ValueData: """{app}\\${exeName}"" ""%1"""; Tasks: foldermenu`,
        'Root: HKA; Subkey: "Software\\Classes\\Directory\\Background\\shell\\HyperAgentStudio"; ValueType: string; ValueName: ""; ValueData: "{cm:FolderMenuText}"; Flags: uninsdeletekey; Tasks: foldermenu',
        'Root: HKA; Subkey: "Software\\Classes\\Directory\\Background\\shell\\HyperAgentStudio"; ValueType: string; ValueName: "Icon"; ValueData: "{app}\\hyperagent-studio.ico"; Tasks: foldermenu',
        `Root: HKA; Subkey: "Software\\Classes\\Directory\\Background\\shell\\HyperAgentStudio\\command"; ValueType: string; ValueName: ""; ValueData: """{app}\\${exeName}"" ""%V"""; Tasks: foldermenu`,
        '',
        '[Run]',
        `Filename: "{app}\\${exeName}"; Description: "{cm:LaunchApp}"; Flags: nowait postinstall skipifsilent`,
        ''
    ].join('\r\n');
}

/**
 * @param {{ appDir: string, packageDir: string, outRoot: string, product: string, version: string, exeName: string, fast?: boolean }} options
 * @returns {string} 만들어진 설치 파일 경로
 */
function buildInstaller(options) {
    if (process.platform !== 'win32') throw new Error('설치 프로그램은 Windows 에서만 만들 수 있습니다.');
    const iscc = findIscc(options.appDir);
    if (!iscc) throw new Error('Inno Setup 컴파일러(ISCC.exe)를 찾지 못했습니다. 저장소 루트에서 npm install 을 하거나 HYPERAGENT_ISCC 에 경로를 지정하세요.');
    const { makeIconIco } = require('./app-icon.cjs');
    const workDir = path.join(options.outRoot, 'installer-work');
    fs.mkdirSync(workDir, { recursive: true });
    const iconFile = path.join(workDir, 'hyperagent-studio.ico');
    fs.writeFileSync(iconFile, makeIconIco());
    const baseName = `HyperAgent-Studio-Setup-${options.version}-x64`;
    const script = issScript({
        product: options.product, version: options.version, exeName: options.exeName,
        sourceDir: options.packageDir, outDir: options.outRoot, baseName, iconFile,
        compression: options.fast ? 'lzma2/fast' : 'lzma2/normal'
    });
    const issFile = path.join(workDir, 'installer.iss');
    fs.writeFileSync(issFile, '﻿' + script, 'utf8');          // 한글이 들어 있으므로 BOM 을 붙인다
    const output = path.join(options.outRoot, `${baseName}.exe`);
    fs.rmSync(output, { force: true });
    console.log(`설치 프로그램 만드는 중 (압축에 몇 분 걸립니다)… ${path.basename(iscc)}`);
    const res = cp.spawnSync(iscc, ['/Qp', issFile], { stdio: 'inherit' });
    if (res.status !== 0 || !fs.existsSync(output)) throw new Error(`Inno Setup 컴파일 실패 (종료 코드 ${res.status}). 스크립트: ${issFile}`);
    return output;
}

module.exports = { buildInstaller, issScript, findIscc, APP_ID };
