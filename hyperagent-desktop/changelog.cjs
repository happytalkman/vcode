/**
 * 변경 내역(help/changelog.ko.md)을 읽어 쓰는 순수 함수들.
 * 같은 파일 하나가 앱의 "새로운 기능" 화면, 올린 뒤 처음 켰을 때의 안내, 릴리스 노트의 본문이 된다.
 *
 * 형식: `## <버전> (<날짜>)` 제목 아래에 그 버전의 내용을 적는다 (최신이 위).
 */
const HEADING = /^## (\d+\.\d+\.\d+)(?: \((\d{4}-\d{2}-\d{2})\))?\s*$/;

/** 변경 내역을 버전별로 나눈다: [{ version, date, body }] (파일에 적힌 순서). */
function parse(text) {
    const entries = [];
    let current = null;
    for (const line of String(text || '').replace(/\r\n/g, '\n').split('\n')) {
        const m = HEADING.exec(line);
        if (m) { current = { version: m[1], date: m[2] || '', lines: [] }; entries.push(current); continue; }
        if (current) current.lines.push(line);
    }
    return entries.map(e => ({ version: e.version, date: e.date, body: e.lines.join('\n').trim() }));
}

/** 한 버전의 항목. 없으면 null. */
function entryFor(text, version) {
    return parse(text).find(e => e.version === version) || null;
}

const parts = (v) => String(v || '').split('.').map(n => parseInt(n, 10) || 0).concat([0, 0, 0]).slice(0, 3);
const newer = (a, b) => { const x = parts(a), y = parts(b); for (let i = 0; i < 3; i++) { if (x[i] !== y[i]) return x[i] > y[i]; } return false; };

/**
 * 켰을 때 무엇을 보여 줄지 정한다.
 *   'welcome'  이 컴퓨터에서 처음 켰다 → 시작하기 화면
 *   'whatsnew' 전에 쓰던 것보다 높은 버전으로 처음 켰다 → 새로운 기능 화면
 *   null       그대로 (같은 버전, 또는 낮은 버전으로 되돌린 경우)
 * 버전을 기록하기 전(1.0.5 이하)부터 쓰던 사람은 lastVersion 이 없다 — 이 경우도 올린 것으로 본다.
 */
function startupView(state, version) {
    const s = state || {};
    if (!s.welcomed) return 'welcome';
    if (!s.lastVersion) return 'whatsnew';
    return newer(version, s.lastVersion) ? 'whatsnew' : null;
}

/** "새로운 기능" 화면의 글(Markdown). previous 가 있으면 그 버전에서 올렸다는 말을 덧붙인다. */
function whatsNewMarkdown(text, version, previous) {
    const body = String(text || '').replace(/\r\n/g, '\n').replace(/^# .*\n+/, '');
    const lead = previous ? `**${version}** 로 올렸습니다 (이전: ${previous}). 달라진 점은 아래와 같습니다.` : `지금 쓰고 있는 버전은 **${version}** 입니다.`;
    return `# 새로운 기능\n\n${lead}\n\n${body.trim()}\n`;
}

/** 릴리스 노트(GitHub 릴리스 본문). 그 버전의 항목이 없으면 빈 문자열. */
function releaseNotes(text, version, { product = 'HyperAgent Studio', site = '', installer = '' } = {}) {
    const entry = entryFor(text, version);
    if (!entry || !entry.body) return '';
    return [
        `## ${product} ${version}`,
        '',
        '이전 버전을 쓰고 있다면 이 설치 파일을 실행하면 같은 위치에 덮어 설치됩니다. 설정과 작업 폴더는 그대로 남습니다.',
        '',
        '### 내려받기',
        '',
        ...(site ? [`로그인 없이 받으려면 **${site}** 를 이용하세요.`, ''] : []),
        '| 파일 | 설명 |',
        '| --- | --- |',
        `| \`${installer || 'HyperAgent-Studio-Setup-' + version + '-x64.exe'}\` | Windows 10 · 11 (64비트) 설치 프로그램 |`,
        '| `SHA256SUMS.txt` | 내려받은 파일 확인용 체크섬 |',
        '',
        'Windows SmartScreen 이 "알 수 없는 게시자" 경고를 띄우면 **추가 정보 → 실행** 을 누르세요 (설치 파일에 코드 서명이 없습니다).',
        '',
        entry.body,
        '',
        '사용권: Apache License 2.0.',
        ''
    ].join('\n');
}

/**
 * 소개 사이트의 "변경 내역" 구역에 넣을 HTML: 최신 버전부터 limit 개를 접는 상자로 만든다 (맨 위 것만 펼쳐 둔다).
 * upTo 를 주면 그보다 높은 버전(아직 내지 않은 것)은 싣지 않는다. render 는 Markdown → HTML 함수.
 */
function pageHtml(text, render, { limit = 6, upTo = '' } = {}) {
    const shown = parse(text).filter(e => e.body && !(upTo && newer(e.version, upTo))).slice(0, limit);
    return shown.map((e, i) => `        <details${i === 0 ? ' open' : ''}><summary><span>버전 ${e.version}</span>${e.date ? `<span class="when">${e.date}</span>` : ''}</summary><div class="log">${render(e.body).replace(/\n+/g, '')}</div></details>`).join('\n');
}

module.exports = { parse, entryFor, startupView, whatsNewMarkdown, releaseNotes, pageHtml };
