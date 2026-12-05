/**
 * 사용 설명서(help/manual.ko.md)를 브라우저로 바로 열 수 있는 HTML 한 장으로 만든다.
 * 앱 안의 미리보기와 같은 변환기(markdown.js)를 쓴다. 배포용 패키지 · 시작 메뉴의 "사용 설명서"가 이 파일이다.
 */
const fs = require('fs');
const path = require('path');
const { renderMarkdown } = require('./markdown.js');

const escapeHtml = (value) => String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function manualHtml({ markdown, product, version, copyright, logoPng }) {
    // 제목(h1 · h2)에 id 를 붙여 왼쪽 목차를 만든다
    const toc = [];
    let n = 0;
    const body = renderMarkdown(markdown).replace(/<h([12])>([\s\S]*?)<\/h\1>/g, (all, level, inner) => {
        const id = `s${++n}`;
        if (level === '2') toc.push(`<a href="#${id}">${inner.replace(/<[^>]+>/g, '')}</a>`);
        return `<h${level} id="${id}">${inner}</h${level}>`;
    });
    const logo = logoPng ? `<img alt="" src="data:image/png;base64,${logoPng.toString('base64')}">` : '';
    return `<!DOCTYPE html>
<html lang="ko"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(product)} 사용 설명서</title>
<style>
  :root { color-scheme: light dark; --bg: #ffffff; --fg: #1c2433; --dim: #5b6780; --line: #dfe4ee; --side: #f4f6fa; --accent: #1f5fd0; --code: #eef1f7; }
  @media (prefers-color-scheme: dark) { :root { --bg: #0f172b; --fg: #d7e0ee; --dim: #8496b3; --line: #25324f; --side: #131d36; --accent: #7fb0ff; --code: #1b2743; } }
  * { box-sizing: border-box; }
  html { scroll-behavior: smooth; }
  body { margin: 0; background: var(--bg); color: var(--fg); font: 15px/1.7 "Segoe UI", "Malgun Gothic", "Apple SD Gothic Neo", sans-serif; }
  nav { position: fixed; top: 0; bottom: 0; left: 0; width: 270px; overflow: auto; background: var(--side); border-right: 1px solid var(--line); padding: 22px 18px; }
  nav .brand { display: flex; align-items: center; gap: 10px; font-weight: 600; margin-bottom: 4px; }
  nav .brand img { width: 34px; height: 34px; }
  nav .ver { color: var(--dim); font-size: 12px; margin-bottom: 16px; }
  nav a { display: block; color: var(--fg); text-decoration: none; padding: 4px 8px; border-radius: 5px; font-size: 14px; }
  nav a:hover { background: var(--line); }
  main { margin-left: 270px; padding: 34px 48px 60px; max-width: 900px; }
  h1 { font-size: 28px; margin: 0 0 12px; }
  h2 { font-size: 21px; margin: 40px 0 10px; padding-bottom: 6px; border-bottom: 1px solid var(--line); }
  h3 { font-size: 16.5px; margin: 26px 0 6px; }
  a { color: var(--accent); }
  code { background: var(--code); padding: 1px 5px; border-radius: 4px; font: 13px Consolas, "D2Coding", monospace; }
  pre { background: var(--code); padding: 12px 14px; border-radius: 6px; overflow: auto; }
  pre code { background: none; padding: 0; }
  table { border-collapse: collapse; margin: 10px 0 16px; }
  th, td { border: 1px solid var(--line); padding: 6px 11px; text-align: left; vertical-align: top; }
  th { background: var(--side); }
  blockquote { margin: 12px 0; padding: 4px 14px; border-left: 4px solid var(--accent); background: var(--side); color: var(--fg); }
  hr { border: 0; border-top: 1px solid var(--line); margin: 28px 0; }
  footer { margin-top: 48px; padding-top: 14px; border-top: 1px solid var(--line); color: var(--dim); font-size: 12.5px; }
  @media (max-width: 820px) { nav { position: static; width: auto; border-right: 0; border-bottom: 1px solid var(--line); } main { margin-left: 0; padding: 24px 20px 48px; } }
  @media print { nav { display: none; } main { margin: 0; max-width: none; padding: 0; } }
</style></head><body>
<nav><div class="brand">${logo}<span>${escapeHtml(product)}</span></div><div class="ver">사용 설명서 · 버전 ${escapeHtml(version)}</div>
${toc.join('\n')}
</nav>
<main>
${body}
<footer>${escapeHtml(product)} ${escapeHtml(version)} · ${escapeHtml(copyright || '')}</footer>
</main>
</body></html>
`;
}

/** 설명서 HTML 을 file 에 쓴다. */
function writeManual(file, { appDir, product, version, copyright }) {
    const markdown = fs.readFileSync(path.join(appDir, 'help', 'manual.ko.md'), 'utf8');
    const logoPng = require('./app-icon.cjs').makeIconPng(96);
    fs.writeFileSync(file, manualHtml({ markdown, product, version, copyright, logoPng }), 'utf8');
    return file;
}

module.exports = { manualHtml, writeManual };
