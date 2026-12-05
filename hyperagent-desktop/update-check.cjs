/**
 * 업데이트 확인에 쓰는 순수 함수들 (네트워크 호출은 main.cjs 가 한다).
 * 릴리스 태그는 hyperagent-studio-v<버전> 형식이다.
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

module.exports = { compareVersions, pickLatest, releasesApiUrl, evaluate };
