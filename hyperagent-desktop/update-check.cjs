/**
 * 업데이트 확인에 쓰는 순수 함수들 (네트워크 호출은 main.cjs 가 한다).
 * 먼저 배포 사이트의 version.json 을 보고, 안 되면 GitHub 릴리스 목록을 본다 (태그는 hyperagent-studio-v<버전> 형식).
 */
const TAG = /^hyperagent-studio-v(\d+)\.(\d+)\.(\d+)$/;

/** 'a.b.c' 두 개를 비교한다: a > b 면 양수. 형식이 아니면 0 으로 친다. */
function compareVersions(a, b) {
    const parts = (v) => String(v || '').split('.').map(n => parseInt(n, 10) || 0).concat([0, 0, 0]).slice(0, 3);
    const x = parts(a), y = parts(b);
    for (let i = 0; i < 3; i++) { if (x[i] !== y[i]) return x[i] - y[i]; }
    return 0;
}

/** GitHub 의 releases 응답(배열)에서 가장 높은 정식 버전을 고른다. 없으면 null. */
function pickLatest(releases) {
    let best = null;
    for (const r of Array.isArray(releases) ? releases : []) {
        if (!r || r.draft || r.prerelease) continue;
        const m = TAG.exec(String(r.tag_name || ''));
        if (!m) continue;
        const version = `${Number(m[1])}.${Number(m[2])}.${Number(m[3])}`;
        if (!best || compareVersions(version, best.version) > 0) {
            const asset = (Array.isArray(r.assets) ? r.assets : []).find(a => a && /^HyperAgent-Studio-Setup-.*\.exe$/.test(String(a.name || '')));
            best = { version, tag: r.tag_name, url: typeof r.html_url === 'string' ? r.html_url : '', installer: asset ? String(asset.name) : '' };
        }
    }
    return best;
}

/** https://github.com/<owner>/<repo>/releases → https://api.github.com/repos/<owner>/<repo>/releases?per_page=30 */
function releasesApiUrl(releasesUrl) {
    const m = /^https:\/\/github\.com\/([\w.-]+)\/([\w.-]+)\/releases\/?$/.exec(String(releasesUrl || ''));
    return m ? `https://api.github.com/repos/${m[1]}/${m[2]}/releases?per_page=30` : '';
}

/**
 * 업데이트 확인 결과를 한 가지로 정리한다.
 * status: 'newer' | 'current' | 'unknown'
 */
function evaluate(currentVersion, httpStatus, releases) {
    if (httpStatus !== 200) return { status: 'unknown', reason: httpStatus === 404 ? 'not-found' : `http-${httpStatus}` };
    const latest = pickLatest(releases);
    if (!latest) return { status: 'unknown', reason: 'no-release' };
    return compareVersions(latest.version, currentVersion) > 0 ? { status: 'newer', latest } : { status: 'current', latest };
}

/**
 * 배포 사이트의 version.json ({ version, installer?, page? }) 으로 판정한다.
 * 내려받기 쪽 주소는 version.json 과 같은 사이트의 것만 받아들이고, 없으면 사이트 첫 쪽의 #download 를 쓴다.
 */
function evaluateSite(currentVersion, httpStatus, body, siteUrl) {
    if (httpStatus !== 200) return { status: 'unknown', reason: httpStatus === 404 ? 'not-found' : `http-${httpStatus}` };
    const version = body && typeof body.version === 'string' && /^\d+\.\d+\.\d+$/.test(body.version) ? body.version : '';
    if (!version) return { status: 'unknown', reason: 'bad-response' };
    let origin = '';
    try { const u = new URL(siteUrl); if (u.protocol === 'https:' || u.hostname === '127.0.0.1' || u.hostname === 'localhost') origin = u.origin; } catch (e) { /* 주소가 올바르지 않음 */ }
    let url = origin ? `${origin}/#download` : '';
    if (origin && typeof body.page === 'string' && body.page) { try { const p = new URL(body.page, origin); if (p.origin === origin) url = p.href; } catch (e) { /* page 가 올바르지 않음 */ } }
    const latest = { version, url, installer: typeof body.installer === 'string' ? body.installer : '' };
    return compareVersions(version, currentVersion) > 0 ? { status: 'newer', latest } : { status: 'current', latest };
}

/** 버전 정보를 읽어도 되는 주소인가: https, 또는 (시험용) 이 컴퓨터의 http. */
function isAllowedUpdateUrl(value) {
    try { const u = new URL(String(value || '')); return u.protocol === 'https:' || (u.protocol === 'http:' && (u.hostname === '127.0.0.1' || u.hostname === 'localhost')); } catch (e) { return false; }
}

/**
 * 켤 때 새 버전을 알아봐도 되는가: 사용자가 끄지 않았고, 마지막으로 알아본 지 하루가 지났을 때만.
 * (시계가 뒤로 돌아가 마지막 시각이 미래로 남아 있으면 다시 알아본다.)
 */
function shouldAutoCheck(now, last, enabled, intervalMs = 24 * 60 * 60 * 1000) {
    if (enabled === false) return false;
    const at = Number(last);
    if (!(at > 0)) return true;
    return at > now || now - at >= intervalMs;
}

module.exports = { compareVersions, pickLatest, releasesApiUrl, evaluate, evaluateSite, isAllowedUpdateUrl, shouldAutoCheck };
