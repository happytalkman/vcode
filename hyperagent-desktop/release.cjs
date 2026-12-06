/**
 * HyperAgent Studio 릴리스 올리기.  node release.cjs [--build] [--notes <파일>] [--publish] [--skip-download-check]
 *
 * 릴리스 노트는 변경 내역(help/changelog.ko.md)의 이 버전 항목으로 만든다 (dist/release-notes-<버전>.md).
 * --notes 로 파일을 주면 그것을 대신 쓴다. 변경 내역에 이 버전 항목이 없으면 올리지 않는다.
 *
 * 기본은 "미리 보기"다: 무엇을 할지와 준비 상태만 보여 주고 아무것도 올리지 않는다.
 * --publish 를 붙여야 실제로 올린다 (되돌리기 어려운 작업이라 일부러 따로 켠다).
 *
 * 하는 일 (버전은 package.json 의 version):
 *   1. 설치 파일 확인 (dist/HyperAgent-Studio-Setup-<버전>-x64.exe, --build 면 먼저 만든다)
 *   2. 체크섬: dist/SHA256SUMS.txt (이 버전), dist/SHA256SUMS-site.txt (사이트에 있는 이전 버전 줄을 유지)
 *   3. GitHub 릴리스 hyperagent-studio-v<버전> 에 설치 파일 + 체크섬
 *   4. Cloudflare R2 (egov.weaid.ai 의 내려받기) 에 설치 파일 + 체크섬
 *   5. 사이트의 최신 버전(landing/wrangler.toml, index.html)과 README 의 내려받기 주소를 새 버전으로 고치고,
 *      소개 쪽의 변경 내역 구역을 다시 채우고 (--changelog 면 이것만 한다),
 *      공유 미리보기 그림(landing/public/og.png)을 새 버전으로 다시 만든다 (--share-image 면 이것만 한다)
 *   6. 사이트 배포 (wrangler deploy)
 *   7. 확인: version.json, /download/latest, 내려받은 파일의 체크섬
 *
 * 필요한 것: gh (로그인), npx wrangler (로그인). 커밋 · 푸시는 하지 않는다 — 끝난 뒤 바뀐 파일을 직접 커밋한다.
 */
const fs = require('fs');
const path = require('path');
const cp = require('child_process');
const crypto = require('crypto');

const APP_DIR = __dirname;
const ROOT = path.join(APP_DIR, '..');
const SITE = 'https://egov.weaid.ai';
const BUCKET = 'hyperagent-studio-releases';
const REPO = 'happytalkman/vcode';

const installerName = (version) => `HyperAgent-Studio-Setup-${version}-x64.exe`;
const tagName = (version) => `hyperagent-studio-v${version}`;

/** 체크섬 파일에 이 파일의 줄을 넣는다: 같은 이름의 옛 줄은 바꾸고, 다른 버전의 줄은 남긴다 (새 것이 맨 위). */
function mergeChecksums(existing, name, hash) {
    const lines = String(existing || '').split(/\r?\n/).map(l => l.trim()).filter(l => /^[0-9a-f]{64}\s+\S+$/.test(l));
    const others = lines.filter(l => l.split(/\s+/)[1] !== name);
    return [`${hash} ${name}`, ...others].join('\n') + '\n';
}

/** 문서 · 설정 안의 버전 표기(설치 파일 이름, 릴리스 태그)를 새 버전으로 바꾼다. 바뀐 곳 수도 돌려준다. */
function bumpReferences(text, from, to) {
    if (from === to) return { text, count: 0 };
    let count = 0;
    const out = String(text).split(installerName(from)).join(installerName(to)).split(tagName(from)).join(tagName(to));
    count = String(text).split(installerName(from)).length - 1 + String(text).split(tagName(from)).length - 1;
    return { text: out, count };
}

/** wrangler.toml 의 LATEST_VERSION 을 바꾼다. 못 찾으면 null. */
function setLatestVersion(toml, version) {
    const re = /^(LATEST_VERSION\s*=\s*)"(\d+\.\d+\.\d+)"/m;
    const m = re.exec(toml);
    return m ? { text: toml.replace(re, `$1"${version}"`), previous: m[2] } : null;
}

/** 소개 쪽의 버전 표시(<span data-version>…</span>)를 바꾼다. */
const LOG_START = '<!-- changelog:start -->', LOG_END = '<!-- changelog:end -->';
/** 소개 쪽의 변경 내역 구역(두 표시 사이)을 block 으로 바꾼다. 표시가 없으면 found: false. */
function setPageChangelog(html, block) {
    const a = html.indexOf(LOG_START), b = html.indexOf(LOG_END);
    if (a < 0 || b < a) return { text: html, found: false };
    return { text: `${html.slice(0, a + LOG_START.length)}\n${block}\n        ${html.slice(b)}`, found: true };
}
/** 변경 내역 파일로 소개 쪽의 변경 내역 구역을 다시 채운다 (version 까지만 싣는다). */
function refreshPageChangelog(pageFile, version) {
    const changelog = fs.readFileSync(path.join(APP_DIR, 'help', 'changelog.ko.md'), 'utf8');
    const block = require('./changelog.cjs').pageHtml(changelog, require('./markdown.js').renderMarkdown, { upTo: version });
    const res = setPageChangelog(fs.readFileSync(pageFile, 'utf8'), block);
    if (res.found) fs.writeFileSync(pageFile, res.text);
    return res.found;
}

/** sitemap.xml 의 <lastmod> 를 날짜(YYYY-MM-DD)로 바꾼다. */
function setSitemapDate(xml, date) {
    return String(xml).replace(/<lastmod>[^<]*<\/lastmod>/g, `<lastmod>${date}</lastmod>`);
}

function setPageVersion(html, version) {
    let count = 0;
    const bump = (all, a, b) => { count++; return a + version + b; };
    // 화면에 보이는 버전과, 검색 엔진용 구조화 데이터(JSON-LD)의 softwareVersion
    const text = String(html).replace(/(<span data-version>)\d+\.\d+\.\d+(<\/span>)/g, bump).replace(/("softwareVersion":")\d+\.\d+\.\d+(")/g, bump);
    return { text, count };
}

const sha256File = (file) => new Promise((resolve, reject) => { const h = crypto.createHash('sha256'); fs.createReadStream(file).on('data', d => h.update(d)).on('error', reject).on('end', () => resolve(h.digest('hex'))); });

function run(command, args, options = {}) {
    const res = cp.spawnSync([command, ...args].join(' '), { encoding: 'utf8', shell: true, ...options });
    return { ok: res.status === 0, out: `${res.stdout || ''}${res.stderr || ''}`.trim(), status: res.status };
}
/** 셸에 넘길 인자 하나를 따옴표로 감싼다. 따옴표 · 줄바꿈이 든 값은 받지 않는다 (경로와 짧은 문구만 넘긴다). */
function quote(value) {
    const text = String(value);
    if (/["\r\n`$%!]/.test(text)) throw new Error(`명령에 넣을 수 없는 문자가 있습니다: ${text}`);
    return `"${text}"`;
}

/** 공유 미리보기 그림(landing/public/og.png)을 지금의 소개 쪽으로 다시 만든다 (창 없는 Electron 으로 찍는다). */
function makeShareImage(landing) {
    try {
        const env = { ...process.env };
        delete env.ELECTRON_RUN_AS_NODE;
        const res = cp.spawnSync(require('electron'), [path.join(landing, 'og.cjs')], { encoding: 'utf8', env, timeout: 120000, windowsHide: true });
        const out = `${res.stdout || ''}${res.stderr || ''}`.trim().split('\n').filter(l => l.startsWith('og:')).pop() || `exit ${res.status}`;
        return { ok: res.status === 0, out };
    } catch (err) { return { ok: false, out: String(err && err.message) }; }
}

async function main() {
    const args = process.argv.slice(2);
    const has = (flag) => args.includes(flag);
    if (has('--changelog')) { const v = JSON.parse(fs.readFileSync(path.join(APP_DIR, 'package.json'), 'utf8')).version; const ok = refreshPageChangelog(path.join(ROOT, 'landing', 'public', 'index.html'), v); console.log(ok ? `landing/public/index.html 의 변경 내역을 ${v} 까지로 다시 채웠습니다.` : '소개 쪽에서 변경 내역 구역을 찾지 못했습니다.'); process.exitCode = ok ? 0 : 1; return; }
    if (has('--share-image')) { const res = makeShareImage(path.join(ROOT, 'landing')); console.log(res.out); process.exitCode = res.ok ? 0 : 1; return; }
    const argOf = (flag) => { const i = args.indexOf(flag); return i >= 0 ? args[i + 1] : ''; };
    const publish = has('--publish');
    const version = JSON.parse(fs.readFileSync(path.join(APP_DIR, 'package.json'), 'utf8')).version;
    const name = installerName(version), tag = tagName(version);
    const dist = path.join(APP_DIR, 'dist');
    const installer = path.join(dist, name);
    const landing = path.join(ROOT, 'landing');
    const problems = [];
    const say = (line) => console.log(line);

    say(`HyperAgent Studio ${version} — ${publish ? '릴리스 올리기' : '미리 보기 (아무것도 올리지 않습니다. 올리려면 --publish)'}`);

    // 1) 설치 파일
    if (has('--build')) {
        say('\n[1] 설치 파일 만들기');
        const res = cp.spawnSync(process.execPath, [path.join(APP_DIR, 'build.cjs'), '--installer'], { stdio: 'inherit' });
        if (res.status !== 0) { console.error('설치 파일을 만들지 못했습니다.'); process.exitCode = 1; return; }
    }
    say('\n[1] 설치 파일');
    if (!fs.existsSync(installer)) problems.push(`설치 파일이 없습니다: ${installer}  (npm run dist:installer 또는 --build)`);
    else say(`  ${name}  ${(fs.statSync(installer).size / 1024 / 1024).toFixed(1)}MB`);

    // 준비 상태
    say('\n[준비 상태]');
    const gh = run('gh', ['auth', 'status']);
    say(`  gh 로그인: ${gh.ok ? '예' : '아니오'}`);
    if (!gh.ok) problems.push('gh 에 로그인되어 있지 않습니다 (gh auth login).');
    if (gh.ok) {
        const exists = run('gh', ['release', 'view', tag, '-R', REPO, '--json', 'tagName']);
        say(`  GitHub 릴리스 ${tag}: ${exists.ok ? '이미 있음' : '없음 (새로 만듭니다)'}`);
        if (exists.ok) problems.push(`GitHub 릴리스 ${tag} 가 이미 있습니다. 버전을 올리거나 그 릴리스를 지운 뒤 다시 하세요.`);
    }
    const toml = fs.existsSync(path.join(landing, 'wrangler.toml')) ? fs.readFileSync(path.join(landing, 'wrangler.toml'), 'utf8') : '';
    const latest = toml ? setLatestVersion(toml, version) : null;
    if (!latest) problems.push('landing/wrangler.toml 에서 LATEST_VERSION 을 찾지 못했습니다.');
    else say(`  사이트의 최신 버전: ${latest.previous} → ${version}`);
    let siteSums = '';
    try { const r = await fetch(`${SITE}/download/SHA256SUMS.txt`, { signal: AbortSignal.timeout(20000) }); if (r.ok) siteSums = await r.text(); } catch (e) { /* 사이트에 아직 없음 */ }
    say(`  사이트의 체크섬 파일: ${siteSums ? siteSums.trim().split('\n').length + '줄' : '없음'}`);
    let notes = argOf('--notes');
    if (notes && !fs.existsSync(notes)) problems.push(`릴리스 노트 파일이 없습니다: ${notes}`);
    if (!notes) {
        // 변경 내역의 이 버전 항목으로 릴리스 노트를 만든다
        let changelog = '';
        try { changelog = fs.readFileSync(path.join(APP_DIR, 'help', 'changelog.ko.md'), 'utf8'); } catch (e) { /* 아래에서 알린다 */ }
        const body = require('./changelog.cjs').releaseNotes(changelog, version, { site: SITE, installer: name });
        if (!body) problems.push(`변경 내역(help/changelog.ko.md)에 ${version} 항목이 없습니다. "## ${version} (날짜)" 아래에 내용을 적거나 --notes 로 파일을 주세요.`);
        else { notes = path.join(dist, `release-notes-${version}.md`); fs.mkdirSync(dist, { recursive: true }); fs.writeFileSync(notes, body); }
        say(`  릴리스 노트: ${body ? '변경 내역의 ' + version + ' 항목 → ' + notes : '(없음)'}`);
    } else say(`  릴리스 노트: ${notes}`);

    if (problems.length) { say('\n[문제]'); for (const p of problems) say(`  - ${p}`); }
    if (!publish) {
        say('\n[올리면 하는 일]');
        say(`  gh release create ${tag} (${name}, SHA256SUMS.txt)`);
        say(`  R2 ${BUCKET}: ${name}, SHA256SUMS.txt`);
        say('  landing/wrangler.toml · landing/public/index.html · README.md · HYPERAGENT_README.md 의 버전 표기, 공유 미리보기 그림(og.png)');
        say('  wrangler deploy → version.json · /download/latest · 체크섬 확인');
        process.exitCode = problems.length ? 1 : 0;
        return;
    }
    if (problems.length) { process.exitCode = 1; return; }

    // 2) 체크섬
    say('\n[2] 체크섬');
    const hash = await sha256File(installer);
    fs.writeFileSync(path.join(dist, 'SHA256SUMS.txt'), `${hash} ${name}\n`);
    fs.writeFileSync(path.join(dist, 'SHA256SUMS-site.txt'), mergeChecksums(siteSums, name, hash));
    say(`  ${hash}`);

    const step = (title, res) => { say(`  ${res.ok ? '✓' : '✗'} ${title}`); if (!res.ok) { console.error(res.out.split('\n').slice(-12).join('\n')); throw new Error(`중단: ${title}`); } };

    // 3) GitHub 릴리스
    say('\n[3] GitHub 릴리스');
    const noteArgs = notes ? ['--notes-file', quote(notes)] : ['--notes', quote(`HyperAgent Studio ${version}. 내려받기: ${SITE}`)];
    step(`${tag}`, run('gh', ['release', 'create', tag, quote(installer), quote(path.join(dist, 'SHA256SUMS.txt')), '-R', REPO, '--target', 'main', '--title', quote(`HyperAgent Studio ${version}`), ...noteArgs]));

    // 4) R2
    say('\n[4] Cloudflare R2');
    const wrangler = (wranglerArgs) => run('npx', ['-y', 'wrangler@4', ...wranglerArgs], { cwd: landing });
    step(name, wrangler(['r2', 'object', 'put', `${BUCKET}/${name}`, '--file', quote(installer), '--content-type', 'application/octet-stream', '--remote']));
    step('SHA256SUMS.txt', wrangler(['r2', 'object', 'put', `${BUCKET}/SHA256SUMS.txt`, '--file', quote(path.join(dist, 'SHA256SUMS-site.txt')), '--content-type', quote('text/plain; charset=utf-8'), '--remote']));

    // 5) 버전 표기
    say('\n[5] 버전 표기');
    fs.writeFileSync(path.join(landing, 'wrangler.toml'), latest.text);
    const pageFile = path.join(landing, 'public', 'index.html');
    const page = setPageVersion(fs.readFileSync(pageFile, 'utf8'), version);
    fs.writeFileSync(pageFile, page.text);
    const logged = refreshPageChangelog(pageFile, version);
    const sitemapFile = path.join(landing, 'public', 'sitemap.xml');
    if (fs.existsSync(sitemapFile)) fs.writeFileSync(sitemapFile, setSitemapDate(fs.readFileSync(sitemapFile, 'utf8'), new Date().toISOString().slice(0, 10)));
    say(`  landing/wrangler.toml, landing/public/index.html (${page.count}곳${logged ? ', 변경 내역 구역' : ''})`);
    if (!logged) say('  ! 소개 쪽에서 변경 내역 구역(changelog:start / changelog:end)을 찾지 못해 그대로 두었습니다.');
    for (const doc of ['README.md', 'HYPERAGENT_README.md']) {
        const file = path.join(ROOT, doc);
        if (!fs.existsSync(file)) continue;
        const bumped = bumpReferences(fs.readFileSync(file, 'utf8'), latest.previous, version);
        if (bumped.count) fs.writeFileSync(file, bumped.text);
        say(`  ${doc} (${bumped.count}곳)`);
    }

    // 공유 미리보기 그림에도 버전이 찍혀 있다. 만들지 못해도 릴리스를 멈추지는 않는다 (이전 그림이 그대로 나간다).
    const shareImage = makeShareImage(landing);
    say(`  ${shareImage.ok ? '✓' : '!'} landing/public/og.png — ${shareImage.ok ? shareImage.out.replace(/^og:\s*/, '') : '다시 만들지 못했습니다 (' + shareImage.out + '). 나중에 node release.cjs --share-image 후 wrangler deploy 하세요.'}`);

    // 6) 사이트 배포
    say('\n[6] 사이트 배포');
    step('wrangler deploy', wrangler(['deploy']));

    // 7) 확인
    say('\n[7] 확인');
    let ok = true;
    const verify = (title, pass, detail) => { say(`  ${pass ? '✓' : '✗'} ${title}${pass ? '' : ' — ' + detail}`); if (!pass) ok = false; };
    let live = null;
    for (let i = 0; i < 12 && !(live && live.version === version); i++) {
        try { live = await (await fetch(`${SITE}/version.json?t=${Date.now()}`, { signal: AbortSignal.timeout(20000) })).json(); } catch (e) { live = null; }
        if (!(live && live.version === version)) await new Promise(r => setTimeout(r, 5000));
    }
    verify(`version.json 이 ${version}`, Boolean(live && live.version === version), JSON.stringify(live));
    try {
        const redirect = await fetch(`${SITE}/download/latest`, { redirect: 'manual', signal: AbortSignal.timeout(20000) });
        verify('/download/latest 가 새 설치 파일로 넘어간다', String(redirect.headers.get('location') || '').endsWith(`/download/${name}`), redirect.headers.get('location'));
    } catch (e) { verify('/download/latest', false, e.message); }
    if (!has('--skip-download-check')) {
        try {
            const res = await fetch(`${SITE}/download/${name}`, { signal: AbortSignal.timeout(600000) });
            const h = crypto.createHash('sha256');
            for await (const chunk of res.body) h.update(chunk);
            const got = h.digest('hex');
            verify('사이트에서 내려받은 파일의 체크섬이 같다', res.ok && got === hash, `${res.status} ${got}`);
        } catch (e) { verify('사이트에서 내려받기', false, e.message); }
    }
    say(ok ? `\n끝났습니다. ${SITE}\n바뀐 파일(landing/, README.md, HYPERAGENT_README.md)을 커밋하세요.` : '\n올리기는 끝났지만 확인에서 문제가 있습니다. 위 내용을 보세요.');
    process.exitCode = ok ? 0 : 1;
}

module.exports = { mergeChecksums, bumpReferences, setLatestVersion, setPageVersion, installerName, tagName, makeShareImage, setPageChangelog, setSitemapDate };

if (require.main === module) main().catch(err => { console.error(String(err && err.message || err)); process.exitCode = 1; });
