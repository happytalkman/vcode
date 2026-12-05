/**
 * 작은 Markdown 렌더러 (의존성 없음). 작업대의 미리보기 · 도움말 탭과, 빌드할 때 사용 설명서 HTML 을 만드는 데 같이 쓴다.
 * 브라우저에서는 window.renderMarkdown, Node 에서는 module.exports.renderMarkdown.
 * 지원: 제목, 굵게 · 기울임 · 취소선, 코드, 코드 블록, 인용, 목록(한 단계), 체크 목록, 표, 구분선, http(s) 링크.
 */
(function (root) {
    /** 작은 Markdown 렌더러. 원문은 먼저 전부 이스케이프하고, 여기서 만든 태그만 넣는다. 링크는 http(s) 만 건다. */
    function renderMarkdown(source) {
        const esc = (x) => x.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
        const inline = (raw) => {
            const codes = [];
            let x = esc(raw).replace(/`([^`]+)`/g, (m, c) => { codes.push(c); return '\u0001' + (codes.length - 1) + '\u0001'; });
            x = x.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
                .replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>')
                .replace(/~~([^~]+)~~/g, '<del>$1</del>')
                .replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, '<span class="mdimg">[그림: $1]</span>')
                .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noreferrer">$1</a>');
            return x.replace(/\u0001(\d+)\u0001/g, (m, i) => '<code>' + codes[Number(i)] + '</code>');
        };
        const lines = String(source).replace(/\u0001/g, '').replace(/\r\n?/g, '\n').split('\n');
        const out = [];
        const isList = (l) => /^\s*([-*+]|\d+[.)])\s+/.test(l);
        const isBlock = (l) => /^(#{1,6}\s|```|>|\s*([-*+]|\d+[.)])\s+|(-{3,}|\*{3,}|_{3,})\s*$)/.test(l);
        const cells = (l) => l.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map(c => c.trim());
        for (let i = 0; i < lines.length; i++) {
            const line = lines[i];
            if (!line.trim()) continue;
            if (/^```/.test(line)) {
                const body = [];
                for (i++; i < lines.length && !/^```/.test(lines[i]); i++) body.push(lines[i]);
                out.push('<pre><code>' + esc(body.join('\n')) + '</code></pre>');
                continue;
            }
            const heading = /^(#{1,6})\s+(.*)$/.exec(line);
            if (heading) { out.push(`<h${heading[1].length}>${inline(heading[2].replace(/\s+#+\s*$/, ''))}</h${heading[1].length}>`); continue; }
            if (/^(-{3,}|\*{3,}|_{3,})\s*$/.test(line)) { out.push('<hr>'); continue; }
            if (line.includes('|') && i + 1 < lines.length && /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/.test(lines[i + 1])) {
                const head = cells(line);
                const rows = [];
                for (i += 2; i < lines.length && lines[i].includes('|') && lines[i].trim(); i++) rows.push(cells(lines[i]));
                i--;
                out.push('<table><thead><tr>' + head.map(c => `<th>${inline(c)}</th>`).join('') + '</tr></thead><tbody>' + rows.map(r => '<tr>' + head.map((h, k) => `<td>${inline(r[k] || '')}</td>`).join('') + '</tr>').join('') + '</tbody></table>');
                continue;
            }
            if (/^>/.test(line)) {
                const body = [];
                for (; i < lines.length && /^>/.test(lines[i]); i++) body.push(lines[i].replace(/^>\s?/, ''));
                i--;
                out.push('<blockquote>' + body.map(inline).join('<br>') + '</blockquote>');
                continue;
            }
            if (isList(line)) {
                const ordered = /^\s*\d+[.)]\s+/.test(line);
                const items = [];
                for (; i < lines.length && (isList(lines[i]) || (/^\s{2,}\S/.test(lines[i]) && items.length)); i++) {
                    if (isList(lines[i])) items.push(lines[i].replace(/^\s*([-*+]|\d+[.)])\s+/, ''));
                    else items[items.length - 1] += ' ' + lines[i].trim();
                }
                i--;
                out.push(`<${ordered ? 'ol' : 'ul'}>` + items.map(item => { const task = /^\[([ xX])\]\s+(.*)$/.exec(item); return '<li>' + (task ? (task[1] === ' ' ? '☐ ' : '☑ ') + inline(task[2]) : inline(item)) + '</li>'; }).join('') + `</${ordered ? 'ol' : 'ul'}>`);
                continue;
            }
            const para = [line];
            for (i++; i < lines.length && lines[i].trim() && !isBlock(lines[i]); i++) para.push(lines[i]);
            i--;
            out.push('<p>' + para.map(l => inline(l.trim())).join(' ') + '</p>');
        }
        return out.join('\n');
    }

    if (typeof module !== 'undefined' && module.exports) module.exports = { renderMarkdown };
    else root.renderMarkdown = renderMarkdown;
})(typeof window !== 'undefined' ? window : globalThis);
