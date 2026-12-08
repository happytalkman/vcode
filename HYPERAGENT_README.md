# ⚡ HyperAgent IDE 2.0 — 상세 기술 아키텍처 및 전체 개발 기록 가이드

> **Zed의 속도 × Cline의 자율성 × Goose의 레시피 × Cursor의 탭 예측 × OpenCode의 터미널 에이전트**  
> 상세 제품 요구사항 정의서는 [PRD.md](./PRD.md) 및 메인 프로젝트 문서 [README.md](./README.md)를 참조하세요.

---

## 1. 시스템 모듈별 상세 아키텍처

HyperAgent IDE 2.0은 VSCodium 코어 위에서 동작하는 **`hyperagent-core`** 익스텐션과 독립 실행형 **`hyperagent-cli.cjs`** 로 구성됩니다.

### 1.1 `agentCore.js` — 자율 ReAct 루프 & 7대 유니버설 LLM 라우터
- **Zero-Key Cloud AI 기본 탑재**:
  - 별도의 API 키 없이도 실행 즉시 `https://text.pollinations.ai/openai` 게이트웨이의 코딩 모델(`openai`, `deepseek`, `deepseek-reasoning`, `mistral`)과 통신하며 OpenAI 호환 `tool_calls`를 수행합니다.
- **7대 프로바이더 통합 지원**:
  - `zero-key`, `openrouter`, `openai`, `gemini`, `anthropic`, `deepseek`, `ollama` 및 사내/로컬 커스텀 엔드포인트(`LM Studio`, `vLLM`)를 지원합니다.
- **스마트 OpenRouter 진단 & 무중단 Auto-Failover**:
  - `/api/v1/auth/key`로 키 유효성 및 일일 무료 한도(1,000회/일)를 실시간 조회합니다.
  - OpenRouter가 `HTTP 429`(`free-models-per-day-high-balance`) 또는 `HTTP 402`를 반환하면 에러로 중단하지 않고 즉시 내장 **Zero-Key Cloud AI**로 우회하여 코딩 작업을 끝까지 완수합니다.
- **13종 자율 에이전트 도구**:
  - `read_file`, `write_file`, `edit_file` (들여쓰기 무시 Fuzzy 매칭), `multi_edit_file` (원자적 다중 패치 & 실패 시 자동 롤백), `list_files`, `grep_search`, `get_diagnostics` (VS Code LSP 실시간 연동), `run_command`, `open_multi_buffer`, `delegate_subagent` (`architect`/`coder`/`reviewer`/`tester`), `mcp_memory_store`, `mcp_memory_query`, `mcp_sequential_thinking`.
- **실시간 `@Context` 멘션**:
  - `@editor`, `@problems`, `@git`, `@tree`, `@memory`, `@file:<경로>`를 파싱하여 실시간 워크스페이스 상태를 프롬프트에 자동 주입합니다.

### 1.2 `webview/index.html` & `extension.js` — 고가독성 4대 메뉴 스튜디오 UI/UX
- **CSS 레이아웃 무결성 보장**:
  - `.tab-pane { display: none !important; }` 및 `.tab-pane.active { display: flex !important; }` 구조로 4개 핵심 뷰를 명확히 분리하여 탭 겹침 현상을 원천 방지합니다.
- **4대 핵심 뷰**:
  1. **💻 AI 코딩**: 실시간 스트리밍 응답, `<think>` 추론 블록 토글, 활성 에디터 타겟 파일 바(`🎯 타겟`), 5대 빠른 작업 칩, 코드 블록 **`[📥 에디터에 적용]`** / **`[📋 복사]`**, 자율 수정 파일 **`[📂 파일 열기]`** 원클릭 배지.
  2. **⚡ 작업 서비스**: 10대 Goose 자동화 레시피 원클릭 실행, 커스텀 레시피 빌더, Zed Multi-Buffer 가상 캔버스 생성기.
  3. **⏪ 타임머신**: 에이전트 파일 수정 전 자동 캡처된 체크포인트 히스토리, **`[🔍 변경사항(Diff)]`** 비교 뷰어, **`[⏪ 이 시점으로 복원]`** 롤백.
  4. **⚙️ 엔진/MCP**: 프로바이더별 API 키/엔드포인트 저장, **`[🔌 연결 테스트]`**, MCP 서버 관리 및 추가.

### 1.3 `shadowGit.js` — 하이브리드 타임머신 엔진
- 파일 수정 직전 원본을 `.hyperagent/checkpoints/`에 0ms로 사전 백업(`recordFileBeforeEdit`)하고 `.hyperagent/checkpoints/index.json`에 영구 인덱싱하며, 백그라운드 Shadow Git 커밋과 연동하여 시각적 Diff(`getCheckpointDiff`) 및 1초 롤백(`restoreCheckpoint`)을 제공합니다.

### 1.4 `mcpHub.js` — 실제 JSON-RPC 2.0 MCP 클라이언트 & 영구 지식 그래프
- 실제 `stdio` 자식 프로세스 JSON-RPC 2.0 핸드셰이크(`initialize` → `notifications/initialized` → `tools/call`)와 `.hyperagent/memory/knowledge-graph.json` 기반의 영구 지식 그래프 메모리를 제공합니다.

### 1.5 `inlineCompletionProvider.js` — 고속 FIM 고스트 텍스트 & Next-Edit Prediction
- `CancellationToken` 디바운스 타이머(350ms)와 0ms LRU 캐시로 실시간 고스트 텍스트 자동완성을 제공하며, `predictNextEditLocation()`으로 다음 수정 지점을 예측합니다.

### 1.6 `terminalSandbox.js` — 워크스페이스 경계 검증 및 보안 샌드박스
- `validateWorkspacePath()`로 워크스페이스 외부 경로 접근(`../../`)을 차단하고, 파괴적 쉘 명령어를 정규식 가드레일로 차단합니다.

---

## 2. 그동안 진행한 전체 고도화 과정 상세 체크리스트

| 단계 | 작업 항목 | 수정/생성된 핵심 파일 | 결과 |
|:---:|---|---|:---:|
| **1** | 워크스페이스 경로 탈출 차단 및 파괴적 명령어 정규식 필터 강화 | `terminalSandbox.js` | ✅ 완료 |
| **2** | 하이브리드 0ms 파일 사전 캡처 + Git 스냅샷 타임머신 및 Diff/롤백 구현 | `shadowGit.js` | ✅ 완료 |
| **3** | 실제 JSON-RPC 2.0 `stdio` 클라이언트 및 영구 지식 그래프 메모리 구현 | `mcpHub.js` | ✅ 완료 |
| **4** | `CancellationToken` 디바운스, 0ms LRU 캐시, Next-Edit Prediction 구현 | `inlineCompletionProvider.js` | ✅ 완료 |
| **5** | Zero-Key Cloud AI + 7대 프로바이더 라우터 + 13종 도구 + 4대 서브 에이전트 구현 | `agentCore.js` | ✅ 완료 |
| **6** | 탭 겹침 버그 수정 및 고가독성 4대 메뉴 스튜디오 UI/UX 전면 재설계 | `webview/index.html`, `extension.js` | ✅ 완료 |
| **7** | 에디터 직접 AI 코딩(`Ctrl+Shift+I`), `[📥 에디터에 적용]`, `[📂 파일 열기]` 연동 | `extension.js`, `package.json` | ✅ 완료 |
| **8** | OpenRouter `/api/v1/auth/key` 정밀 진단 및 `HTTP 429` 무중단 Auto-Failover 구현 | `agentCore.js`, `extension.js`, `webview/index.html` | ✅ 완료 |
| **9** | `storage.json` No-BOM 복구, 런처 스크립트 고도화, 바탕화면 실행 아이콘 생성 | `Launch-HyperAgent-IDE.bat`, `launch-ide.bat` | ✅ 완료 |
| **10** | 9대 핵심 서브시스템 End-to-End 자동화 검증 스위트 작성 및 100% 통과 확인 | `test-hyperagent-full.cjs` | ✅ 완료 |
| **11** | 한글 PRD v2.0 및 README 전체 작성, GitHub(`happytalkman/vcode`) 커밋·푸시 | `PRD.md`, `README.md`, `HYPERAGENT_README.md` | ✅ 완료 |
| **12** | 전자정부 표준프레임워크(eGovFrame 4.x) & 253개 공통컴포넌트 AI 코딩 엔진 전면 통합 (클론·인덱싱·CRUD 9종 생성·컴포넌트 이식·행안부 시큐어코딩 감사·전용 UI 탭·10/10 테스트 통과) | `egovEngine.js`, `egovCatalogIndex.json`, `agentCore.js`, `extension.js`, `webview/index.html`, `recipes/egov-*.json` | ✅ 완료 |
| **13** | ☁️ 클라우드 네이티브 전자정부 4.x MSA & K-PaaS 14종 생성기(`egov_scaffold_msa`), 모놀리식→MSA Strangler-Fig 분리 아키텍트(`egov_monolith_to_msa`), AST/Repo-Map 코드 의존성 그래프(`analyze_code_graph`), 하이브리드 폐쇄망 무중단 자율 폴백 엔진 및 11/11 테스트 스위트 100% 통과 | `egovEngine.js`, `agentCore.js`, `extension.js`, `webview/index.html`, `recipes/egov-cloud-*.json`, `test-hyperagent-full.cjs` | ✅ 완료 |
| **14** | 🚀 헤드리스 CLI 클라우드 MSA 플래그(`--egov-msa`, `--egov-crud`, `--egov-audit`, `--egov-monolith-to-msa`, `--code-graph`), VS Code 명령 팔레트 단축키(`Ctrl+Alt+M` / `Ctrl+Alt+E`), GitHub Actions CI 자동 검증 파이프라인(`.github/workflows/hyperagent-ci.yml`) 및 12/12 테스트 스위트 100% 통과 | `bin/hyperagent-cli.js`, `package.json`, `extension.js`, `.github/workflows/hyperagent-ci.yml`, `test-hyperagent-full.cjs` | ✅ 완료 |
| **15** | 🩺 행안부 시큐어코딩 & eGovFrame 4.2 자동 치유기(`egov_auto_heal_security`), 📄 공공 SI 5대 감리 표준 산출물 자동 생성기(`egov_generate_deliverables`), ☸️ K-PaaS 클라우드 MSA 클러스터 & 공식 Helm 차트 생성기(`egov_scaffold_msa_cluster`) 추가 (총 23종 자율 도구 · 13/13 테스트 스위트 100% 통과) | `egovEngine.js`, `agentCore.js`, `extension.js`, `webview/index.html`, `bin/hyperagent-cli.js`, `test-hyperagent-full.cjs` | ✅ 완료 |
| **16** | 🧪 JUnit 5 + MockMvc + Mockito 단위·통합 테스트 & 감리 결과서 생성기(`egov_generate_msa_tests`, `--egov-test`) 및 풀스택 레퍼런스 쇼케이스(`examples/egov-cloud-msa-showcase/`, 행안부 보안감사 100/100점) 탑재 (총 24종 자율 도구 · 14/14 테스트 스위트 100% 통과) | `egovEngine.js`, `agentCore.js`, `extension.js`, `webview/index.html`, `bin/hyperagent-cli.js`, `examples/egov-cloud-msa-showcase/`, `test-hyperagent-full.cjs` | ✅ 완료 |
| **17** | 🌐 전자정부 공식 24대 GitHub 레포지토리 전 영역 생태계 레지스트리 및 멀티도메인 풀스택 Initializr (`egov_list_official_repos`, `egov_init_official_repo`, React 18 SPA + Spring Boot, AI RAG, Istio/OTel MSA, Flutter, Data Stream) 탑재 (총 26종 도구 · 15/15 테스트 스위트 100% 통과) | `egovRepoRegistry.js`, `egovEngine.js`, `agentCore.js`, `extension.js`, `webview/index.html`, `bin/hyperagent-cli.js`, `CONTRIBUTING.md`, `test-hyperagent-full.cjs` | ✅ 완료 |
| **18** | 🌐 Vercel agent-browser (`vercel-labs/agent-browser`) 오픈소스 브라우저 자동화 엔진 전면 통합 (초경량 접근성 트리 `@ref` 파서, 토큰 90% 절약, 7대 브라우저 도구, 복지포털/React E2E 자동 검증 및 CLI/UI 컨트롤러 탑재, 총 33종 자율 도구 · 16/16 테스트 스위트 100% 통과) | `agentBrowser.js`, `agentCore.js`, `extension.js`, `webview/index.html`, `bin/hyperagent-cli.js`, `recipes/egov-browser-e2e-qa.json`, `test-hyperagent-full.cjs` | ✅ 완료 |

---

## 3. 전자정부 바이브 코딩 (Spring Boot 3 · Jakarta EE · JDK 17)

한 문장으로 요청하면 공식 `egovframe-boot-sample-java-config`(부모 POM `egovframe-boot-starter-parent` 5.1.0) 기반 프로젝트에 실제로 동작하는 업무 화면을 만들고, 컴파일·점검·실행까지 이어서 처리합니다.

### 3.1 사용법

- 채팅(만들기): `공지사항 게시판 만들어서 실행해줘` / `자산관리 만들어줘. 항목은 자산명, 수량, 금액, 등록일, 사용여부`
- 채팅(고치기): `공지사항에 첨부파일, 종료일 항목 추가해줘` / `공지사항에서 조회수 빼줘`
- 명령 팔레트: `HyperAgent [전자정부 바이브 코딩]` (`Ctrl+Alt+J`)
- 준비물: JDK 17, Maven(또는 프로젝트의 `mvnw`), 첫 실행 시 공식 저장소·Maven 저장소에 닿는 네트워크. Maven 이 PATH 에 없으면 환경변수 `HYPERAGENT_MVN` 에 경로를 지정합니다.

### 3.2 동작 순서 (`egov_vibe_app`)

| 단계 | 내용 | 실패 시 |
|---|---|---|
| 프로젝트 | 워크스페이스의 Boot 프로젝트를 쓰고, 없으면 공식 샘플을 내려받아 생성 | 내려받기 실패 사유를 알리고 중단 |
| 업무 생성 | VO · Service · ServiceImpl(`EgovAbstractServiceImpl`) · `@EgovMapper` · Controller · MyBatis XML · Thymeleaf 목록/등록 화면 · REST API(`/api/v1/<업무>`) · 단위 테스트(JUnit 5 + Mockito, 프로젝트에 `spring-boot-starter-test` 가 있을 때) | 같은 업무가 이미 있으면 거부하고 `egov_modify_domain` 사용을 안내 |
| 프로젝트 반영 | DB 초기화 스크립트에 테이블 DDL, IDS 채번 행, 메시지 번들에 화면 문구, ID 채번 빈 설정 | 위치를 못 찾으면 "남은 작업"으로 안내 |
| 컴파일 | `mvn -DskipTests compile` | 오류를 파일·행 단위로 돌려주고 중단 |
| 점검 | 표준/시큐어코딩 자동 점검 규칙 | 위반 목록 표시 |
| 실행 | `run=true` 면 패키징 후 실제 애플리케이션 기동, 브라우저 열기 | 빌드·기동 오류와 로그 위치 표시 |

### 3.3 컬럼 정의 형식

`이름:타입:한글명[:길이][:required]` 를 쉼표로 나열합니다. 첫 컬럼이 PK(채번 문자열)입니다.

| 타입 | Java | 화면 입력 | 검증 |
|---|---|---|---|
| `String` | String | 텍스트 | `@Size`, required 면 `@NotBlank` |
| `text` | String | 여러 줄 | `@Size` |
| `int` / `long` | Integer / Long | 숫자 | required 면 `@NotNull` |
| `yn` | String | 예/아니오 선택 | `@Pattern([YN])` |
| `date` | String(yyyy-MM-dd) | 날짜 | `@Pattern` |

### 3.4 만든 업무 고치기 · 테스트

| 도구 | 내용 |
|---|---|
| `egov_modify_domain` | 항목 추가(`add_columns`) · 삭제(`remove_columns`) · 변경(`change_columns`). VO · 매퍼 XML · 화면 · REST API · 테스트 · DDL · 메시지 번들을 함께 다시 만듭니다. 대상은 영문명(`Board`)이나 한글명(`게시판`)으로 지정합니다. |
| `egov_list_domains` | 프로젝트에 만든 업무와 현재 항목 정의, 화면·API 주소 |
| `egov_build` | `goal` = `compile` · `package` · `test`. `test` 는 실패한 테스트와 요약을 돌려주며 `test_filter` 로 범위를 좁힙니다. |

- 업무 정의와 생성 파일의 해시는 `<프로젝트>/.hyperagent/egov-domains.json` 에 기록됩니다. 이 파일을 형상관리에 포함해야 다른 사람도 같은 업무를 고칠 수 있습니다.
- 생성 후 사람이 손으로 고친 파일이 있으면 변경을 거부하고 파일 목록을 알려줍니다. `force=true` 로 다시 요청하면 덮어쓰며, 손으로 고친 내용은 사라집니다.
- PK 컬럼은 삭제·변경할 수 없습니다. 내장 DB 는 재기동 시 스크립트로 다시 만들어지지만, 운영 DB 에는 `ALTER TABLE` 을 직접 적용해야 합니다.

REST API 는 목록(`GET`, `pageIndex`·`searchKeyword`) · 단건(`GET /{id}`, 없으면 404) · 등록(`POST`, 201) · 수정(`PUT /{id}`) · 삭제(`DELETE /{id}`, 204)이며 검증 실패는 400 과 항목별 오류를 돌려줍니다. 인증·인가는 포함하지 않으므로 공개 전 프로젝트의 보안 설정에 맞춰 보호해야 합니다.

### 3.5 관련 모듈

| 파일 | 역할 |
|---|---|
| `egovGuide.js` | 개발가이드 프롬프트, javax→jakarta 전환, 추가 점검 규칙 |
| `egovBootScaffold.js` | Boot 프로젝트 구조 탐지, 업무 CRUD · REST API · 단위 테스트 생성과 변경 |
| `egovVibeIntent.js` | 한국어 생성·변경 요청 해석 (LLM 없이도 동작하는 경로) |
| `egovEngine.js` | `createProject` · `addDomain` · `modifyDomain` · `listDomains` · `buildProject` · `vibeApp` |
| `localServerRunner.js` | Boot 프로젝트는 실제 빌드·기동, 그 외는 미리보기 서버 |
| `agentCore.js` | 도구 등록, 한도가 있는 LLM 제공자용 요청 축소 |

### 3.6 한계

- 자동 점검은 구현된 규칙만 검사하며 행안부 「소프트웨어 개발보안 가이드」 전 항목 점검을 대체하지 않습니다.
- Boot + Thymeleaf 프로젝트가 아닌 경우(4.x XML/JSP)는 기존 `egov_scaffold_crud` 골격을 생성하며, 화면·설정 연결은 직접 해야 합니다.
- 한국어 요청 해석은 사전 기반입니다. 사전에 없는 업무명·항목명은 일반 이름(`Item`, `colN`)으로 만들고 그 사실을 알립니다.
- 내장 DB 가 아닌 프로젝트는 초기화 스크립트에 추가된 DDL 을 운영 DB 에도 직접 적용해야 합니다.

---

## 4. 코딩 엔진 실시간 진행 다이어그램 (Archify)

에이전트가 일하는 동안 **요청 → 각 턴(LLM 응답) → 실행한 도구와 성공·실패 → 최종 답변**을 다이어그램으로 보여줍니다. 그림은 오픈소스 [Archify](https://github.com/tt-a1i/archify) (Apache-2.0)로 그립니다.

### 4.1 보는 방법

VS Code 안에서 바로 봅니다. 서버나 외부 브라우저가 필요 없고, 기록이 바뀔 때마다 확장이 화면으로 밀어 줍니다.

| 위치 | 설명 |
|---|---|
| 사이드바 **📊 진행** 탭 | 상태 · 현재 하는 일 · 경과 시간, 턴/도구 호출/실패/변경 파일 수, 작업 목록, 턴별 도구 호출과 성공·실패·소요 시간, 변경한 파일(누르면 에디터에서 열림), 축소한 Archify 그림. |
| 채팅 탭 입력창 위 한 줄 | 실행 중인 턴과 지금 하는 일. 누르면 진행 탭으로 갑니다. |
| 에디터 패널 (`Ctrl+Alt+D`, 사이드바 제목줄 버튼, 진행 탭의 그림) | Archify 그림을 크게 엽니다. 진행에 맞춰 다시 그립니다. |
| 상태 표시줄 | 현재 턴과 실패 수. 누르면 사이드바의 진행 탭을 엽니다. |
| 외부 브라우저 | 명령 `HyperAgent [진행 다이어그램]: 외부 브라우저에서 열기` 또는 `http://localhost:<포트>/engine-diagram` (미리보기 서버 필요, 1초마다 상태 확인). |
| 에이전트 도구 `engine_diagram` | 현재(또는 마지막) 실행을 `.hyperagent/engine-diagram/<flow\|timeline>.html` 파일로 저장합니다. |

그림은 두 가지입니다.

- **흐름도** (`flow`): 최근 턴과 도구 호출의 흐름, 진행 상태 · 작업 목록 · 변경한 파일. 턴이 많아지면 앞쪽 턴은 한 칸으로 묶습니다.
- **소요 시간** (`timeline`): LLM 응답과 도구 호출이 각각 얼마나 걸렸는지.

사이드바의 목록 화면은 Archify 없이 그리므로 내려받기 전이나 오프라인에서도 그대로 동작합니다. Archify 그림은 진행 탭이나 패널이 보일 때만 그립니다.

진행 탭에서 할 수 있는 것:

- **중지**: 실행 중이면 상태 카드의 `⏹ 중지` 로 바로 멈춥니다.
- **도구 호출 상세**: 턴 목록의 도구를 누르면 인자와 결과 앞부분(800자)을 펼쳐 봅니다. 실패한 호출은 오류 메시지가 보입니다.
- **토큰**: 실행 전체와 턴별 입력/출력 토큰 (LLM 제공자가 사용량을 돌려줄 때).
- **실행 기록**: 끝난 실행이 목록에 남습니다. 누르면 그 실행의 턴 · 작업 목록 · 파일 · 그림을 다시 봅니다. 새 실행이 진행 중이어도 보던 화면은 그대로이고, `실시간으로 돌아가기` 로 돌아옵니다.
- **엔진 분석**: 저장된 실행 전체의 성공률, 평균 시간 · 턴, 도구 실패율, 자주 실패하는 도구, 느린 도구(2회 이상 호출된 것의 평균), 많이 쓴 도구, 여러 실행에서 고친 파일, 토큰 합계.

### 4.1.1 실행 기록 저장

- 끝난 실행을 작업 폴더의 `.hyperagent/runs/` 에 JSON 으로 남깁니다 (최근 60건, 넘으면 오래된 것부터 삭제). 버전 관리에 넣지 않으려면 `.hyperagent/` 를 `.gitignore` 에 추가하세요.
- **남기는 것**: 요청문(400자까지), 턴 · 도구 이름 · 대상(경로나 명령 한 조각) · 성공 여부 · 시간, 실패한 호출의 오류 메시지 앞부분, 작업 목록, 변경한 파일 경로, 토큰 수.
- **남기지 않는 것**: 도구 인자 전체와 도구 결과(파일 내용, 명령 출력). 그래서 지난 실행의 도구 상세에는 오류 메시지만 나옵니다.
- 키처럼 보이는 문자열(`sk-…`, `Bearer …`, `password=…` 등 흔한 형태)은 `[가림]` 으로 바꿔 저장합니다. 흔한 형태만 막는 안전장치이며 모든 비밀 값을 찾아내지는 못합니다.
- `HYPERAGENT_RUN_HISTORY=0` 이면 저장하지 않습니다. 진행 탭의 `기록 지우기` 는 확인을 받은 뒤 모두 삭제합니다.

### 4.1.2 기록에서 배우기 · 다시 실행 · 보고서

- **교훈**: 최근 실행 20개에서 반복되는 문제(자주 실패하는 도구, 같은 호출 반복, 턴 한도 도달)를 최대 3개 뽑아 진행 탭에 보여주고, 다음 실행의 시스템 프롬프트 끝에 덧붙입니다. 프롬프트에는 도구 이름과 횟수만 들어가고 도구 출력 내용은 들어가지 않습니다(프롬프트 주입 방지). `agent.useRunLessons = false` 로 끌 수 있습니다.
- **`engine_insights` 도구**: 에이전트가 작업 폴더의 실행 통계(성공률, 자주 실패하는 도구, 교훈)를 직접 읽습니다.
- **↻ 이 요청 다시**: 지난 실행의 요청문을 입력창에 채웁니다. 저장된 요청문은 길이가 잘리고 비밀로 보이는 문자열이 가려져 있을 수 있으며, 그런 경우 화면에 표시합니다.
- **📄 보고서 저장**: 선택한 실행을 Markdown 으로 `.hyperagent/reports/run-YYYYMMDD-HHMMSS.md` 에 저장하고 편집기에서 엽니다.

### 4.2 Archify 를 가져오는 방식

- Archify 는 이 저장소에 포함하지 않습니다. 다이어그램을 처음 그릴 때 `git` 으로 **고정한 커밋**(`archifyBridge.js` 의 `ARCHIFY_COMMIT`, v3.3.4)의 `archify/` 폴더만 `~/.hyperagent/vendor/archify` 에 받습니다 (약 40MB, `git` 과 네트워크 필요).
- 받은 코드는 이 PC 에서 Node 로 **실행**됩니다. 받은 커밋이 고정한 커밋과 다르면 쓰지 않습니다. 버전을 올릴 때는 `ARCHIFY_COMMIT` 을 바꾸고 내용을 확인하세요.
- 받을 수 없거나 그리기에 실패하면 같은 내용을 **내장 화면(표)** 으로 보여주며, 화면에 그 이유를 표시합니다.

| 환경 변수 | 뜻 |
|---|---|
| `HYPERAGENT_ARCHIFY_DIR` | 설치 위치를 바꿉니다. |
| `HYPERAGENT_ARCHIFY_OFFLINE=1` | 내려받지 않습니다 (이미 받은 것이 있으면 그것을 쓰고, 없으면 내장 화면). |

### 4.3 관련 모듈

| 모듈 | 역할 |
|---|---|
| `engineTrace.js` | 실행 기록(턴 · 도구 · 작업 목록 · 변경 파일)과 Archify 명세(workflow · waterfall) 변환 |
| `archifyBridge.js` | Archify 내려받기(커밋 고정) · 렌더링 · 결과 캐시 |
| `engineDiagram.js` | 다이어그램 렌더링, 내장 화면, 자동으로 새로 고치는 페이지 |
| `engineHistory.js` | 끝난 실행 저장 · 목록 · 다시 읽기, 여러 실행에 걸친 통계, 비밀 값 가림 |
| `engineDiagramChannel.js` | 사이드바 · 에디터 패널로 상태를 밀어 주고, 그림 · 기록 · 도구 상세 요청에 답하는 통로 |
| `webview/index.html` · `extension.js` | 사이드바 진행 탭, 에디터 패널, 명령, 상태 표시줄 |
| `localServerRunner.js` | `/engine-diagram`, `/engine-diagram/frame`, `/api/v1/engine-diagram/state` |

### 4.4 한계

- 진행 중인 실행은 메모리에만 있고, 끝나야 디스크에 남습니다. 에디터가 실행 도중에 꺼지면 그 실행은 기록되지 않습니다.
- 토큰 수는 LLM 제공자가 응답에 사용량을 넣어 줄 때만 집계됩니다. 비용(금액)은 계산하지 않습니다.
- 엔진 분석은 저장된 실행(최근 60건)만 대상으로 하며, 실행 수가 적으면 비율이 크게 흔들립니다.
- 서브 에이전트 안쪽의 턴은 따로 그리지 않고, 호출한 도구 한 건으로 보입니다.
- 그림은 진행이 바뀔 때마다 통째로 다시 그리므로(1회 1~2초) 도구가 매우 빠르게 이어지면 중간 단계는 건너뛰고 최신 상태만 보입니다.

---

## 5. HyperAgent Studio — 독립 실행 데스크톱 앱 (Electron)

VS Code 없이 실행되는 앱입니다. 한 창의 왼쪽은 스튜디오(기존 사이드바 화면), 오른쪽은 작업대(파일 탐색기 + Monaco 편집기)이고, 진행 다이어그램 같은 패널은 편집기 영역의 탭으로 열립니다. 에이전트가 고친 파일도 앱 안의 편집기에서 열립니다.

> **내려받기**: [HyperAgent-Studio-Setup-1.0.17-x64.exe](https://egov.weaid.ai/download/HyperAgent-Studio-Setup-1.0.17-x64.exe) (Windows 10 · 11, 64비트) · [소개 쪽](https://egov.weaid.ai) · [체크섬](https://egov.weaid.ai/download/SHA256SUMS.txt) · [사용 설명서](./hyperagent-desktop/help/manual.ko.md)
> 로그인 없이 받을 수 있습니다. 소개 쪽과 내려받기는 Cloudflare 에 올려 두었고, 올리는 방법은 [landing/README.md](./landing/README.md) 에 있습니다.
### 실행

```
Launch-HyperAgent-Desktop.bat [작업 폴더]        (Windows, 저장소 루트)
cd hyperagent-desktop && npm install && npm start -- [작업 폴더]
```

작업 폴더를 주지 않으면 마지막에 연 폴더를, 그것도 없으면 폴더 선택 창을 띄웁니다. Electron 은 저장소 루트에 설치된 것을 씁니다 (`HYPERAGENT_ELECTRON` 으로 실행 파일을 지정할 수 있음).

### 배포용 패키지

```
cd hyperagent-desktop && npm run dist            (-- --zip 을 붙이면 압축 파일도 만듦, -- --out <폴더> 로 위치 지정)
```

`hyperagent-desktop/dist/HyperAgent Studio-<platform>-<arch>/` 에 저장소와 Node 없이 실행되는 폴더(약 290MB)를 만듭니다. 안의 `HyperAgent Studio.exe [작업 폴더]` 를 실행하면 됩니다. 추가 도구를 내려받지 않고, 저장소에 설치된 Electron 실행 환경에 앱 · Monaco · 확장(`resources/app/extension`)을 넣는 방식입니다.

- Windows 에서는 실행 파일의 아이콘과 버전 정보를 앱 것으로 바꿉니다(저장소의 `rcedit` 사용). 코드 서명은 없습니다. macOS(.app)는 지원하지 않습니다.
- 패키지의 앱 데이터는 사용자 홈의 `.hyperagent/desktop` 에 저장됩니다.
- 진행 다이어그램(Archify)은 패키지에 넣지 않으며, 처음 쓸 때 4.2절의 방식대로 내려받습니다(Git 과 네트워크 필요).
- 패키지 점검: `HYPERAGENT_DESKTOP_EXE` 에 실행 파일 경로를 주고 `npm run test:app` 을 돌리면 같은 시험을 패키지에 대해 실행합니다.

### Windows 설치 프로그램

```
cd hyperagent-desktop && npm run dist:installer      (-- --fast 를 붙이면 빠르게 압축, 파일은 조금 커짐)
```

`hyperagent-desktop/dist/HyperAgent-Studio-Setup-<버전>-x64.exe` 를 만듭니다. 저장소에 이미 설치된 Inno Setup 컴파일러(`node_modules/innosetup`)와 `rcedit` 를 쓰므로 따로 내려받는 것이 없습니다.

| 항목 | 동작 |
| --- | --- |
| 마법사 | 환영 → 사용권 동의(한국어 요약 + Apache 2.0 원문) → 시작하기 전에(요구 사항 · AI 사용 고지) → 설치 위치 → 추가 작업 → 설치 → 완료 |
| 설치 위치 | 기본은 관리자 권한 없이 현재 사용자용(`%LOCALAPPDATA%\Programs\HyperAgent Studio`). 설치할 때 "모든 사용자용"을 고르면 관리자 권한으로 Program Files 에 설치 |
| 바로 가기 | 시작 메뉴 폴더(프로그램 · 사용 설명서 · 제거), 바탕 화면(선택) |
| 폴더 우클릭 메뉴 | (선택) 폴더나 폴더 빈 곳에서 "HyperAgent Studio 로 열기" → 그 폴더를 작업 폴더로 엽니다 |
| 언어 | 한국어 · 영어 (Windows 표시 언어를 따름) |
| 등록 정보 | 설정 → 앱 에 게시자 · 버전 · 지원 주소와 함께 등록. 설치 파일과 실행 파일에 제품 이름 · 버전 · 저작권 정보가 들어 있습니다 |
| 제거 | 설정 → 앱 또는 시작 메뉴의 제거. 설정 · 로그(`~/.hyperagent/desktop`)를 지울지 묻습니다(기본은 남김, 자동 제거에서는 남김). 작업 폴더의 `.hyperagent` 는 건드리지 않습니다 |
| 업데이트 | 새 버전 설치 파일을 실행하면 같은 위치에 덮어씁니다. 자동으로 설치하지는 않습니다 (켤 때 하루에 한 번 새 버전이 있는지 알려 주고, 도움말 → 업데이트 확인 으로 바로 확인할 수 있습니다) |
| 자동 설치 | `Setup.exe /VERYSILENT /SUPPRESSMSGBOXES /CURRENTUSER [/DIR="경로"] [/TASKS="desktopicon,foldermenu"]` |

코드 서명은 하지 않습니다. 그래서 인터넷에서 내려받은 설치 파일은 Windows SmartScreen 이 "알 수 없는 게시자" 경고를 띄울 수 있습니다.

게시자 · 저작권 표시 · 주소는 `hyperagent-desktop/package.json` 의 `hyperagent` · `homepage` · `bugs` 항목에서 가져옵니다. 마법사의 그림과 아이콘은 `app-icon.cjs` 가 코드로 그리고, 사용권 · 안내 글은 `hyperagent-desktop/legal/` 에 있습니다.

### 도움말 · 정보 · 사용권

| 메뉴 (도움말) | 동작 |
| --- | --- |
| 시작하기 · 환경 점검 | JDK 17 · Maven(또는 프로젝트의 `mvnw`, `HYPERAGENT_MVN`) · Git 이 있는지 살펴보고, 없는 것의 설치 방법과 바로 써 볼 요청 문장을 탭으로 보여 줍니다. 이 컴퓨터에서 처음 켰을 때 한 번 자동으로 열립니다. 요청 문장에는 **입력창에 넣기** 단추가 있어 왼쪽 스튜디오의 입력창에 바로 넣을 수 있고(실행은 Enter), 모든 코드 블록에는 복사 단추가 있습니다 |
| 사용 설명서 (F1) | `help/manual.ko.md` 를 편집기 영역의 탭으로 엽니다. 설치본의 시작 메뉴 "사용 설명서"는 같은 내용을 한 장짜리 HTML(`Manual.html`)로 만든 것입니다 |
| 새로운 기능 (변경 내역) | `help/changelog.ko.md` 를 탭으로 엽니다. 더 높은 버전으로 올린 뒤 처음 켜면 한 번 저절로 열립니다 (처음 설치했을 때는 시작하기 화면만 열립니다) |
| 오픈 소스 라이선스 | 사용권 전문(Apache 2.0)과 포함된 오픈 소스 고지를 읽기 전용 문서로 엽니다 |
| 업데이트 확인 | 배포 사이트의 버전 정보(`https://egov.weaid.ai/version.json`)를 읽어 새 버전이 있는지 알려 주고, 있으면 내려받기 쪽을 엽니다. 보내는 정보는 없습니다. 같은 확인을 프로그램을 켤 때도 하루에 한 번 하며, 이때는 새 버전이 있을 때만 왼쪽 아래 알림으로 알립니다 (누르면 이 창이 열립니다). "시작할 때 새 버전 확인" 항목으로 끌 수 있습니다. 사이트에서 알 수 없으면 GitHub 릴리스 목록을 봅니다. 주소는 `package.json` 의 `hyperagent.updateUrl` (시험할 때는 `HYPERAGENT_UPDATE_URL`) |
| 홈페이지 · 내려받기 / 문제 신고 | 배포 사이트와 GitHub 이슈 쪽을 브라우저로 엽니다 |
| 진단 정보 (문제 신고용) | 앱 · 엔진 · Electron 버전, 운영체제, JDK · Maven · Git 버전을 복사 단추가 달린 탭으로 보여 줍니다. 폴더 경로 · 파일 내용 · 키는 넣지 않습니다 |
| 로그 파일 열기 / 앱 데이터 폴더 열기 | `~/.hyperagent/desktop/desktop.log` 와 그 폴더. 직전 실행의 로그는 `desktop.log.1` 로 남습니다 |
| HyperAgent Studio 정보 | 로고 · 버전 · 엔진 / Electron / Chromium / Node 버전 · 저작권. "버전 정보 복사"로 문제 신고에 붙일 수 있습니다 |

### 실행 중일 때 다시 실행 · 창 상태

- 앱은 한 번에 하나만 실행됩니다. 이미 켜져 있을 때 다시 실행하면(바로 가기, 폴더 우클릭 메뉴) 켜져 있는 창이 앞으로 나오고, 다른 폴더를 넘겼으면 그 폴더로 바꿀지 묻습니다.
- 폴더를 바꿀 때(폴더 열기 · 최근 폴더 · 위의 경우) 저장하지 않은 편집이 있으면 저장할지 먼저 묻습니다.
- 창의 크기 · 위치 · 최대화 여부를 기억합니다. 저장한 자리가 지금 연결된 화면 밖이면 기본 크기로 뜹니다.

### 릴리스 올리기

```
cd hyperagent-desktop
npm test && npm run test:app            (점검)
npm run dist:installer                  (dist/HyperAgent-Studio-Setup-<버전>-x64.exe)
npm run release                         (미리 보기: 준비 상태와 할 일만 보여 주고 아무것도 올리지 않음)
npm run release -- --publish            (GitHub 릴리스 + egov.weaid.ai 에 올리고 배포 · 확인까지)
```

릴리스하기 전에 `help/changelog.ko.md` 맨 위에 `## <버전> (<날짜>)` 항목을 적습니다. 이 항목이 앱의 "새로운 기능" 화면, 소개 사이트의 "변경 내역" 구역, 릴리스 노트의 본문이 됩니다 (없으면 올리지 않습니다. 다른 글을 쓰려면 `--notes <파일>`). `release.cjs` 가 체크섬 만들기, GitHub 릴리스, R2 업로드, 사이트 · README 의 버전 표기 고치기, 공유 미리보기 그림(`landing/public/og.png`) 다시 만들기, 사이트 배포, 내려받은 파일의 체크섬 확인을 차례로 합니다. 같은 버전의 릴리스가 이미 있으면 올리지 않습니다. 커밋 · 푸시는 하지 않으므로 끝난 뒤 바뀐 파일을 커밋합니다. 아래는 같은 일을 손으로 할 때의 명령입니다.

```
gh release create hyperagent-studio-v<버전> "dist/HyperAgent-Studio-Setup-<버전>-x64.exe" dist/SHA256SUMS.txt --title "HyperAgent Studio <버전>" --notes-file <릴리스 노트>
```

버전은 `hyperagent-desktop/package.json` 의 `version` 입니다. 이어서 설치 파일을 egov.weaid.ai 에도 올리고([landing/README.md](./landing/README.md)), 이 문서와 `README.md` 의 내려받기 주소를 새 버전으로 바꿉니다.
### 구조 — 확장 코드를 그대로 쓴다

엔진과 화면은 `hyperagent-data/extensions/hyperagent-core` 의 코드를 고치지 않고 그대로 구동합니다. 그래서 VS Code 확장도 계속 동작하고, 기능을 한 번만 구현하면 양쪽에 반영됩니다.

| 파일 (`hyperagent-desktop/`) | 역할 |
| --- | --- |
| `vscode-shim.cjs` | `require('vscode')` 를 대신하는 얇은 대역. 확장이 쓰는 API(창 · 작업 폴더 · 명령 · 웹뷰 · 상태 표시줄 등)를 앱의 화면 동작으로 옮긴다. 구현하지 않은 API 는 아무 일도 하지 않고 로그에 한 번 남긴다 |
| `main.cjs` | Electron 메인 프로세스. 창 구성, 확장 구동, 파일 읽기 · 쓰기(작업 폴더 안으로 제한), 패널 뷰, 메뉴(확장의 명령 · 단축키) |
| `preload-webview.cjs` | 스튜디오 · 패널 화면에 `acquireVsCodeApi()` 를 제공 (웹뷰 HTML 을 고치지 않고 사용) |
| `workbench.html`, `preload-shell.cjs` | 작업대: 파일 탐색기, 탭, Monaco 편집기, 상태 표시줄, 알림, 입력 · 선택 창, 출력 창 |
| `workspace-files.cjs` | 파일 나열 · 글롭 · 내용 검색 (빠른 열기, 파일에서 찾기, `workspace.findFiles`) |
| `run-checkpoint.cjs` | 확장이 남긴 에이전트 실행 체크포인트(`.hyperagent/checkpoints`)를 읽어 "이번 실행 전" 내용과 바뀐 파일을 구한다 (읽기 전용, 형식을 바꾸지 않음) |
| `app-icon.cjs` | 창 · 작업 표시줄 아이콘(PNG), 실행 파일 아이콘(.ico), 설치 마법사 그림(BMP)을 코드로 그린다 |
| `markdown.js` · `manual-html.cjs` | Markdown 변환기(미리보기 · 도움말 탭 공용)와, 사용 설명서를 한 장짜리 HTML 로 만드는 빌드 도구 |
| `env-check.cjs` | 시작하기 화면: 도구 버전 읽기(`java -version` · `mvn -v` · `git --version`)와 안내문 만들기 |
| `changelog.cjs` | 변경 내역 나누기, 릴리스 노트 만들기, 켰을 때 보여 줄 화면(시작하기 / 새로운 기능) 정하기 |
| `update-check.cjs` | 업데이트 확인의 버전 비교 · 릴리스 고르기 (네트워크 호출은 `main.cjs`) |
| `help/` · `legal/` | 사용 설명서(`manual.ko.md`), 포함된 오픈 소스 고지, 설치 마법사의 사용권 · 안내 글 |
| `build.cjs` | 배포용 패키지 만들기 (`npm run dist`) |
| `build-installer.cjs` | Windows 설치 프로그램 만들기 (`npm run dist:installer`, Inno Setup 스크립트 생성 · 컴파일) |
| `launch.cjs` | 실행기 (`ELECTRON_RUN_AS_NODE` 를 지우고 Electron 을 앱으로 띄운다) |
| `test-desktop.cjs` | 점검. `npm test` = 대역 + 실제 확장 구동(일반 Node), `npm run test:app` = 실제 앱을 띄워 화면까지. 가짜 LLM 서버(OpenAI 호환)로 에이전트 실행 전체(요청 → 도구가 파일 수정 → 편집기 · 변경 목록 · 실행 기록 반영)도 확인한다 |

### 작업대 기능

| 기능 | 사용법 |
| --- | --- |
| 파일 빠르게 열기 | `Ctrl+P` — 이름 일부로 찾기 |
| 파일에서 찾기 | `Ctrl+Shift+F` 또는 탐색기 위 검색 칸 — 결과를 누르면 그 줄로 이동 |
| 변경 비교 | `Ctrl+Alt+C` 또는 탭 줄의 "⇄ 변경 비교" — 바뀌기 전 내용과 현재를 나란히 봅니다. 기준은 차례로 ① 이번 세션에서 바깥이 바꾸기 전 내용(열어 둔 파일), ② 가장 최근 에이전트 실행 전 내용(체크포인트), ③ Git HEAD 입니다. 바깥에서 바뀐 탭에는 Δ 표시가 붙습니다 |
| 변경된 파일 | 탐색기 아래 목록 — Git 상태(M 수정 · U 새 파일 · A 추가 · D 삭제), 가장 최근 에이전트 실행이 바꾼 파일(체크포인트 기준이라 Git 저장소가 아니어도 나옵니다), 열어 둔 파일 중 이번 세션에서 바깥이 바꾼 것을 함께 보여줍니다. 누르면 변경 비교가 열리고, ↩ 로 파일 하나를 되돌립니다(세션에서 바뀌기 전으로 / 이번 에이전트 실행 전으로 / Git HEAD 로 / 새 파일은 휴지통으로). 체크포인트는 Act 모드 실행에서만 만들어지고, 가장 최근 실행 하나만 기준으로 씁니다 |
| 실시간 갱신 · 따라가기 | 작업 폴더를 감시해 탐색기와 변경 목록을 바로 갱신합니다. 에이전트 실행 중에는 상태 표시줄에 "● 에이전트 실행 중"이 뜨고, 에이전트가 바꾼 파일을 편집기가 자동으로 엽니다(상태 표시줄 "따라가기: 켬/끔"). 한 번에 4개 이상 바뀌면(빌드 · 생성기) 따라가지 않습니다. 실행이 끝나면 바뀐 파일 수를 알려줍니다 |
| 최근 폴더 | 파일 → 최근 폴더 에서 이전 작업 폴더로 전환 |
| 탐색기 파일 작업 | 오른쪽 클릭 — 새 파일, 새 폴더, 이름 바꾸기, 삭제(휴지통), 파일 탐색기에서 보기, 경로 복사 |
| 세션 복원 | 작업 폴더별로 열어 둔 탭과 펼친 폴더를 기억해 다음 실행 때 되살립니다 |
| 미저장 보호 | 저장하지 않은 파일이 있으면 창을 닫을 때 묻습니다(모두 저장 후 닫기 / 저장하지 않고 닫기 / 취소). 모두 저장은 `Ctrl+K S` |
| 문제(진단) | 열린 파일의 문법 오류를 상태 표시줄(⛔ · ⚠)에 보여주고, 에이전트의 진단 도구(`get_diagnostics`, 편집 후 자가 검증)에 전달합니다 |
| AI 인라인 완성 | 입력을 멈추면 확장의 인라인 완성 제공자가 제안을 흐리게 보여줍니다(Tab 으로 수락). 상태 표시줄의 "AI 완성: 켬/끔" 으로 전환. 켜져 있으면 입력 중 LLM 을 호출합니다 |
| 셸 세션 | ``Ctrl+` `` — 출력 창의 입력 칸에서 명령을 보냅니다. 한 번 띄운 셸(Windows 는 cmd, 그 밖은 기본 셸)에 이어서 보내므로 `cd` 와 환경 변수가 다음 명령까지 유지됩니다. "■ 중지" 는 실행 중인 명령과 셸을 끝냅니다 |
| 이미지 · Markdown 미리보기 | 이미지 파일(png · jpg · gif · webp · svg 등)은 미리보기 탭으로 열립니다. Markdown 파일은 탭 줄의 "👁 미리보기" 로 렌더링해 봅니다(실행 보고서 확인용). 원문 HTML 은 실행하지 않고 글자로 보여주며, 링크는 http(s) 만 겁니다 |

### VS Code 확장과 다른 점

- 언어 서버가 없습니다. 진단은 내장 편집기(Monaco)의 문법 검사이며, **열려 있는 파일**에 대해서만 나옵니다. TypeScript/JavaScript 의 의미 검사(타입 오류, 없는 모듈 등)는 프로젝트 정보가 없어 헛오류를 내므로 꺼 두었습니다.
- 대화형 터미널(TTY)은 없습니다. 출력 창의 셸 세션은 명령을 한 줄씩 보내고 출력을 보여주는 방식이라, 실행 중에 키 입력을 받는 프로그램(편집기, 비밀번호 입력 등)은 쓸 수 없습니다. 확장이 터미널로 보내는 명령은 작업 폴더에서 따로 실행됩니다.
- VS Code 설정(`settings.json`)을 읽지 않으므로 설정 값은 기본값입니다. 확장이 저장하는 상태는 앱 데이터의 `state.json` 에 남고, 비밀 저장소(`context.secrets`)에 넣는 값은 운영체제의 보호 저장소(Electron safeStorage)로 암호화됩니다.

### 환경 변수

| 변수 | 뜻 |
| --- | --- |
| `HYPERAGENT_WORKSPACE` | 작업 폴더 (인자가 없을 때) |
| `HYPERAGENT_DESKTOP_DATA` | 앱 데이터 폴더. 기본값은 `hyperagent-data/desktop-data` (로그 `desktop.log`, 상태 `state.json`) |
| `HYPERAGENT_EXTENSION_DIR` | 구동할 확장 폴더 |
| `HYPERAGENT_DESKTOP_DEBUG_PORT` | Chromium 원격 디버깅 포트 (자동 점검용) |
