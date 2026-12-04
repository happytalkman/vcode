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
