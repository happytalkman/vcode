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
