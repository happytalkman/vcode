/**
 * 시작하기 화면: 전자정부 프로젝트를 빌드 · 실행하는 데 필요한 도구(JDK · Maven · Git)가 있는지 살펴보고
 * 안내문(Markdown)을 만든다. 도구가 없어도 앱은 쓸 수 있다 — 무엇이 되고 안 되는지 알려 주는 것이 목적이다.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');

/** `java -version` 출력에서 주 버전을 뽑는다 ("1.8.0_392" → 8, "17.0.9" → 17). 못 읽으면 0. */
function parseJavaVersion(text) {
    const m = /version "(\d+)(?:\.(\d+))?[^"]*"/.exec(String(text || '')) || /\b(?:openjdk|java)\s+(\d+)(?:\.(\d+))?/i.exec(String(text || ''));
    if (!m) return { major: 0, raw: '' };
    const first = Number(m[1]), second = Number(m[2] || 0);
    const raw = (/version "([^"]+)"/.exec(String(text)) || [])[1] || m[0];
    return { major: first === 1 ? second : first, raw };
}

/** `mvn -v` 출력에서 버전을 뽑는다 ("Apache Maven 3.9.6 (...)" → "3.9.6"). */
function parseMavenVersion(text) {
    const m = /Apache Maven (\d+\.\d+(?:\.\d+)?)/.exec(String(text || ''));
    return m ? m[1] : '';
}

/** `git --version` 출력에서 버전을 뽑는다. */
function parseGitVersion(text) {
    const m = /git version (\d+\.\d+(?:\.\d+)?)/.exec(String(text || ''));
    return m ? m[1] : '';
}

/** 명령 하나를 짧게 실행해 출력(표준 출력 + 오류 출력)을 돌려준다. 없거나 오래 걸리면 빈 문자열. */
function probe(commandLine, options = {}) {
    return new Promise((resolve) => {
        let done = false;
        const finish = (value) => { if (!done) { done = true; resolve(value); } };
        try {
            const child = cp.exec(commandLine, { timeout: options.timeout || 20000, windowsHide: true, cwd: options.cwd, env: options.env || process.env }, (err, stdout, stderr) => finish(`${stdout || ''}\n${stderr || ''}`));
            child.on('error', () => finish(''));
        } catch (e) { finish(''); }
    });
}

/**
 * 지금 환경을 살펴본다.
 * @returns {Promise<{ java: { major: number, raw: string }, maven: string, mavenSource: string, git: string }>}
 */
async function inspect(workspaceRoot, env = process.env) {
    const quoted = (value) => `"${String(value).replace(/"/g, '')}"`;
    const wrapper = workspaceRoot && ['mvnw.cmd', 'mvnw'].map(f => path.join(workspaceRoot, f)).find(f => { try { return fs.statSync(f).isFile(); } catch (e) { return false; } });
    const [javaOut, mvnOut, customOut, gitOut] = await Promise.all([
        probe('java -version', { env }),
        probe('mvn -v', { env }),
        env.HYPERAGENT_MVN ? probe(`${quoted(env.HYPERAGENT_MVN)} -v`, { env }) : Promise.resolve(''),
        probe('git --version', { env })
    ]);
    const custom = parseMavenVersion(customOut), onPath = parseMavenVersion(mvnOut);
    return {
        java: parseJavaVersion(javaOut),
        maven: custom || onPath,
        mavenSource: custom ? 'HYPERAGENT_MVN' : onPath ? 'PATH' : wrapper ? 'mvnw' : '',
        git: parseGitVersion(gitOut)
    };
}

const EXAMPLES = [
    ['처음 만들기 (빈 폴더에서도 됩니다)', '공지사항 게시판 만들어서 실행해줘'],
    ['항목을 직접 정하기', '자산관리 만들어줘. 항목은 자산명, 수량, 금액, 등록일, 사용여부'],
    ['만든 업무 고치기', '공지사항에 첨부파일, 종료일 항목 추가해줘'],
    ['일반 코딩', '이 프로젝트 구조를 설명하고, 고치면 좋을 곳 세 가지를 알려줘']
];

/** 시작하기 안내문(Markdown). env 가 없으면 아직 확인하는 중이라는 표를 그린다 (확인이 끝나면 다시 그린다). */
function buildWelcome({ product, version, env, firstRun }) {
    const ok = '✅', warn = '⚠️';
    const pending = !env;
    if (pending) env = { java: { major: 0, raw: '' }, maven: '', mavenSource: '', git: '' };
    const javaOk = env.java.major >= 17;
    const mavenOk = Boolean(env.mavenSource);
    const checking = '⏳ 확인하는 중…';
    const rows = pending ? [
        ['JDK 17 이상', checking, '전자정부 프로젝트를 컴파일 · 실행할 때 씁니다'],
        ['Maven', checking, '프로젝트에 mvnw 가 있으면 없어도 됩니다'],
        ['Git', checking, '변경 비교, 공식 샘플 · 진행 다이어그램 내려받기에 씁니다']
    ] : [
        ['JDK 17 이상', javaOk ? `${ok} ${env.java.raw}` : env.java.major ? `${warn} ${env.java.raw} (17 이상이 필요합니다)` : `${warn} 찾지 못했습니다`, '전자정부 프로젝트를 컴파일 · 실행할 때 씁니다'],
        ['Maven', env.mavenSource === 'mvnw' ? `${ok} 이 폴더의 mvnw 를 씁니다` : mavenOk ? `${ok} ${env.maven}${env.mavenSource === 'HYPERAGENT_MVN' ? ' (HYPERAGENT_MVN)' : ''}` : `${warn} 찾지 못했습니다`, '프로젝트에 mvnw 가 있으면 없어도 됩니다'],
        ['Git', env.git ? `${ok} ${env.git}` : `${warn} 찾지 못했습니다`, '변경 비교, 공식 샘플 · 진행 다이어그램 내려받기에 씁니다']
    ];
    const missing = [];
    if (!pending && !javaOk) missing.push('- **JDK 17**: [adoptium.net](https://adoptium.net) 에서 Temurin 17 을 설치하고, 설치할 때 "PATH 에 추가"를 켭니다.');
    if (!pending && !mavenOk) missing.push('- **Maven**: [maven.apache.org](https://maven.apache.org/download.cgi) 에서 받아 압축을 풀고 `bin` 폴더를 PATH 에 넣습니다. PATH 를 건드리기 어렵다면 환경 변수 `HYPERAGENT_MVN` 에 `mvn.cmd` 의 전체 경로를 적어도 됩니다.');
    if (!pending && !env.git) missing.push('- **Git**: [git-scm.com](https://git-scm.com/download/win) 에서 설치합니다.');
    const lines = [
        `# ${product} 시작하기`,
        '',
        firstRun ? '설치해 주셔서 고맙습니다. 왼쪽 스튜디오에 할 일을 말로 적으면 에이전트가 파일을 만들고 고칩니다. 결과는 이 오른쪽 편집기에서 바로 확인합니다.' : '왼쪽 스튜디오에 할 일을 말로 적으면 에이전트가 파일을 만들고 고칩니다. 결과는 이 오른쪽 편집기에서 바로 확인합니다.',
        '',
        '## 1. 준비 상태',
        '',
        '| 항목 | 상태 | 쓰이는 곳 |',
        '| --- | --- | --- |',
        ...rows.map(r => `| ${r[0]} | ${r[1]} | ${r[2]} |`),
        '',
        pending
            ? 'JDK · Maven · Git 이 준비됐는지 확인하고 있습니다. 잠시 뒤 이 표가 채워집니다. 그동안에도 아래 요청 예시는 바로 쓸 수 있습니다.'
            : missing.length
            ? '코딩 에이전트와 편집기는 지금도 쓸 수 있습니다. 다만 전자정부 프로젝트를 **빌드 · 실행**하려면 아래를 설치한 뒤 프로그램을 다시 켜세요.'
            : '전자정부 프로젝트를 만들고 빌드 · 실행할 준비가 되어 있습니다.',
        ...(missing.length ? ['', ...missing] : []),
        '',
        '## 2. 이렇게 요청해 보세요',
        '',
        '**입력창에 넣기**를 누르면 왼쪽 스튜디오의 입력창에 문장이 들어갑니다. 고칠 곳이 있으면 고친 뒤 Enter 를 누르면 실행됩니다.',
        '',
        ...EXAMPLES.flatMap(([title, prompt]) => [`**${title}**`, '', '```', prompt, '```', '']),
        '## 3. 알아 둘 것',
        '',
        '- 에이전트가 일하려면 요청 내용과 관련 파일 내용을 선택한 AI 엔진(외부 서비스)으로 보냅니다. 기밀 코드라면 스튜디오의 설정에서 사내 · 로컬 엔진으로 바꾸세요.',
        '- 에이전트가 고친 내용은 왼쪽 아래 **변경** 목록에서 실행 전과 비교하고, 마음에 들지 않으면 되돌릴 수 있습니다.',
        '- AI 가 만든 코드는 틀릴 수 있습니다. 적용하기 전에 검토하세요.',
        '- 자세한 사용법은 **F1** (도움말 → 사용 설명서)에 있습니다.',
        '',
        '---',
        '',
        `${product} ${version} · 이 화면은 도움말 → 시작하기 · 환경 점검 으로 다시 열 수 있습니다.`,
        ''
    ];
    return lines.join('\n');
}

/**
 * 진단 정보(Markdown): 문제를 알릴 때 함께 보낼 버전 · 환경 요약.
 * 폴더 경로, 사용자 이름, 파일 내용, 키는 넣지 않는다.
 */
function buildDiagnostics({ product, version, extension, versions, system, locale, packaged, env }) {
    const v = versions || {};
    const info = [
        `${product} ${version} (${packaged ? '설치판' : '개발 실행'})`,
        `hyperagent-core ${extension || '?'}`,
        `Electron ${v.electron || '?'} · Chromium ${v.chrome || '?'} · Node ${v.node || '?'}`,
        `${system || '?'} · ${locale || '?'}`,
        `JDK ${env.java.raw || '없음'} · Maven ${env.mavenSource === 'mvnw' ? '프로젝트의 mvnw' : env.maven ? `${env.maven} (${env.mavenSource})` : '없음'} · Git ${env.git || '없음'}`
    ];
    return [
        '# 진단 정보',
        '',
        '문제를 알릴 때 아래 내용을 **복사**해서 함께 보내 주세요. 폴더 경로, 파일 내용, 설정한 키는 들어 있지 않습니다.',
        '',
        '```',
        ...info,
        '```',
        '',
        '더 자세한 기록은 도움말 → 로그 파일 열기 에 있습니다. 로그에는 작업 폴더 경로가 들어 있으니 보내기 전에 확인하세요.',
        ''
    ].join('\n');
}

module.exports = { parseJavaVersion, parseMavenVersion, parseGitVersion, inspect, buildWelcome, buildDiagnostics, EXAMPLES };
