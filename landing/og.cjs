/**
 * 공유 미리보기 그림(public/og.png, 1200×630)을 소개 쪽의 첫 화면으로 다시 만든다.
 * 실행: hyperagent-desktop 의 Electron 으로 돌린다 — `cd hyperagent-desktop && node release.cjs --share-image`
 * (릴리스를 올릴 때는 release.cjs 가 버전 표기를 고친 뒤 자동으로 돌린다.)
 */
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');

const WIDTH = 1200, HEIGHT = 630;
const page = path.join(__dirname, 'public', 'index.html');
const out = path.join(__dirname, 'public', 'og.png');
const wait = (ms) => new Promise(r => setTimeout(r, ms));

app.disableHardwareAcceleration();
// 끝나지 않는 일이 없도록: 어떤 경우에도 60초 뒤에는 실패로 끝낸다
setTimeout(() => { console.error('og: 시간 초과'); app.exit(2); }, 180000);
app.whenReady().then(async () => {
    try {
        const win = new BrowserWindow({ show: false, width: WIDTH, height: HEIGHT, webPreferences: { offscreen: true } });
        // 쪽이 스스로 주소를 고쳐 쓰면 loadFile 이 "실패"로 끝나기도 한다 — 실제로 떴는지는 아래에서 본다
        try { await win.loadFile(page); } catch (e) { /* 아래에서 확인 */ }
        await wait(1500);
        if (!(await win.webContents.executeJavaScript("Boolean(document.querySelector('.hero'))"))) throw new Error('소개 쪽을 불러오지 못했습니다');
        // 머리 줄과 스크롤 막대를 감추고, 움직이는 글자는 완성된 문장으로 바꿔 첫 화면만 찍는다
        const version = await win.webContents.executeJavaScript(`(() => {
            document.querySelectorAll('.reveal').forEach(e => e.classList.add('in'));
            const header = document.querySelector('header'); if (header) header.style.display = 'none';
            document.documentElement.style.overflow = 'hidden';
            const hero = document.querySelector('.hero'); if (hero) hero.style.paddingTop = '70px';
            const typed = document.getElementById('typed'); if (typed) typed.textContent = '공지사항 게시판 만들어서 실행해줘';
            const shown = document.querySelector('[data-version]');
            return shown ? shown.textContent.trim() : '';
        })()`);
        await wait(800);
        const image = await win.webContents.capturePage();
        const size = image.getSize();
        if (size.width !== WIDTH || size.height !== HEIGHT) throw new Error(`크기가 ${size.width}×${size.height} 입니다 (${WIDTH}×${HEIGHT} 이어야 함)`);
        const png = image.toPNG();
        if (png.length < 20000) throw new Error('그림이 비어 있는 것 같습니다');
        fs.writeFileSync(out, png);
        console.log(`og: ${path.basename(out)} ${size.width}×${size.height} ${Math.round(png.length / 1024)}KB${version ? ' (버전 ' + version + ')' : ''}`);
        app.exit(0);
    } catch (err) {
        console.error(`og: ${err && err.message}`);
        app.exit(1);
    }
});
