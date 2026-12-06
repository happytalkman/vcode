# egov.weaid.ai — 소개 쪽과 설치 파일 배포

HyperAgent Studio 를 소개하고 Windows 설치 프로그램을 내려받게 하는 사이트입니다. Cloudflare Workers 하나로 동작합니다.

| 경로 | 내용 |
| --- | --- |
| `public/index.html` | 소개 쪽 (한 장, 바깥 자원 없음). "변경 내역" 구역(`changelog:start` ~ `changelog:end` 사이)은 손으로 고치지 않습니다 — 릴리스할 때 `hyperagent-desktop/help/changelog.ko.md` 에서 다시 채워집니다 (`node release.cjs --changelog` 로 따로 채울 수도 있습니다) |
| `public/robots.txt` · `public/sitemap.xml` | 검색 엔진용. `sitemap.xml` 의 날짜와 `index.html` 안 구조화 데이터(JSON-LD)의 버전은 릴리스할 때 같이 바뀝니다 |
| `public/404.html` · `public/og.png` | 없는 주소 안내, 공유 미리보기 그림(1200×630) |
| `og.cjs` | 공유 미리보기 그림을 소개 쪽의 첫 화면으로 다시 만듭니다 (`cd hyperagent-desktop && node release.cjs --share-image`). 릴리스를 올릴 때는 자동으로 돌아갑니다 |
| `src/worker.js` | `/download/latest`, `/download/<파일>` (R2 에서 내려줌, 이어받기 지원), `/version.json` (앱의 "업데이트 확인"도 읽습니다) |
| `wrangler.toml` | 도메인(`egov.weaid.ai`), R2 버킷, 최신 버전(`LATEST_VERSION`) |

## 처음 한 번

```
cd landing
npx wrangler login                                        (브라우저에서 Cloudflare 계정으로 승인)
npx wrangler r2 bucket create hyperagent-studio-releases   (계정에서 R2 를 켜 두어야 합니다)
```

`weaid.ai` 영역이 같은 Cloudflare 계정에 있으면 배포할 때 `egov.weaid.ai` 의 DNS 기록과 인증서가 자동으로 만들어집니다.

## 새 버전 올리기

`hyperagent-desktop/help/changelog.ko.md` 에 새 버전 항목을 적은 뒤 `cd hyperagent-desktop && npm run release -- --publish` 가 아래 과정을 한 번에 합니다 (`--publish` 없이 돌리면 미리 보기. 릴리스 노트는 변경 내역의 그 버전 항목으로 만듭니다). 손으로 할 때는 다음과 같습니다.

```
cd hyperagent-desktop && npm run dist:installer            (dist/HyperAgent-Studio-Setup-<버전>-x64.exe)
cd ../landing
npx wrangler r2 object put hyperagent-studio-releases/HyperAgent-Studio-Setup-<버전>-x64.exe --file "../hyperagent-desktop/dist/HyperAgent-Studio-Setup-<버전>-x64.exe" --remote
npx wrangler r2 object put hyperagent-studio-releases/SHA256SUMS.txt --file ../hyperagent-desktop/dist/SHA256SUMS.txt --remote
```

그다음 `wrangler.toml` 의 `LATEST_VERSION` 을 새 버전으로 바꾸고 배포합니다.

```
npx wrangler deploy
```

## 미리 보기

```
npx wrangler dev          (http://localhost:8787 — 내려받기는 로컬 R2 흉내 버킷을 봅니다)
```

## 알아 둘 점

- 설치 파일에 코드 서명이 없어 내려받은 사람에게 SmartScreen 경고가 뜹니다. 소개 쪽에 안내가 있습니다.
- 소개 쪽의 문구는 실제 기능과 한계(`HYPERAGENT_README.md`)에 맞춰 두었습니다. 기능이 바뀌면 같이 고칩니다.
- 전자정부 표준프레임워크의 공식 제품이 아니라는 고지를 지우지 마세요.
