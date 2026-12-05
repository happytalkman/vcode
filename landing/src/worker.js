/**
 * egov.weaid.ai — 소개 쪽(public/)은 정적 파일로 나가고, 여기서는 설치 파일 내려받기만 처리한다.
 *
 *   /download/latest                → 최신 설치 파일로 넘긴다 (LATEST_VERSION)
 *   /download/<파일 이름>            → R2 버킷(RELEASES)의 같은 이름 파일을 내려준다 (이어받기 지원)
 *   /version.json                   → { version, installer, download, page } (소개 쪽의 버전 표시와 앱의 업데이트 확인이 쓴다)
 */
const FILE_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,120}$/;
const installerName = (version) => `HyperAgent-Studio-Setup-${version}-x64.exe`;

export default {
    async fetch(request, env) {
        const url = new URL(request.url);
        if (url.pathname === '/version.json') {
            // 앱의 "업데이트 확인"도 이 응답을 읽는다 (version 은 a.b.c, page 는 내려받기 쪽)
            const installer = installerName(env.LATEST_VERSION);
            return Response.json({ version: env.LATEST_VERSION, installer, download: `${url.origin}/download/${installer}`, page: `${url.origin}/#download` }, { headers: { 'Cache-Control': 'public, max-age=300' } });
        }
        if (url.pathname === '/download/latest') {
            return Response.redirect(`${url.origin}/download/${installerName(env.LATEST_VERSION)}`, 302);
        }
        if (url.pathname.startsWith('/download/')) {
            if (request.method !== 'GET' && request.method !== 'HEAD') return new Response('Method Not Allowed', { status: 405, headers: { Allow: 'GET, HEAD' } });
            const name = decodeURIComponent(url.pathname.slice('/download/'.length));
            if (!FILE_NAME.test(name)) return new Response('Not Found', { status: 404 });
            const object = request.method === 'HEAD'
                ? await env.RELEASES.head(name)
                : await env.RELEASES.get(name, { range: request.headers, onlyIf: request.headers });
            if (!object) return new Response('Not Found', { status: 404 });
            const headers = new Headers();
            object.writeHttpMetadata(headers);
            headers.set('ETag', object.httpEtag);
            headers.set('Accept-Ranges', 'bytes');
            headers.set('X-Content-Type-Options', 'nosniff');
            const text = name.endsWith('.txt');
            headers.set('Content-Type', text ? 'text/plain; charset=utf-8' : 'application/octet-stream');
            if (!text) headers.set('Content-Disposition', `attachment; filename="${name}"`);
            // 버전이 이름에 들어 있는 설치 파일은 바뀌지 않으므로 오래 캐시하고, 체크섬 파일은 짧게 한다
            headers.set('Cache-Control', text ? 'public, max-age=300' : 'public, max-age=86400, immutable');
            if (request.method === 'HEAD') { headers.set('Content-Length', String(object.size)); return new Response(null, { headers }); }
            if (!('body' in object) || !object.body) return new Response(null, { status: 304, headers });   // 조건부 요청이 맞아떨어짐
            if (object.range) {
                const start = object.range.offset || 0, length = object.range.length || object.size - start;
                headers.set('Content-Range', `bytes ${start}-${start + length - 1}/${object.size}`);
                headers.set('Content-Length', String(length));
                return new Response(object.body, { status: request.headers.has('range') ? 206 : 200, headers });
            }
            headers.set('Content-Length', String(object.size));
            return new Response(object.body, { headers });
        }
        return env.ASSETS.fetch(request);
    }
};
