/**
 * Windows 설치 프로그램 만들기 (Inno Setup).  build.cjs 가 --installer 일 때 부른다.
 *
 * 저장소에 이미 설치된 Inno Setup 컴파일러(node_modules/innosetup)를 쓴다. 따로 내려받지 않는다.
 * 만들어지는 것: <out>/HyperAgent-Studio-Setup-<버전>-x64.exe
 *
 * 설치 프로그램의 구성
 *   - 마법사: 환영 → 사용권 동의 → 시작하기 전에(요구 사항 · 고지) → 설치 위치 → 추가 작업 → 설치 → 완료
 *     한국어 · 영어 (Windows 표시 언어를 따른다). 로고 그림과 아이콘은 app-icon.cjs 가 코드로 그린다.
 *   - 관리자 권한 없이 현재 사용자용으로 설치한다 (기본 위치: %LOCALAPPDATA%\Programs\HyperAgent Studio).
 *     설치할 때 "모든 사용자용"을 고르면 관리자 권한으로 Program Files 에 설치한다.
 *   - 시작 메뉴 폴더(프로그램 · 사용 설명서 · 제거), (선택) 바탕 화면 바로 가기,
 *     (선택) 폴더 우클릭 메뉴 "HyperAgent Studio 로 열기".
 *   - 설정 → 앱 에 게시자 · 버전 · 지원 주소와 함께 등록된다.
 *   - 제거할 때 설정 · 로그(~/.hyperagent/desktop)를 지울지 묻는다 (기본은 남김, 자동 제거에서는 남김).
 *     작업 폴더의 .hyperagent 는 건드리지 않는다.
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

/**
 * Inno Setup 스크립트 본문.
 * files: { icon, wizardImages[], wizardSmallImages[], licenseKo, licenseEn, infoKo, infoEn }  (모두 절대 경로)
 */
function issScript({ product, version, exeName, manualName, sourceDir, outDir, baseName, files, compression, publisher, copyright, homepage, issues, releases }) {
    const lines = [
        '; build-installer.cjs 가 만든 파일입니다. 직접 고치지 마세요.',
        '[Setup]',
        `AppId=${APP_ID}`,
        `AppName=${product}`,
        `AppVersion=${version}`,
        `AppVerName=${product} ${version}`,
        `AppPublisher=${publisher}`,
        homepage ? `AppPublisherURL=${homepage}` : '',
        issues ? `AppSupportURL=${issues}` : '',
        releases ? `AppUpdatesURL=${releases}` : '',
        copyright ? `AppCopyright=${copyright}` : '',
        `DefaultDirName={autopf}\\${product}`,
        `DefaultGroupName=${product}`,
        'DisableProgramGroupPage=yes',
        'DisableWelcomePage=no',
        'PrivilegesRequired=lowest',
        'PrivilegesRequiredOverridesAllowed=dialog',
        'ArchitecturesAllowed=x64compatible',
        'ArchitecturesInstallIn64BitMode=x64compatible',
        'MinVersion=10.0',
        `OutputDir=${outDir}`,
        `OutputBaseFilename=${baseName}`,
        `SetupIconFile=${files.icon}`,
        `WizardImageFile=${files.wizardImages.join(',')}`,
        `WizardSmallImageFile=${files.wizardSmallImages.join(',')}`,
        'UninstallDisplayIcon={app}\\hyperagent-studio.ico',
        `UninstallDisplayName=${product}`,
        `Compression=${compression}`,
        'SolidCompression=yes',
        'WizardStyle=modern',
        'CloseApplications=yes',
        'RestartApplications=no',
        'ShowLanguageDialog=auto',
        `VersionInfoVersion=${version.split('.').concat(['0', '0', '0']).slice(0, 4).join('.')}`,
        `VersionInfoProductName=${product}`,
        `VersionInfoProductTextVersion=${version}`,
        `VersionInfoCompany=${publisher}`,
        copyright ? `VersionInfoCopyright=${copyright}` : '',
        `VersionInfoDescription=${product} Setup`,
        '',
        '[Languages]',
        `Name: "korean"; MessagesFile: "compiler:Languages\\Korean.isl"; LicenseFile: "${q(files.licenseKo)}"; InfoBeforeFile: "${q(files.infoKo)}"`,
        `Name: "english"; MessagesFile: "compiler:Default.isl"; LicenseFile: "${q(files.licenseEn)}"; InfoBeforeFile: "${q(files.infoEn)}"`,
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
        'korean.OpenManual=사용 설명서 보기',
        'english.OpenManual=View the user manual (Korean)',
        'korean.ManualShortcut=사용 설명서',
        'english.ManualShortcut=User Manual',
        `korean.UninstallShortcut=${product} 제거`,
        `english.UninstallShortcut=Uninstall ${product}`,
        'korean.ShortcutGroup=바로 가기:',
        'english.ShortcutGroup=Shortcuts:',
        'korean.IntegrationGroup=탐색기 연동:',
        'english.IntegrationGroup=Explorer integration:',
        'korean.RemoveData=설정과 로그(저장한 API 키 포함)도 함께 지울까요?%n%n위치: %1%n%n작업 폴더 안의 .hyperagent 폴더(실행 기록 · 체크포인트)는 지우지 않습니다.',
        'english.RemoveData=Also delete settings and logs (including saved API keys)?%n%nLocation: %1%n%nThe .hyperagent folders inside your workspace folders (run history, checkpoints) are not deleted.',
        '',
        '[Tasks]',
        'Name: "desktopicon"; Description: "{cm:DesktopIcon}"; GroupDescription: "{cm:ShortcutGroup}"',
        'Name: "foldermenu"; Description: "{cm:FolderMenu}"; GroupDescription: "{cm:IntegrationGroup}"',
        '',
        '[Files]',
        `Source: "${q(sourceDir)}\\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs`,
        `Source: "${q(files.icon)}"; DestDir: "{app}"; DestName: "hyperagent-studio.ico"; Flags: ignoreversion`,
        '',
        '[Icons]',
        `Name: "{group}\\${product}"; Filename: "{app}\\${exeName}"; IconFilename: "{app}\\hyperagent-studio.ico"; AppUserModelID: "HyperAgent.Studio"`,
        `Name: "{group}\\{cm:ManualShortcut}"; Filename: "{app}\\${manualName}"`,
        'Name: "{group}\\{cm:UninstallShortcut}"; Filename: "{uninstallexe}"',
        `Name: "{autodesktop}\\${product}"; Filename: "{app}\\${exeName}"; IconFilename: "{app}\\hyperagent-studio.ico"; AppUserModelID: "HyperAgent.Studio"; Tasks: desktopicon`,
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
        `Filename: "{app}\\${manualName}"; Description: "{cm:OpenManual}"; Flags: nowait postinstall skipifsilent shellexec unchecked`,
        '',
        '[Code]',
        '// 제거할 때 설정 · 로그를 지울지 묻는다. 자동(무인) 제거에서는 묻지 않고 남긴다.',
        'procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);',
        'var',
        '  DataDir: String;',
        'begin',
        '  if CurUninstallStep = usPostUninstall then',
        '  begin',
        "    DataDir := ExpandConstant('{%USERPROFILE}') + '\\.hyperagent\\desktop';",
        '    if DirExists(DataDir) and (not UninstallSilent) then',
        '    begin',
        "      if MsgBox(FmtMessage(CustomMessage('RemoveData'), [DataDir]), mbConfirmation, MB_YESNO or MB_DEFBUTTON2) = IDYES then",
        '        DelTree(DataDir, True, True, True);',
        '    end;',
        '  end;',
        'end;',
        ''
    ];
    return lines.filter((line, i) => line !== '' || lines[i - 1] !== '').join('\r\n');
}

/**
 * @param {{ appDir: string, packageDir: string, outRoot: string, product: string, version: string, exeName: string, manualName: string, licenseText: string, meta?: object, fast?: boolean }} options
 * @returns {string} 만들어진 설치 파일 경로
 */
function buildInstaller(options) {
    if (process.platform !== 'win32') throw new Error('설치 프로그램은 Windows 에서만 만들 수 있습니다.');
    const iscc = findIscc(options.appDir);
    if (!iscc) throw new Error('Inno Setup 컴파일러(ISCC.exe)를 찾지 못했습니다. 저장소 루트에서 npm install 을 하거나 HYPERAGENT_ISCC 에 경로를 지정하세요.');
    const icons = require('./app-icon.cjs');
    const meta = options.meta || {};
    const workDir = path.join(options.outRoot, 'installer-work');
    fs.rmSync(workDir, { recursive: true, force: true });
    fs.mkdirSync(workDir, { recursive: true });
    const write = (name, data) => { const p = path.join(workDir, name); fs.writeFileSync(p, data); return p; };
    // 글 파일은 한글이 들어 있으므로 BOM 을 붙인 UTF-8 로 쓴다 (Inno Setup 이 그렇게 읽는다)
    const text = (name, body) => write(name, Buffer.from('﻿' + body.replace(/\r?\n/g, '\r\n'), 'utf8'));
    const legal = (name) => fs.readFileSync(path.join(options.appDir, 'legal', name), 'utf8');
    const fill = (body) => body.replace(/\{COPYRIGHT\}/g, meta.copyright || '').replace(/\{VERSION\}/g, options.version);
    const files = {
        icon: write('hyperagent-studio.ico', icons.makeIconIco()),
        wizardImages: [write('wizard-164x314.bmp', icons.makeWizardImageBmp(1)), write('wizard-328x628.bmp', icons.makeWizardImageBmp(2))],
        wizardSmallImages: [write('wizard-small-55.bmp', icons.makeWizardSmallImageBmp(1)), write('wizard-small-110.bmp', icons.makeWizardSmallImageBmp(2)), write('wizard-small-165.bmp', icons.makeWizardSmallImageBmp(3))],
        licenseKo: text('license.ko.txt', fill(legal('license-intro.ko.txt')) + options.licenseText),
        licenseEn: text('license.en.txt', fill(legal('license-intro.en.txt')) + options.licenseText),
        infoKo: text('before-install.ko.txt', fill(legal('before-install.ko.txt'))),
        infoEn: text('before-install.en.txt', fill(legal('before-install.en.txt')))
    };
    const baseName = `HyperAgent-Studio-Setup-${options.version}-x64`;
    const script = issScript({
        product: options.product, version: options.version, exeName: options.exeName, manualName: options.manualName,
        sourceDir: options.packageDir, outDir: options.outRoot, baseName, files,
        compression: options.fast ? 'lzma2/fast' : 'lzma2/max',
        publisher: meta.publisher || 'HyperAgent', copyright: meta.copyright || '', homepage: meta.homepage || '', issues: meta.issues || '', releases: meta.releases || ''
    });
    const issFile = path.join(workDir, 'installer.iss');
    fs.writeFileSync(issFile, '﻿' + script, 'utf8');
    const output = path.join(options.outRoot, `${baseName}.exe`);
    fs.rmSync(output, { force: true });
    console.log(`설치 프로그램 만드는 중 (압축에 몇 분 걸립니다)… ${path.basename(iscc)}`);
    const res = cp.spawnSync(iscc, ['/Qp', issFile], { stdio: 'inherit' });
    if (res.status !== 0 || !fs.existsSync(output)) throw new Error(`Inno Setup 컴파일 실패 (종료 코드 ${res.status}). 스크립트: ${issFile}`);
    return output;
}

module.exports = { buildInstaller, issScript, findIscc, APP_ID };
