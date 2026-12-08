# ⚡ HyperAgent IDE 2.0 (`vcode`)

> **차세대 자율형 AI 코딩 스튜디오 & 엔진 (Next-Gen Autonomous AI Coding Studio & Engine)**
> **Zed의 속도 × Cline의 자율성 × Goose의 레시피 × Cursor의 탭 예측 × OpenCode의 터미널 에이전트**

[![상태](https://img.shields.io/badge/상태-Production%20Ready%20v2.5-10b981)](#)
[![LLM 라우터](https://img.shields.io/badge/LLM%20라우터-Zero--Key%20%2B%207대%20프로바이더%20%2B%20자동우회-3b82f6)](#2-7대-유니버설-llm-라우터--스마트-자동-우회-auto-failover)
[![공식 레포지토리](https://img.shields.io/badge/전자정부-공식%2024대%20GitHub%20레포%20전영역%20반영-a855f7)](https://github.com/eGovFramework)
[![Vercel agent-browser](https://img.shields.io/badge/Browser%20AI-Vercel%20agent--browser%20통합-f43f5e)](https://github.com/vercel-labs/agent-browser)
[![Palantir 온톨로지](https://img.shields.io/badge/Ontology-Palantir%20Foundry%203계층%20%2B%20eGovFrame%205--Tier%20(D3.js)-6366f1)](#-67-palantir-foundry-3계층-온톨로지-지식그래프-d3js-spo-분석기)
[![로컬 서버 러너](https://img.shields.io/badge/실행시켜줘-즉시%20포트%208080%20웹%20실행-06b6d4)](#-66-즉시-로컬-서버-러너-및-실시간-웹-프리뷰-실행시켜줘)
[![자율 도구](https://img.shields.io/badge/자율%20도구-39종%20도구%20%2B%20eGovFrame%20253%20컴포넌트-f59e0b)](#4-38종-자율-에이전트-도구--전자정부egovframe-전용-도구)
[![테스트](https://img.shields.io/badge/통합%20테스트-19%2F19%20스위트%20통과%20(100%25)-22c55e)](#-통합-검증-테스트-스위트-1818-전수-통과)

📄 **상세 제품 요구사항 정의서 (PRD v2.5)**: [PRD.md](./PRD.md)  
📘 **하이퍼에이전트 기술 아키텍처 상세 가이드**: [HYPERAGENT_README.md](./HYPERAGENT_README.md)  
🤝 **누구나 쉽게 참여하는 오픈소스 기여 가이드**: [CONTRIBUTING.md](./CONTRIBUTING.md)

---

## ⬇️ 다운로드 — HyperAgent Studio (Windows 설치 프로그램)

VS Code 없이 실행되는 데스크톱 앱입니다. 설치 파일 하나로 설치하며 Node · 저장소가 필요 없습니다. 소개와 내려받기: **[egov.weaid.ai](https://egov.weaid.ai)**

| 파일 | 대상 | 받기 |
| --- | --- | --- |
| `HyperAgent-Studio-Setup-1.0.17-x64.exe` | Windows 10 · 11 (64비트) | [**설치 프로그램 내려받기**](https://egov.weaid.ai/download/HyperAgent-Studio-Setup-1.0.17-x64.exe) |
| `SHA256SUMS.txt` | 내려받은 파일 확인용 | [체크섬](https://egov.weaid.ai/download/SHA256SUMS.txt) |

- 항상 최신 버전: [egov.weaid.ai/download/latest](https://egov.weaid.ai/download/latest) · 설치와 사용법: [사용 설명서](./hyperagent-desktop/help/manual.ko.md) (앱에서는 **F1**)
- 설치 파일에 코드 서명이 없어 Windows SmartScreen 이 "알 수 없는 게시자" 경고를 띄울 수 있습니다. **추가 정보 → 실행** 을 누르면 설치가 진행됩니다.
- 로그인 없이 받을 수 있습니다. 같은 파일이 GitHub [Releases](https://github.com/happytalkman/vcode/releases) 에도 있지만, 저장소가 비공개인 동안에는 접근 권한이 있는 계정으로만 열립니다.

---
## 🌟 1. 프로젝트 개요

**HyperAgent IDE 2.0 (`vcode`)** 은 오픈소스 VSCodium 엔진 위에 구축된 **올인원 자율형 AI 코딩 통합개발환경(IDE) 및 터미널 에이전트(CLI/TUI)** 입니다.
별도의 유료 API 키 설정 없이도 실행 즉시 클라우드 코딩 LLM(`Zero-Key Cloud AI`)에 연결되어 **실제 파일 생성, 정밀 코드 패치(`edit_file` / `multi_edit_file`), 터미널 빌드 실행, VS Code LSP 에러 자가 치유(Self-Healing)** 를 수행합니다. 또한 가독성을 극대화한 **4대 메뉴 스튜디오 UI/UX**, **하이브리드 Shadow Git 타임머신 롤백**, **실제 JSON-RPC 2.0 MCP 허브**, **Zed 멀티-버퍼**, **Goose 10대 자동화 레시피**를 단일 환경에서 제공합니다.

---

## 🛠️ 2. 그동안 진행한 전체 개발 및 고도화 과정 요약 (Full Progress History)

이 프로젝트에서 초기 설계부터 최종 완성까지 진행된 **7단계 전 과정**의 핵심 기록입니다 (상세 내역은 [PRD.md](./PRD.md) 2장 참조):

1. **[1단계] 코어 보안 샌드박스 및 기반 엔진 고도화**:
   - `terminalSandbox.js`: `validateWorkspacePath()`를 통한 워크스페이스 외부 경로 탈출(`../../`) 원천 차단 및 파괴적 쉘 명령어(`rm -rf /`, `format`, `mkfs`, `shutdown`, 포크 폭탄 등) 정규식 가드레일 구축.
   - `shadowGit.js`: 파일 수정 직전 0ms 사전 백업(`recordFileBeforeEdit`) 및 `.hyperagent/checkpoints/index.json` 영구 인덱싱, 라인 단위 Diff 생성(`getCheckpointDiff`), 1초 원클릭 복원(`restoreCheckpoint`) 구현.
   - `mcpHub.js`: 실제 자식 프로세스를 스폰하여 표준 JSON-RPC 2.0(`initialize` → `tools/call`)으로 통신하는 `stdio` 클라이언트 및 `.hyperagent/memory/knowledge-graph.json` 영구 지식 그래프 메모리 구현.
   - `inlineCompletionProvider.js`: `CancellationToken` 기반 350ms 비동기 디바운스 타이머, 0ms LRU 캐시, 다음 편집 위치를 예측하는 `predictNextEditLocation()` 구현.
2. **[2단계] 7대 유니버설 LLM 라우터 및 자율 ReAct 코딩 엔진 구축 (`agentCore.js`)**:
   - API 키 없이 즉시 작동하는 **Zero-Key Cloud AI** 기본 탑재 및 **7대 프로바이더(`zero-key`, `openrouter`, `openai`, `gemini`, `anthropic`, `deepseek`, `ollama` + 커스텀 엔드포인트)** 통합 라우터 완성.
   - 들여쓰기 차이를 자동 보정하는 퍼지 패치(`edit_file`), 실패 시 100% 자동 롤백되는 원자적 다중 패치(`multi_edit_file`), 정규식 검색(`grep_search`), VS Code LSP 실시간 에러 수집(`get_diagnostics`), 4대 전문 서브 에이전트 위임(`delegate_subagent`) 등 **13종 자율 도구** 완성.
   - 프롬프트 내 `@editor`, `@problems`, `@git`, `@tree`, `@memory`, `@file:경로` **실시간 컨텍스트 멘션 자동 주입** 및 실시간 SSE 스트리밍, `<think>` 추론 블록 분리, `AbortController` 즉시 중단 기능 구현.
3. **[3단계] 가독성 중심 4대 메뉴 스튜디오 UI/UX 전면 재설계 (`webview/index.html`, `extension.js`)**:
   - 기존 UI에서 `.pane-padding { display: flex; }`가 `.tab-content { display: none; }`를 덮어써서 6개 탭이 세로로 전부 겹쳐 보이던 CSS 버그를 완벽히 해결(`.tab-pane { display: none !important; }` 적용).
   - **`💻 AI 코딩`**, **`⚡ 작업 서비스`**, **`⏪ 타임머신`**, **`⚙️ 엔진/MCP`** 의 직관적인 4대 메뉴 구조로 개편.
   - 활성 에디터 타겟 표시 바(`🎯 타겟: 파일명`), 5대 원클릭 빠른 코딩 칩, 코드 블록 **`[📥 에디터에 적용]`** / **`[📋 복사]`**, 자율 수정 파일 **`[📂 파일 열기]`** 배지, 에디터 인라인 코딩 단축키(**`Ctrl+Shift+I`**) 구현.
4. **[4단계] OpenRouter 정상 키 `HTTP 429` 오류 원인 규명 및 무중단 Auto-Failover 구현**:
   - 사용자의 OpenRouter 키가 정상(`200 OK`)임에도 `HTTP 429 (free-models-per-day-high-balance)` 오류가 발생한 원인이 **OpenRouter 계정의 일일 무료 모델 호출 한도(1,000회/일) 소진(`used: 1012 / limit: 1000`)** 임을 `/api/v1/auth/key`로 정밀 규명.
   - 연결 테스트 시 `/api/v1/auth/key`를 조회하여 키 정상 인증 상태와 일일 사용량을 친절하게 안내하고, 실제 코딩 시 OpenRouter 한도 초과(`429`/`402`)가 발생하면 **즉시 내장 클라우드 AI(Zero-Key Cloud LLM)로 무중단 자동 우회(Auto-Failover)** 하도록 구현.
5. **[5단계] 데스크톱 IDE 실행 화면 복구 및 바탕화면 아이콘 생성**:
   - `storage.json` 내 존재하지 않는 드라이브 경로(`f:/mark`) 및 UTF-8 BOM 문제를 해결하여 IDE 창이 즉시 화면에 표시되도록 조치하고, 바탕화면에 **`HyperAgent IDE.lnk`** 바로가기 아이콘 생성.
6. **[6단계] 9대 핵심 서브시스템 통합 테스트 스위트(`test-hyperagent-full.cjs`) 작성 및 100% 통과 검증**.
7. **[7단계] GitHub 공식 저장소(`happytalkman/vcode`) 소스코드 및 한글 문서 전체 커밋·푸시 완료**.
8. **[8단계] 전자정부 표준프레임워크(eGovFrame 4.x) & 253개 공통컴포넌트 AI 코딩 엔진 전면 통합 (1+2+3 통합 적용)**:
   - 공식 `eGovFramework/egovframe-common-components` 저장소(6,611개 파일)를 클론하고 `@IncludedInfo` 및 한글 Javadoc을 파싱하여 **175개 패키지 / 165개 Controller / 292개 Service / 1,280개 MyBatis SQL XML / 752개 JSP** 전체를 실시간 인덱싱(`egovEngine.js`, `egovCatalogIndex.json`).
   - **전자정부 전용 4대 자율 도구(`egov_search_component`, `egov_scaffold_crud`, `egov_import_component`, `egov_security_audit`)** 추가(총 17종 도구) 및 `@egov` 멘션 연동.
   - **표준 풀스택 CRUD 9종(`DefaultVO`, `VO`, `Service`, `ServiceImpl`, `Mapper`, `Controller`, `SQL_Mapper.xml`, `DDL.sql`, `List.jsp`) 원클릭 생성 위저드**, **실제 공통컴포넌트 프로젝트 이식기**, **행정안전부 시큐어코딩(47개 항목) & 표준 준수 자동 감사기**를 포함한 **`🏛️ 전자정부` 전용 스튜디오 탭** 및 **6종 전자정부 자동화 레시피(총 16종)** 구축, **10/10 테스트 스위트 전수 통과**.

---

## 🚀 3. 핵심 기능 상세 안내

### 1) 가독성 중심 4대 메뉴 스튜디오 UI/UX (`webview/index.html`)
- **💻 AI 코딩 (AI Coding)**:
  - 실시간 스트리밍(`SSE`) 기반 AI 코딩 대화창 및 `<think>` 추론 과정 접기/펼치기 블록
  - **현재 타겟 파일 실시간 표시 바 (`🎯 타겟: 파일명`)**
  - **5대 빠른 서비스 칩**: `✨ 코드 리팩토링`, `🐛 에러 자동 수정`, `🧪 테스트 생성`, `📝 문서화`, `⚡ 성능 최적화` 원클릭 실행
  - **코드 블록 원클릭 액션 바**: 모든 AI 응답 코드 블록 상단에 **`[📋 복사]`**, **`[📥 에디터에 적용]`** 버튼 내장 (활성 에디터의 선택 영역 또는 커서 위치에 즉시 코드 삽입 및 포커스)
  - **자율 파일 변경 배지**: 에이전트가 파일을 생성/수정할 때마다 **`[📂 파일 열기]`** 버튼이 달린 배지를 출력하여 클릭 시 해당 파일로 즉시 이동
- **⚡ 작업 서비스 (Task Services)**:
  - **10종 Goose 자동화 레시피 원클릭 실행** 및 **새 레시피 빌더 UI**
  - **Zed Multi-Buffer 가상 캔버스**: 여러 파일의 핵심 라인 범위를 단일 가상 문서(`hyperagent-multibuffer-preview.md`)로 합성하여 열람
- **⏪ 타임머신 (Time Machine)**:
  - 에이전트가 파일을 수정하기 직전 자동 캡처된 체크포인트 목록 조회
  - **`[🔍 변경사항(Diff)]`** 비교 뷰어 및 **`[⏪ 이 시점으로 복원]`** 1초 롤백
- **⚙️ 엔진/MCP (Engine & MCP)**:
  - 7대 프로바이더 API 키 및 커스텀 엔드포인트 설정, **`[🔌 연결 테스트]`**
  - MCP(Model Context Protocol) 서버 상태 확인 및 신규 `stdio`/`SSE` 서버 등록

---

### 2) 7대 유니버설 LLM 라우터 & 스마트 자동 우회 (`agentCore.js`)
- **⚡ Zero-Key Cloud AI 기본 탑재**:
  - 별도의 API 키 없이도 실행 즉시 클라우드 코딩 모델(`Zero-Key Cloud Coder`, `DeepSeek V3 / R1 Cloud`)과 연결되어 자율 도구 호출(`tool_calls`) 및 코드 생성을 수행합니다.
- **🌐 7대 프로바이더 네이티브 연동**:
  1. `zero-key` (Pollinations OpenAI-호환 클라우드 게이트웨이 — **API 키 불필요**)
  2. `openrouter` (`openrouter/free`, `qwen/qwen3-coder:free`, `deepseek/deepseek-r1:free`, `meta-llama/llama-3.3-70b-instruct:free`, `google/gemma-3-27b-it:free` 등)
  3. `openai` (`gpt-4o`, `gpt-4o-mini`, `o3-mini` 등)
  4. `gemini` (`gemini-2.5-flash`, `gemini-2.5-pro`)
  5. `anthropic` (`claude-3-7-sonnet-latest` — 네이티브 Anthropic Messages API & `tool_use` 변환)
  6. `deepseek` (`deepseek-chat`, `deepseek-reasoner`)
  7. `ollama` (`qwen2.5-coder:7b` 등 로컬 LLM 및 LM Studio / vLLM 커스텀 엔드포인트)
- **🛡️ OpenRouter 일일 한도 초과(HTTP 429) 무중단 자동 우회 (Auto-Failover)**:
  - `/api/v1/auth/key`로 키 유효성과 일일 사용량(`usage_daily`)을 정밀 진단하며, 무료 모델 일일 한도(1,000회/일) 도달 시 자동으로 내장 클라우드 AI 엔진으로 우회하여 작업을 완수합니다.

---

### 3) 에디터 직접 AI 코딩 (`Ctrl+Shift+I`) 및 인라인 탭 자동완성 (`inlineCompletionProvider.js`)
- **단축키 `Ctrl+Shift+I` (`HyperAgent: 에디터 직접 AI 코딩 요청`)**:
  - 에디터에서 코드 블록을 드래그(선택)하거나 커서를 둔 상태에서 `Ctrl+Shift+I`를 누르면 상단 입력창이 열리며, 지시사항 입력 즉시 해당 파일과 선택 영역(`@editor`)을 컨텍스트로 주입해 AI 코딩을 수행합니다.
- **0ms LRU 캐시 고스트 텍스트 & Next-Edit Prediction**:
  - 타이핑 멈춤 시 350ms 디바운싱과 LRU 캐시로 즉각적인 인라인 코드 자동완성을 제공하고 `predictNextEditLocation()`으로 다음 수정 지점을 예측합니다.

---

### 4) 33종 자율 에이전트 도구 & 5대 서브 에이전트 스웜 (`agentCore.js`)

| 번호 | 도구명 (`tool_name`) | 기능 설명 |
|:---:|---|---|
| 1 | `read_file` | 워크스페이스 파일 읽기 (`start_line`, `end_line` 부분 읽기 지원) |
| 2 | `write_file` | 새 파일 생성 또는 전체 덮어쓰기 (수정 전 타임머신 자동 백업 및 디렉토리 자동 생성) |
| 3 | `edit_file` | `SEARCH/REPLACE` 기반 정밀 코드 패치 (줄바꿈 정규화 및 **들여쓰기 무시 Fuzzy 매칭** 지원) |
| 4 | `multi_edit_file` | 단일 파일 내 여러 영역을 **원자적(Atomic)으로 동시 패치** (중간 실패 시 100% 자동 롤백) |
| 5 | `list_directory` | 디렉토리 구조 및 파일 목록 탐색 |
| 6 | `grep_search` | 정규식/키워드 기반 초고속 전체 코드베이스 검색 (파일명, 라인 번호, 코드 스니펫 반환) |
| 7 | `get_diagnostics` | **VS Code LSP 실시간 컴파일/린트 에러·경고 수집 (Self-Healing 자가 치유 루프 연동)** |
| 8 | `delegate_subagent` | **`architect` / `coder` / `reviewer` / `tester` / `browser` 전문 서브 에이전트에게 하위 작업 위임** |
| 9 | `run_terminal_command` | 워크스페이스 경로 검증 및 위험 명령어 차단 샌드박스를 통과한 안전한 터미널 실행 |
| 10 | `egov_search_component` | **🏛️ 전자정부 표준프레임워크 253개 공통컴포넌트(로그인, 권한, 게시판, 공통코드, 파일 등) 검색 및 실제 소스 경로 조회** |
| 11 | `egov_scaffold_crud` | **🏛️ 전자정부 4.x 표준 풀스택 CRUD 9종(`DefaultVO`, `VO`, `Service`, `ServiceImpl`, `Mapper`, `Controller`, `SQL XML`, `DDL`, `JSP`) 자동 생성** |
| 12 | `egov_import_component` | **📦 `egovframe-common-components`의 실제 컴포넌트 소스를 현재 프로젝트(`egov-imported/`)로 원클릭 복사·이식** |
| 13 | `egov_security_audit` | **🛡️ 행정안전부 시큐어코딩(47개 항목: `${}` SQL 삽입, XSS, 하드코딩 암호키 등) 및 전자정부 표준 상속(`EgovAbstractServiceImpl`) 자동 감사** |
| 14 | `egov_scaffold_msa` | **☁️ 전자정부 클라우드 네이티브 MSA 14종(Spring Boot 3 + Gateway + Feign + CircuitBreaker + Kafka Saga + K-PaaS Helm) 자동 생성** |
| 15 | `egov_monolith_to_msa` | **🔄 기존 전자정부 모놀리식 소스를 Bounded Context 및 Strangler-Fig 패턴으로 자동 분리 진단** |
| 16 | `analyze_code_graph` | **🕸️ AST / Repo-Map 기반 코드 의존성 그래프 및 허브 컴포넌트 Mermaid 시각화 분석** |
| 17 | `egov_auto_heal_security` | **🩺 행안부 시큐어코딩 취약점 자동 치유 (MyBatis `#{}` 교체, printStackTrace 제거, eGov 4.2 / Boot 3 Jakarta 마이그레이션)** |
| 18 | `egov_generate_deliverables` | **📄 공공 SI 감리 제출용 5대 표준 산출물(프로그램목록·클래스설계·테이블정의·API명세·MSA설계도) 자동 생성** |
| 19 | `egov_scaffold_msa_cluster` | **☸️ 전자정부 MSA 멀티서비스 클러스터 및 K-PaaS 공식 Helm 차트·Prometheus 모니터링 일괄 생성** |
| 20 | `egov_generate_msa_tests` | **🧪 전자정부 MSA용 JUnit 5 + Spring Boot 3 MockMvc + Mockito 단위·통합 테스트 & 감리 제출용 테스트 결과서 생성** |
| 21 | `egov_list_official_repos` | **🌐 eGovFramework 공식 24대 GitHub 레포지토리 전 영역 탐색 및 기술 스택 조회** |
| 22 | `egov_init_official_repo` | **🚀 공식 레포지토리 기반 최신 풀스택 스타터 1-클릭 생성 (React 18 SPA, Spring AI RAG, Istio/OTel, Flutter, Cloud Data Stream)** |
| 23 | `browser_open` | **🌐 Vercel agent-browser 실행 및 웹 사이트/전자정부 시뮬레이션 포털 이동** |
| 24 | `browser_snapshot` | **📸 초경량 접근성 트리 추출 및 인터랙티브 요소 `@ref`(@e1, @e2) 식별자 자동 부여 (토큰 90% 절약)** |
| 25 | `browser_click` | **🖱️ `@ref` 식별자 또는 셀렉터 기반 요소 클릭 조작** |
| 26 | `browser_fill` | **⌨️ `@ref` 식별자 대상 폼 입력 필드 자동 작성** |
| 27 | `browser_screenshot` | **🖼️ 현재 브라우저 화면 스크린샷 이미지 아티팩트 캡처** |
| 28 | `browser_read` | **📖 웹 페이지 시맨틱 마크다운 콘텐츠 추출** |
| 29 | `browser_close` | **🔒 브라우저 자동화 세션 안전 종료** |
| 30 | `mcp_workspace_stats` | 프로젝트 워크스페이스 파일 및 언어 통계 분석 |
| 31 | `mcp_fetch_remote_resource` | MCP 프로토콜 기반 원격 리소스 수집 |
| 32 | `mcp_memory_store` | 프로젝트 아키텍처 결정사항·컨벤션을 영구 지식 그래프에 저장 |
| 33 | `mcp_memory_query` | 저장된 프로젝트 지식 그래프 메모리 검색 |

#### 💬 실시간 `@Context` 멘션 자동 주입
- `@repos`: 전자정부 24대 공식 GitHub 레포지토리 메타데이터 및 스타터 지원 현황 자동 주입
- `@browser`: Vercel agent-browser 활성 브라우저 상태 및 `@ref` 접근성 트리 스냅샷 자동 주입
- `@msa`: 전자정부 클라우드 네이티브 MSA Bounded Context 및 K-PaaS 인프라 현황 자동 주입
- `@graph`: AST / Repo-Map 코드 의존성 그래프 및 허브 모듈 분석 데이터 자동 주입
- `@egov`: 전자정부 표준프레임워크 4.x 아키텍처 규칙 및 253개 공통컴포넌트 인덱스 현황 자동 첨부
- `@editor`: 현재 활성 에디터의 파일 경로, 선택된 코드 블록, 커서 주변 컨텍스트 자동 첨부
- `@problems`: 현재 워크스페이스의 LSP 컴파일/린트 에러 및 경고 목록 자동 첨부
- `@git`: `git status -s` 및 `git diff --stat` 변경사항 요약 자동 첨부
- `@tree`: 프로젝트 루트 파일 트리 자동 첨부
- `@memory`: 영구 지식 그래프 메모리 데이터 자동 첨부
- `@file:경로`: 지정한 파일(`예: @file:package.json`)의 내용을 즉시 주입

---

## 🏛️ 4. 전자정부 표준프레임워크 (eGovFrame 4.x & 253개 공통컴포넌트) 완벽 사용 가이드

HyperAgent IDE 2.0은 공식 [`eGovFramework/egovframe-common-components`](https://github.com/eGovFramework/egovframe-common-components) 저장소의 **253개 공통기능(175개 패키지, 165개 Controller, 292개 Service, 1,280개 MyBatis SQL XML, 752개 JSP 뷰)** 을 내장하고 있으며, 아래 **6가지 방법**으로 전자정부 표준프레임워크 개발을 자동화합니다.

### 방법 1) `🏛️ 전자정부` 전용 탭에서 1초 만에 표준 풀스택 CRUD 9종 생성하기 (GUI 위저드)
1. 좌측 **⚡ HyperAgent Studio** 상단 메뉴 중 **`🏛️ 전자정부`** 탭을 클릭합니다.
2. **[🏛️ 전자정부 4.x 표준 풀스택 CRUD 9종 생성기]** 카드에 도메인 정보를 입력합니다:
   - **영문 도메인명**: 예) `Asset` (클래스명 접두어로 사용됨)
   - **한글 업무명**: 예) `공공자산관리` (Javadoc 주석, JSP 타이틀, DDL 코멘트에 자동 반영)
   - **하위 패키지명**: 예) `asset` (`egovframework.let.asset` 패키지 자동 구성)
   - **DB 테이블명**: 예) `COMTN_ASSET`
   - **컬럼 명세**: `필드명:타입:한글설명` 형식을 콤마(`,`)로 구분하여 입력 (첫 번째 컬럼이 기본키 PK로 자동 지정됨)
     - 예) `assetId:String:자산ID, assetNm:String:자산명, assetSn:String:관리번호, acquireAmount:int:취득금액, useAt:String:사용여부`
3. **`[🏛️ 표준 CRUD 9종 파일 즉시 생성 및 에디터 열기]`** 버튼을 누르면 `egov-generated/<하위패키지>/` 경로에 아래 **9종의 전자정부 4.x 표준 파일**이 즉시 생성되고 에디터에 열립니다:
   - `1) *DefaultVO.java`: 전자정부 표준 페이징(`pageIndex`, `pageUnit`, `pageSize`, `firstIndex`, `lastIndex`, `recordCountPerPage`) 및 검색 조건(`searchCondition`, `searchKeyword`) 클래스
   - `2) *VO.java`: `DefaultVO`를 상속하며 도메인 컬럼 Getter/Setter를 포함한 Value Object
   - `3) Egov*Service.java`: 전자정부 표준 메서드 명명규칙(`insert*`, `update*`, `delete*`, `select*`, `select*List`, `select*ListTotCnt`) 비즈니스 인터페이스
   - `4) *Mapper.java`: `@Mapper` 어노테이션 기반 데이터 접근 인터페이스 (`org.egovframe.rte.psl.dataaccess.mapper.Mapper`)
   - `5) Egov*ServiceImpl.java`: `@Service`, **`extends EgovAbstractServiceImpl`** 표준 상속, `@Resource` 빈 주입, `EgovIdGnrService` 채번 서비스 연동, SLF4J Logger 적용 구현체
   - `6) Egov*Controller.java`: `@Controller`, `EgovPropertyService`, **`PaginationInfo` 전자정부 표준 페이징 처리**, `DefaultBeanValidator` 입력값 검증이 완비된 웹 컨트롤러
   - `7) *_SQL_Mapper.xml`: MyBatis 3 표준 `<resultMap>`, `egovMap` 반환, 동적 검색 조건 및 **행안부 시큐어코딩 `#{param}` 바인딩이 100% 적용된 SQL XML**
   - `8) *_DDL.sql`: 표준 `CREATE TABLE`, PK 제약조건 및 한글 `COMMENT` 스크립트
   - `9) *List.jsp`: 전자정부 `<ui:pagination>` 페이징 태그 및 **`<c:out>` XSS 방어 태그**가 적용된 표준 목록 JSP

---

### 방법 2) 253개 공통컴포넌트 실시간 검색 · 원본 열람 · 내 프로젝트 이식
`🏛️ 전자정부` 탭 중앙의 **[📦 253개 공통컴포넌트 실시간 검색 & 이식]** 카드에서 원하는 공통컴포넌트를 찾아 즉시 프로젝트에 결합할 수 있습니다:
1. **분류 선택 또는 키워드 검색**:
   - **8대 분류 필터**: `인증/로그인(uat)`, `보안/권한관리(sec)`, `협업/게시판(cop)`, `시스템/공통코드(sym)`, `사용자지원/설문(uss)`, `통계/리포팅(sts)`, `공통기반/파일(cmm)`, `요소기술/유틸(utl)`
   - **검색어 예시**: `게시판`, `로그인`, `권한`, `공통코드`, `우편번호`, `파일`, `로그`, `배치`, `설문`, `FAQ`, `cop/bbs`, `uat/uia`, `sym/ccm/cca`
2. **원클릭 액션 버튼 3종**:
   - **`[📂 원본 소스 열기]`**: `egovframe-common-components` 저장소의 실제 표준 Controller/Service Java 파일을 에디터에서 바로 엽니다.
   - **`[📥 내 프로젝트로 이식]`**: 선택한 공통컴포넌트의 Controller, Service, ServiceImpl, Mapper/DAO, VO, SQL XML 파일들을 `egov-imported/` 폴더로 일괄 복사하고 에디터에 열어줍니다 (이식 전 타임머신 자동 스냅샷 저장).
   - **`[🤖 AI 커스터마이징]`**: 선택한 컴포넌트를 `@egov` 컨텍스트와 함께 AI 코딩 창으로 전달하여 기관 맞춤형 컬럼 추가 및 로직 수정을 자동 수행합니다.

---

### 방법 3) 행정안전부(MOIS) 시큐어코딩(47개 항목) & 전자정부 표준 준수 자동 감사
`🏛️ 전자정부` 탭 하단 **[🛡️ 행안부 시큐어코딩(47개 항목) & 표준 감사]** 카드에서 **`[🛡️ 보안·표준 진단]`** 버튼을 클릭하면 프로젝트 내 모든 `.java`, `.xml`, `.jsp` 파일을 스캔하여 **100점 만점 점수 및 등급(A/B/C)** 을 산출합니다:
- **`MOIS-SEC-01 (SQL 삽입 - CRITICAL)`**: MyBatis XML 내 `${...}` 동적 치환 구문 탐지 → `#{...}` 파라미터 바인딩으로 교정 안내
- **`MOIS-SEC-02 (XSS - CRITICAL)`**: JSP 내 `<c:out>` 미적용 파라미터 출력 탐지 → `<c:out value="..."/>` 적용 안내
- **`MOIS-SEC-04 (오류정보 노출 - WARNING)`**: `e.printStackTrace()` 사용 탐지 → SLF4J `LOGGER.error()` 교정 안내
- **`MOIS-SEC-05 (하드코딩 중요정보 - CRITICAL)`**: 소스코드 내 비밀번호·API 키·암호화 키 하드코딩 탐지 → `EgovPropertyService` 분리 안내
- **`MOIS-SEC-06 (취약한 암호화 - CRITICAL)`**: `MD5`, `SHA-1` 사용 탐지 → `SHA-256` / `EgovFileScrty` 적용 안내
- **`EGOV-STD-01 (표준 상속 미준수 - WARNING)`**: `*ServiceImpl.java`의 `EgovAbstractServiceImpl` 미상속 탐지
- **`EGOV-STD-02 (표준 로거 미사용 - RECOMMENDATION)`**: `System.out.println` 사용 탐지 → SLF4J 표준 로거 권고

---

### 방법 4) `💻 AI 코딩` 탭에서 `@egov` 멘션으로 실전 전자정부 AI 코딩 지시하기
하단 입력창 위의 **`[+ 🏛️ 전자정부(@egov)]`** 칩을 클릭하고 아래와 같이 자연어로 지시하면 에이전트가 자율 도구(`egov_scaffold_crud`, `egov_search_component`, `egov_import_component`, `egov_security_audit`, `edit_file`)를 호출하여 직접 코드를 작성합니다:

- **예시 1 (신규 업무 풀스택 생성)**:
  ```text
  @egov 시설물점검(FacilityCheck) 업무 모듈을 만들어줘. 테이블명은 COMTN_FACILITY_CHECK이고 컬럼은 checkId:String:점검ID, facilityNm:String:시설물명, checkDate:String:점검일자, inspectorNm:String:점검자, passAt:String:합격여부 로 구성해서 전자정부 표준 CRUD 9종 파일을 생성해줘.
  ```
- **예시 2 (공통컴포넌트 첨부파일/공통코드 결합)**:
  ```text
  @egov @editor 현재 열려 있는 EgovAssetController.java에 전자정부 공통컴포넌트 파일업로드(cmm/fms, EgovFileMngService)와 공통상세코드(sym/ccm/cde) 조회 기능을 연동해줘.
  ```
- **예시 3 (레거시 eGov 3.x → eGovFrame 4.2 Spring Boot 3 / Jakarta 전환)**:
  ```text
  @egov @editor 현재 파일의 egovframework.rte.* 패키지를 org.egovframe.rte.*로 변환하고, javax.annotation과 javax.servlet을 jakarta.* 표준으로 마이그레이션해줘.
  ```
- **예시 4 (시큐어코딩 진단 및 자동 패치)**:
  ```text
  @egov egov_security_audit 도구로 현재 워크스페이스를 진단하고, 발견된 보안 취약점이나 표준 미준수 항목이 있으면 edit_file로 직접 수정해줘.
  ```
- **예시 5 (공공 SI 감리 산출물 자동 작성)**:
  ```text
  @egov egov-generated/asset 폴더의 소스를 분석해서 공공 SI 감리 제출용 프로그램 목록, 테이블 정의서, URL 인터페이스 명세서를 마크다운 표로 작성해줘.
  ```

---

### 방법 5) `⚡ 작업 서비스` 탭의 6대 전자정부 전용 자동화 레시피 실행
`⚡ 작업 서비스` 탭에서 아래 6종의 전자정부 전용 레시피를 **`[▶ 즉시 실행]`** 버튼으로 구동할 수 있습니다 (총 16종 레시피 제공):
1. `🏛️ [전자정부] 표준 풀스택 CRUD 9종 자동 생성` (`recipes/egov-crud-scaffold.json`)
2. `📦 [전자정부] 253개 공통컴포넌트 검색 및 맞춤 이식` (`recipes/egov-common-component-integrate.json`)
3. `🛡️ [전자정부] 행안부 시큐어코딩(47개 항목) & 표준 준수 감사` (`recipes/egov-mois-security-audit.json`)
4. `🔄 [전자정부] 레거시 eGov 3.x → eGovFrame 4.2 (Boot 3 / Jakarta) 전환` (`recipes/egov-boot4-migration.json`)
5. `🗄️ [전자정부] MyBatis SQL Mapper 최적화 & 시큐어 바인딩 변환` (`recipes/egov-mybatis-sql-optimizer.json`)
6. `📄 [전자정부] 공공 SI 표준 산출물(프로그램목록·테이블정의서·API명세서) 생성` (`recipes/egov-si-deliverables-gen.json`)

---

### 방법 6) 터미널(Node.js CLI)에서 전자정부 코딩 엔진 직접 실행하기
```bash
# 1) 253개 공통컴포넌트 검색 (예: 게시판, 로그인, 권한, 공통코드)
node -e "const { EgovEngine } = require('./hyperagent-data/extensions/hyperagent-core/egovEngine'); const egov = new EgovEngine(process.cwd()); console.log(egov.searchComponents('게시판'));"

# 2) 전자정부 4.x 표준 풀스택 CRUD 9종 파일 즉시 생성
node -e "const { EgovEngine } = require('./hyperagent-data/extensions/hyperagent-core/egovEngine'); const egov = new EgovEngine(process.cwd()); console.log(egov.scaffoldCrud({ domainName: 'Asset', koreanTitle: '공공자산관리', subPackage: 'asset', tableName: 'COMTN_ASSET', columns: 'assetId:String:자산ID, assetNm:String:자산명, acquireAmount:int:취득금액' }));"

# 3) 공통컴포넌트 실제 소스코드 이식 (예: cop/bbs 통합게시판 -> egov-imported 폴더)
node -e "const { EgovEngine } = require('./hyperagent-data/extensions/hyperagent-core/egovEngine'); const egov = new EgovEngine(process.cwd()); console.log(egov.importComponent('cop/bbs', 'egov-imported'));"

# 4) 행정안전부 시큐어코딩 47개 항목 & 전자정부 표준 준수 자동 감사
node -e "const { EgovEngine } = require('./hyperagent-data/extensions/hyperagent-core/egovEngine'); const egov = new EgovEngine(process.cwd()); console.log(egov.auditStandardAndSecurity('egov-generated/asset'));"
```

---

## 💻 5. 설치 및 실행 방법 (Quick Start)

### 1) 데스크톱 IDE 실행 (Windows)
- **바탕화면 바로가기**: 바탕화면의 **`HyperAgent IDE`** 아이콘 더블클릭
- **배치 스크립트 실행**:
  ```powershell
  .\Launch-HyperAgent-IDE.bat
  ```
- **직접 명령어로 실행**:
  ```powershell
  .\vscodium\VSCodium.exe --user-data-dir ".\hyperagent-data\user-data" --extensions-dir ".\hyperagent-data\extensions" --new-window "."
  ```

### 2) 주요 단축키
| 단축키 | 명령 | 설명 |
|---|---|---|
| `Ctrl+Shift+A` | `HyperAgent: AI 코딩 스튜디오 열기` | 좌측 HyperAgent AI 스튜디오 패널 열기 및 입력창 포커스 |
| `Ctrl+Shift+I` | `HyperAgent: 에디터 직접 AI 코딩 요청` | 현재 에디터/선택 영역에 대해 즉시 AI 코딩 지시 |
| `Ctrl+Shift+M` | `HyperAgent: Open Zed Multi-Buffer View` | 여러 파일의 연관 코드 블록을 단일 가상 버퍼로 열기 |
| `Ctrl+Alt+P` | `HyperAgent: Toggle Plan / Act Mode` | 안전한 설계 전용(Plan) ↔ 자율 실행(Act) 모드 전환 |

### 3) OpenCode 터미널 CLI/TUI 실행 (`hyperagent-cli.cjs`)
```bash
# 대화형 TUI 실행
node hyperagent-cli.cjs

# 헤드리스 자율 코딩 원샷 실행
node hyperagent-cli.cjs run "utils.js 파일을 분석하고 단위 테스트를 작성해줘"

# 내장 Goose 레시피 즉시 실행
node hyperagent-cli.cjs recipe security-audit
```

---

## 🧪 6. 통합 검증 테스트 스위트 (10/10 전수 통과)

모든 핵심 서브시스템 및 전자정부 표준프레임워크 엔진을 검증하는 자동화 테스트 스위트(`test-hyperagent-full.cjs`)를 실행할 수 있습니다:

```bash
node test-hyperagent-full.cjs
```

- **[Suite 1]** 터미널 샌드박스 위험 명령어 차단 & 워크스페이스 경로 탈출 차단 (`PASS`)
- **[Suite 2]** Goose 19대 내장 레시피(범용 10종 + 전자정부 6종 + 클라우드 MSA 3종) & 레시피 빌더 영속성 (`PASS`)
- **[Suite 3]** MCP Hub 실제 JSON-RPC 2.0 `stdio` 클라이언트 & 영구 지식 그래프 (`PASS`)
- **[Suite 4]** 자율 에이전트 코어 (24종 도구 등록, Fuzzy Edit, Multi-Edit, Grep, LSP 자가 치유) (`PASS`)
- **[Suite 5]** Plan / Act 듀얼 모드 프롬프트 및 쓰기 잠금 검증 (`PASS`)
- **[Suite 6]** 하이브리드 Shadow Git 사전 캡처, 인덱스 영속성, Diff 비교, 1초 롤백 (`PASS`)
- **[Suite 7]** Zed Multi-Buffer 다중 파일 가상 캔버스 합성 (`PASS`)
- **[Suite 8]** 멀티 에이전트 스웜(`delegate_subagent`), `@Mentions`, Next-Edit Prediction (`PASS`)
- **[Suite 9]** 7대 프로바이더 LLM 라우터 & Zero-Key 클라우드/하이브리드 자율 코딩 실행 검증 (`PASS`)
- **[Suite 10]** **전자정부 표준프레임워크(eGovFrame 4.x) 엔진 (253개 공통컴포넌트 검색, 표준 CRUD 9종 풀스택 생성, 행안부 시큐어코딩 100/100 감사, 실제 컴포넌트 소스 이식) 검증 (`PASS`)**
- **[Suite 11]** **☁️ 클라우드 네이티브 전자정부 4.x MSA 14종 생성기(`egov_scaffold_msa`), 모놀리식→MSA Strangler-Fig 분리 아키텍트(`egov_monolith_to_msa`), AST/Repo-Map 코드 의존성 그래프(`analyze_code_graph`) 검증 (`PASS`)**
- **[Suite 12]** **🚀 헤드리스 CLI 클라우드 MSA 플래그(`--egov-msa`, `--egov-crud`, `--egov-audit`, `--egov-monolith-to-msa`, `--code-graph`), 명령 팔레트 단축키(`Ctrl+Alt+M` / `Ctrl+Alt+E`), GitHub Actions CI 파이프라인(`.github/workflows/hyperagent-ci.yml`) 검증 (`PASS`)**
- **[Suite 13]** **🩺 행안부 시큐어코딩 & eGov 4.2 자동 치유기(`egov_auto_heal_security`), 공공 SI 5대 감리 산출물 자동 생성기(`egov_generate_deliverables`), K-PaaS MSA 클러스터 & 공식 Helm 차트 생성기(`egov_scaffold_msa_cluster`) 검증 (`PASS`)**
- **[Suite 14]** **🧪 JUnit 5 + MockMvc + Mockito 단위·통합 테스트 & 감리 결과서 생성기(`egov_generate_msa_tests`, `--egov-test`) 및 풀스택 레퍼런스 쇼케이스(`examples/egov-cloud-msa-showcase/`, 보안감사 100/100점) 검증 (`PASS`)**
- **[Suite 15]** **🌐 전자정부 공식 24대 GitHub 레포지토리 생태계 레지스트리 & 멀티도메인 원클릭 Initializr (`egov_list_official_repos`, `egov_init_official_repo`, React 18 SPA, Spring AI RAG, Istio/OTel MSA, Flutter 모바일 디바이스 API, Cloud Data Stream) 검증 (`PASS`)**
- **[Suite 16]** **🌐 Vercel agent-browser (`vercel-labs/agent-browser`) 통합, 초경량 접근성 트리(@ref) 파서, 폼 자동화 & 대민복지포털·React E2E 시나리오 자율 검증 (`PASS`)**

---

## ☁️ 6.5 [신규 고도화] 클라우드 네이티브 전자정부 4.x MSA & K-PaaS 코딩 에이전트 및 GitHub 상위 랭킹 전략

### 🏆 글로벌 GitHub AI 코딩 에이전트 상위 랭킹 진입을 위한 5대 업계 선도 아키텍처
1. **🕸️ AST / Repo-Map 코드 의존성 그래프 (`analyze_code_graph`, `@graph`)**:
   - 단순 키워드 검색을 넘어 Java `@Resource`/`@Autowired` DI 주입 관계와 JS/TS `require` 참조 엣지를 정적 분석하여 핵심 허브 클래스와 Mermaid 의존성 다이어그램(`flowchart LR`)을 생성합니다.
2. **☁️ 전자정부 4.x 클라우드 네이티브 MSA & K-PaaS 14종 풀스택 생성기 (`egov_scaffold_msa`, `@msa`)**:
   - **Spring Boot 3 + Spring Cloud Gateway + Netflix Eureka + OpenFeign + Resilience4j `@CircuitBreaker` + Apache Kafka Saga(`EventPublisher`) + Multi-stage Non-root `Dockerfile` + K-PaaS `Kubernetes Deployment & HPA` + `docker-compose.msa.yml` + `OpenAPI 3.0`** 14개 파일을 단 1초 만에 생성하며, 행정안전부 시큐어코딩 감사를 **100/100점(Grade A)**으로 통과합니다.
3. **🔄 모놀리식 → 클라우드 MSA 도메인 분리 아키텍트 (`egov_monolith_to_msa`)**:
   - 기존 모놀리식 전자정부 Java/MyBatis SQL XML 소스의 테이블 참조(`FROM`, `JOIN`, `INTO`)를 분석하여 **DDD Bounded Context 후보, 공유 DB 결합 해소 전략(Feign API / Kafka CQRS Saga), 4단계 Strangler-Fig 전환 로드맵 및 Mermaid MSA 아키텍처 다이어그램**을 도출합니다.
4. **🛡️ 하이브리드 폐쇄망(Air-Gapped) 무중단 자율 코딩 폴백 엔진**:
   - 외부 클라우드 LLM이 일시적 Rate-Limit(429/503) 상태이거나 공공기관 폐쇄망 환경일 때 내장 하이브리드 자율 엔진(`_executeLocalAutonomousFallback`)이 즉시 개입하여 중단 없이 도구를 실행합니다.
5. **📜 클라우드 MSA 전용 원클릭 레시피 3종 추가 (총 19종 레시피)**:
   - `egov-cloud-msa-scaffold` (전자정부 클라우드 MSA 14종 생성 + 보안 감사)
   - `egov-monolith-to-msa-architect` (모놀리식 → MSA 도메인 분리 + AST 코드 그래프)
   - `egov-kpaas-k8s-devops` (공공 클라우드 K-PaaS Kubernetes/Docker 컨테이너 & HPA 파이프라인)

### 🚀 클라우드 MSA 14종 생성기 3초 실행 방법
- **GUI 스튜디오 (`🏛️ 전자정부` 탭)**:
  1. 좌측 **`🏛️ 전자정부`** 탭 클릭 → 두 번째 카드 **`[☁️ 전자정부 클라우드 네이티브 MSA 14종 & K-PaaS 스튜디오]`** 확인
  2. 도메인명(`WelfareOrder`), 한글 서비스명(`대민복지바우처신청`), 포트(`8081`) 확인 후 **`[☁️ 클라우드 MSA + K-PaaS 14종 즉시 생성]`** 클릭!
  3. **`[🔄 모놀리식 → MSA 전환 설계도]`** 및 **`[🕸️ 코드그래프]`** 버튼으로 아키텍처 다이어그램을 즉시 확인하세요.
- **단축키 & 명령 팔레트 (`Ctrl+Shift+P`)**:
  - `Ctrl+Alt+M` (`hyperagent.egovScaffoldMsa`): 클라우드 네이티브 전자정부 4.x MSA + K-PaaS 14종 즉시 생성 마법사
  - `Ctrl+Alt+E` (`hyperagent.egovScaffoldCrud`): 전자정부 4.x 표준 풀스택 CRUD 9종 즉시 생성 마법사
- **터미널 헤드리스 CLI 명령어 (`bin/hyperagent-cli.js`)**:
```bash
# 1. 클라우드 네이티브 전자정부 MSA + K-PaaS 14종 즉시 생성
node bin/hyperagent-cli.js --egov-msa WelfareOrder:대민복지바우처신청:8081

# 2. 전자정부 4.x 표준 CRUD 9종 즉시 생성
node bin/hyperagent-cli.js --egov-crud Asset:공공자산관리

# 3. 모놀리식 → 클라우드 MSA 도메인 분리(Bounded Context) 설계도 및 Mermaid 추출
node bin/hyperagent-cli.js --egov-monolith-to-msa

# 4. 행정안전부 47개 시큐어코딩 & 전자정부 표준 준수 감사
node bin/hyperagent-cli.js --egov-audit

# 5. 행안부 시큐어코딩 취약점(${}) 및 eGov 3.x → 4.2(Boot 3/Jakarta) 1-Click 자동 치유
node bin/hyperagent-cli.js --egov-heal

# 6. 공공 SI 감리 제출용 5대 표준 산출물(프로그램목록·클래스설계·테이블정의·API명세·MSA설계도) 자동 생성
node bin/hyperagent-cli.js --egov-deliverables

# 7. K-PaaS 클라우드 MSA 클러스터(Gateway + Eureka + Helm Chart + Prometheus) 일괄 생성
node bin/hyperagent-cli.js --egov-msa-cluster egov-kpaas-cluster

# 8. AST / Repo-Map 코드 의존성 그래프 추출
node bin/hyperagent-cli.js --code-graph hyperagent-data/extensions/hyperagent-core

# 9. 전자정부 공식 24대 GitHub 레포지토리 전 영역 탐색 및 조회
node bin/hyperagent-cli.js --egov-repos react

# 10. 공식 24대 레포지토리 기반 멀티도메인 풀스택 스타터 1-클릭 생성 (React 18 SPA + Spring Boot)
node bin/hyperagent-cli.js --egov-init egovframe-template-simple-react:Welfare:대민복지포털

# 11. Vercel agent-browser 대민복지포털 E2E 자동화 시나리오 검증
node bin/hyperagent-cli.js --browser-test welfare

# 12. Vercel agent-browser 웹 페이지 열기 및 초경량 접근성 스냅샷(@ref) 수집
node bin/hyperagent-cli.js --browser-open http://localhost:3000
node bin/hyperagent-cli.js --browser-snapshot

# 13. [신규] 코딩 결과 즉시 로컬 포트 열고 브라우저 띄워 실행 ("실행시켜줘" 포트 러너)
node bin/hyperagent-cli.js --serve 8080

# 14. [신규] 팔란티어 파운드리 3계층 온톨로지 & SPO 지식그래프 분석
node bin/hyperagent-cli.js --ontology egov-msa-generated/calculator-service

# 15. [신규] 온톨로지 변경 파급도(Blast Radius) 파동 분석 (BFS 인과 경로 추적)
node bin/hyperagent-cli.js --ontology-blast CalculatorDto 3

# 16. [신규] W3C JSON-LD / Neo4j Cypher 글로벌 표준 온톨로지 익스포트
node bin/hyperagent-cli.js --ontology-export cypher ontology-graph.cql
node bin/hyperagent-cli.js --ontology-export json-ld ontology-graph.jsonld

# 17. [신규] 전자정부 4.x ↔ Palantir Foundry 3계층 온톨로지 5-Tier 연계 분석
node bin/hyperagent-cli.js --egov-ontology egov-msa-generated/calculator-service
```

---

## 🚀 6.6 [신규] 즉시 로컬 서버 러너 및 실시간 웹 프리뷰 ("실행시켜줘")

코딩 작업을 지시하고 "작업이 완료되었습니다"가 표시된 후, 사용자가 **"실행시켜줘"** 또는 **"포트 열어서 실행해줘"**라고 입력하거나 칩을 클릭하면 **0초 만에 백그라운드 로컬 포트(8080)를 열고 웹 브라우저를 자동 팝업**합니다.

1. **3가지 실행 방법**:
   - **채팅창 입력**: "실행시켜줘" 또는 "포트 8080 열어줘" 입력 후 Enter
   - **원클릭 빠른 칩**: 입력창 상단 `[🚀 실행시켜줘 (로컬 포트 8080)]` 클릭
   - **전자정부 탭 카드 6**: `[🚀 즉시 로컬 포트 열고 브라우저 실행 (8080)]` 버튼 클릭
2. **동작 원리 (`localServerRunner.js` & `run_local_server`)**:
   - 로컬 포트(기본 8080, 필요 시 3000/8081)를 바인딩하고 내장 대화형 HTTP/REST 엔진을 시작합니다.
   - 방금 생성된 서비스(예: `calculator`, `welfare`, `asset` 등)에 맞춰 **대화형 HTML5 UI**, **실제 Spring Boot REST API (`POST /api/v1/calculator/calculate`)**, **OpenAPI 3.0 명세서 (`/swagger-ui.html`)**, **Spring Boot Actuator (`/actuator/health`)**를 즉시 가동합니다.
   - 시스템 기본 웹 브라우저(`http://localhost:8080`)를 자동으로 열어 화면에서 버튼을 누르고 계산/데이터를 즉시 확인 및 조작할 수 있습니다.
3. **종료 방법**:
   - 채팅창에 "로컬 서버 종료해줘" 또는 카드 6의 `[⏹️ 포트 종료]` 버튼 클릭 시 즉시 포트가 해제됩니다.

---

## 🌐 6.7 [신규] Palantir Foundry 3계층 온톨로지 지식그래프 & D3.js SPO 분석기

소스코드를 팔란티어 파운드리(Palantir Foundry)의 3계층 온톨로지 아키텍처로 자동 분류하고, 문장과 로직을 **SPO (Subject-Predicate-Object)** 노드-엣지-액션 트리플 형태로 분석하는 D3.js 대화형 뷰어입니다.

1. **3계층 온톨로지 분류 모델 (`ontologyGraph.js`)**:
   - 🟣 **Semantic Layer (시멘틱 계층 / 의미·데이터 모델)**: Class, Interface, DTO, Entity, Database Table 등 시스템에 존재하는 비즈니스 객체.
   - 🟢 **Kinetic Layer (키네틱 계층 / 연산·동작 파이프라인)**: Method, Function, Calculation, Business Logic, Mapper, Event Publisher 등 데이터를 이동하고 변환하는 연산 로직.
   - 🟠 **Dynamic Layer (다이나믹 계층 / 런타임 이벤트·액션)**: RestEndpoint, HTTP Route, CircuitBreaker, Kafka Saga Event, State Transition 등 상태를 전이시키는 트리거 및 의사결정.
2. **SPO (Subject-Predicate-Object) & Palantir Action 모델**:
   - `(POST /api/v1/calculators/calculate) --[triggers_action]--> (calculateCalculator())`
   - `(EgovCalculatorApiController) --[injects_dependency]--> (EgovCalculatorMsaService)`
   - `(calculateCalculator()) --[produces_result]--> (CalculatorDto)`
   - `(calculateCalculator()) --[guarded_by]--> (CircuitBreaker:calculatorCircuitBreaker)`
   - `(publishCalculateEvent()) --[publishes_saga_event]--> (KafkaTopic:calculator-events)`
   - 각 트리플마다 **실행 가능한 Palantir Action(액션명, 타입, 소스 스니펫, 라인 번호)**이 캡슐화되어 있습니다.
3. **D3.js 대화형 뷰어 (`http://localhost:8080/ontology`)**:
   - **자유 물리 포스 시뮬레이션** 및 **3계층 스윔레인 뷰(Dynamic - Kinetic - Semantic)** 실시간 전환.
   - 노드 및 엣지 클릭 시 **SPO Inspector 사이드 시트**에서 주어-술어-목적어 분해, Palantir Action 시뮬레이션 실행, 원본 소스 코드 및 해당 라인 실시간 확인.
   - 실시간 계층 필터(🟣/🟢/🟠 토글) 및 노드/메서드 라이브 검색.

---

## 🏛️ 6.8 [신규] 상업용 전자정부 4.x ↔ Palantir Foundry 3계층 온톨로지 5-Tier 연계 브릿지 & 엔터프라이즈 UX

전자정부 표준프레임워크(eGovFrame 4.x)의 5계층 아키텍처와 팔란티어 온톨로지 지식그래프를 1:1 유기적으로 연계하고, D3.js 뷰어의 편의성과 가독성을 극대화한 상업용 엔터프라이즈 엔진입니다.

1. **전자정부 5-Tier ↔ 온톨로지 3-Layer 자동 매핑 (`bridgeEgovFrameToOntology`)**:
   - **Presentation Tier (Dynamic)**: `@RestController`, `@Controller`, `@IncludedInfo` (포털 메뉴)
   - **Business Tier (Kinetic)**: `EgovAbstractServiceImpl`, `@Service`, `PaginationInfo`
   - **Persistence Tier (Kinetic/Semantic)**: `@Mapper`, `EgovAbstractMapper`, MyBatis XML `<select>`, `<insert>`
   - **Data Schema Tier (Semantic)**: `COMTN*`, `TB_*` DB 테이블, `*VO`, `*Dto`
   - **Cloud MSA Tier (Dynamic)**: `Resilience4j CircuitBreaker`, `Kafka Saga Stream`
   - **아키텍처 완전성 점수**: 5계층 완전 충족 시 **100/100점 (Grade A+)** 산출.
2. **상업용 D3.js 뷰어 UX 고도화 (`webview/ontologyGraphViewer.html`)**:
   - 🗺️ **네비게이션 미니맵(Minimap)**: 좌측 하단 미니 썸네일 뷰 & 뷰포트 영역 실시간 동기화 및 원클릭 드래그/패닝.
   - 🏛️ **전자정부 4.x 전용 모드**: 5-Tier 배지(`🏛️ Controller`, `⚙️ ServiceImpl`, `🗄️ Mapper`, `📜 MyBatis XML`, `🗃️ DB Table`) 및 레이어 전용 필터링.
   - 📌 **물리 시뮬레이션 고정(Freeze) / 해제**: 노드 위치를 즉시 고정하여 대형 아키텍처 다이어그램의 가독성 극대화.
   - 📋 **4-Tab SPO 인스펙터**: `[SPO 트리플]`, `[전자정부 연계 정보]`, `[소스 코드]`, `[W3C SPARQL / Neo4j Cypher 실시간 쿼리 생성 & 1초 복사]`.
3. **자율 도구 및 CLI**:
   - 자율 도구: `bridge_egov_ontology` (**총 39종 도구 체계 완성**)
   - CLI 명령어: `node bin/hyperagent-cli.js --egov-ontology egov-msa-generated/calculator-service`
   - REST API: `GET http://localhost:8080/api/v1/ontology/egov-bridge`

---

## 📂 7. 프로젝트 디렉토리 구조

```text
vcode/
├── PRD.md                                  # 상세 제품 요구사항 정의서 및 전자정부·클라우드 MSA 완벽 매뉴얼 (PRD v2.0)
├── README.md                               # 메인 프로젝트 문서 및 전자정부·클라우드 MSA 활용 가이드 (본 문서)
├── HYPERAGENT_README.md                    # 하이퍼에이전트 기술 아키텍처 및 상세 가이드
├── Launch-HyperAgent-IDE.bat               # 데스크톱 IDE 원클릭 런처
├── launch-ide.bat                          # 코어 실행 배치 스크립트
├── test-hyperagent-full.cjs                # 11대 핵심 서브시스템(전자정부 CRUD + 클라우드 MSA + 코드그래프 포함) 검증 스위트
├── recipes/                                # 19종 자동화 레시피 (범용 10종 + 전자정부 6종 + 클라우드 MSA 3종)
│   ├── egov-cloud-msa-scaffold.json        # ☁️ 전자정부 4.x 클라우드 네이티브 MSA 14종 생성 레시피
│   ├── egov-monolith-to-msa-architect.json # 🔄 모놀리식 전자정부 → 클라우드 MSA 도메인 분리 레시피
│   ├── egov-kpaas-k8s-devops.json          # 🚢 공공 클라우드 K-PaaS (Kubernetes/Docker/HPA) 배포 레시피
│   ├── egov-crud-scaffold.json             # 🏛️ 전자정부 표준 풀스택 CRUD 9종 자동 생성 레시피
│   ├── egov-common-component-integrate.json# 📦 전자정부 253개 공통컴포넌트 검색/이식 레시피
│   ├── egov-mois-security-audit.json       # 🛡️ 행안부 시큐어코딩 47개 항목 & 표준 감사 레시피
│   ├── egov-boot4-migration.json           # 🔄 eGov 3.x → eGovFrame 4.2 (Boot 3/Jakarta) 전환 레시피
│   ├── egov-mybatis-sql-optimizer.json     # 🗄️ 전자정부 MyBatis SQL Mapper 최적화 레시피
│   └── egov-si-deliverables-gen.json       # 📄 공공 SI 감리 표준 산출물 자동 생성 레시피
└── hyperagent-data/
    └── extensions/
        └── hyperagent-core/                # HyperAgent Core VS Code 익스텐션
            ├── package.json                # 매니페스트, 명령, 단축키, 설정 스키마
            ├── extension.js                # IDE 호스트 컨트롤러, LSP 진단, 전자정부·MSA 브릿지
            ├── agentCore.js                # 7-프로바이더 LLM 라우터, 하이브리드 자율 폴백, 20종 자율 도구
            ├── egovEngine.js               # 🏛️ 전자정부 4.x & ☁️ 클라우드 MSA 코어 엔진 (253 인덱서, CRUD 9종, MSA 14종, 코드그래프)
            ├── egovCatalogIndex.json       # 📦 253개 공통컴포넌트(175 패키지/1,280 SQL) 전체 카탈로그 인덱스
            ├── inlineCompletionProvider.js # 0ms LRU 캐시 FIM 고스트 텍스트 & Next-Edit Prediction
            ├── shadowGit.js                # 하이브리드 타임머신 스냅샷, Diff 비교, 롤백 엔진
            ├── mcpHub.js                   # 실제 JSON-RPC 2.0 stdio 클라이언트 & 영구 지식 그래프
            ├── recipeEngine.js             # 19대 엔터프라이즈/전자정부/MSA Goose 레시피 실행기 & 빌더
            ├── multiBufferEngine.js        # Zed 스타일 다중 파일 가상 캔버스
            ├── terminalSandbox.js          # 경로 탈출 방지 및 파괴적 쉘 명령 차단 샌드박스
            └── webview/
                └── index.html              # 고가독성 5대 메뉴(💻AI코딩 | 🏛️전자정부·MSA | ⚡서비스 | ⏪타임머신 | ⚙️엔진) UI
```
