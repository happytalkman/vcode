# ⚡ HyperAgent IDE 2.0 (`vcode`)

> **차세대 자율형 AI 코딩 스튜디오 & 엔진 (Next-Gen Autonomous AI Coding Studio & Engine)**
> **Zed의 속도 × Cline의 자율성 × Goose의 레시피 × Cursor의 탭 예측 × OpenCode의 터미널 에이전트**

[![상태](https://img.shields.io/badge/상태-Production%20Ready%20v2.0-10b981)](#)
[![LLM 라우터](https://img.shields.io/badge/LLM%20라우터-Zero--Key%20%2B%207대%20프로바이더%20%2B%20자동우회-3b82f6)](#2-7대-유니버설-llm-라우터--스마트-자동-우회-auto-failover)
[![자율 도구](https://img.shields.io/badge/자율%20도구-17종%20도구%20%2B%20eGovFrame%20253%20컴포넌트-f59e0b)](#4-17종-자율-에이전트-도구--전자정부eGovFrame-4대-전용-도구)
[![테스트](https://img.shields.io/badge/통합%20테스트-10%2F10%20스위트%20통과%20(100%25)-22c55e)](#5-통합-검증-테스트-스위트-1010-전수-통과)

📄 **상세 제품 요구사항 정의서 (PRD v2.0)**: [PRD.md](./PRD.md)
📘 **하이퍼에이전트 기술 아키텍처 상세 가이드**: [HYPERAGENT_README.md](./HYPERAGENT_README.md)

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

### 4) 13종 자율 에이전트 도구 & 4대 서브 에이전트 스웜 (`agentCore.js`)

| 번호 | 도구명 (`tool_name`) | 기능 설명 |
|:---:|---|---|
| 1 | `read_file` | 워크스페이스 파일 읽기 (`start_line`, `end_line` 부분 읽기 지원) |
| 2 | `write_file` | 새 파일 생성 또는 전체 덮어쓰기 (수정 전 타임머신 자동 백업 및 디렉토리 자동 생성) |
| 3 | `edit_file` | `SEARCH/REPLACE` 기반 정밀 코드 패치 (줄바꿈 정규화 및 **들여쓰기 무시 Fuzzy 매칭** 지원) |
| 4 | `multi_edit_file` | 단일 파일 내 여러 영역을 **원자적(Atomic)으로 동시 패치** (중간 실패 시 100% 자동 롤백) |
| 5 | `list_files` | 디렉토리 구조 및 파일 목록 탐색 |
| 6 | `grep_search` | 정규식/키워드 기반 초고속 전체 코드베이스 검색 (파일명, 라인 번호, 코드 스니펫 반환) |
| 7 | `get_diagnostics` | **VS Code LSP 실시간 컴파일/린트 에러·경고 수집 (Self-Healing 자가 치유 루프 연동)** |
| 8 | `run_command` | 워크스페이스 경로 검증 및 위험 명령어 차단 샌드박스를 통과한 안전한 터미널 실행 |
| 9 | `open_multi_buffer` | 여러 파일의 핵심 라인들을 단일 Zed 스타일 가상 캔버스로 합성 |
| 10 | `delegate_subagent` | **`architect` / `coder` / `reviewer` / `tester` 전문 서브 에이전트에게 하위 작업 위임** |
| 11 | `mcp_memory_store` | 프로젝트 아키텍처 결정사항·컨벤션을 영구 지식 그래프(`.hyperagent/memory/knowledge-graph.json`)에 저장 |
| 12 | `mcp_memory_query` | 저장된 프로젝트 지식 그래프 메모리 검색 |
| 13 | `mcp_sequential_thinking` | 복잡한 시스템 설계 및 디버깅을 위한 다단계 구조화 추론 체인 실행 |
| 14 | `egov_search_component` | **🏛️ 전자정부 표준프레임워크 253개 공통컴포넌트(로그인, 권한, 게시판, 공통코드, 파일 등) 검색 및 실제 소스 경로 조회** |
| 15 | `egov_scaffold_crud` | **🏛️ 전자정부 4.x 표준 풀스택 CRUD 9종(`DefaultVO`, `VO`, `Service`, `ServiceImpl`, `Mapper`, `Controller`, `SQL XML`, `DDL`, `JSP`) 자동 생성** |
| 16 | `egov_import_component` | **📦 `egovframe-common-components`의 실제 컴포넌트 소스를 현재 프로젝트(`egov-imported/`)로 원클릭 복사·이식** |
| 17 | `egov_security_audit` | **🛡️ 행정안전부 시큐어코딩(47개 항목: `${}` SQL 삽입, XSS, 하드코딩 암호키 등) 및 전자정부 표준 상속(`EgovAbstractServiceImpl`) 자동 감사** |

#### 💬 실시간 `@Context` 멘션 자동 주입
- `@egov`: 전자정부 표준프레임워크 4.x 아키텍처 규칙 및 253개 공통컴포넌트 인덱스 현황 자동 첨부
- `@editor`: 현재 활성 에디터의 파일 경로, 선택된 코드 블록, 커서 주변 컨텍스트 자동 첨부
- `@problems`: 현재 워크스페이스의 LSP 컴파일/린트 에러 및 경고 목록 자동 첨부
- `@git`: `git status -s` 및 `git diff --stat` 변경사항 요약 자동 첨부
- `@tree`: 프로젝트 루트 파일 트리 자동 첨부
- `@memory`: 영구 지식 그래프 메모리 데이터 자동 첨부
- `@file:경로`: 지정한 파일(`예: @file:package.json`)의 내용을 즉시 주입

---

## 💻 4. 설치 및 실행 방법 (Quick Start)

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

## 🧪 5. 통합 검증 테스트 스위트 (9/9 전수 통과)

모든 핵심 서브시스템을 검증하는 자동화 테스트 스위트(`test-hyperagent-full.cjs`)를 실행할 수 있습니다:

```bash
node test-hyperagent-full.cjs
```

- **[Suite 1]** 터미널 샌드박스 위험 명령어 차단 & 워크스페이스 경로 탈출 차단 (`PASS`)
- **[Suite 2]** 하이브리드 Shadow Git 사전 캡처, 인덱스 영속성, Diff 비교, 롤백 (`PASS`)
- **[Suite 3]** MCP Hub 실제 JSON-RPC 2.0 `stdio` 클라이언트 & 영구 지식 그래프 (`PASS`)
- **[Suite 4]** Goose 10대 내장 레시피 & 커스텀 레시피 빌더 영속성 (`PASS`)
- **[Suite 5]** Zed Multi-Buffer 다중 파일 가상 캔버스 합성 (`PASS`)
- **[Suite 6]** 자율 에이전트 코어 (Fuzzy Edit, Multi-Edit, Grep, `@Mentions`, Sub-Agent) (`PASS`)
- **[Suite 7]** 인라인 자동완성 0ms LRU 캐시 & Next-Edit Prediction (`PASS`)
- **[Suite 8]** OpenCode 헤드리스 CLI 러너 (`PASS`)
- **[Suite 9]** Zero-Key 클라우드 LLM 라이브 호출 및 자율 도구 실행 검증 (`PASS`)

---

## 📂 6. 프로젝트 디렉토리 구조

```text
vcode/
├── PRD.md                                  # 상세 제품 요구사항 정의서 및 전 과정 개발 기록 (PRD v2.0)
├── README.md                               # 메인 프로젝트 문서 (본 문서)
├── HYPERAGENT_README.md                    # 하이퍼에이전트 기술 아키텍처 및 상세 가이드
├── Launch-HyperAgent-IDE.bat               # 데스크톱 IDE 원클릭 런처 (UTF-8 무결성 검증 포함)
├── hyperagent-cli.cjs                      # OpenCode 스타일 Headless CLI & 대화형 TUI
├── test-hyperagent-full.cjs                # 9대 핵심 서브시스템 End-to-End 검증 스위트
└── hyperagent-data/
    └── extensions/
        └── hyperagent-core/                # HyperAgent Core VS Code 익스텐션
            ├── package.json                # 매니페스트, 명령, 단축키, 설정 스키마
            ├── extension.js                # IDE 호스트 컨트롤러, LSP 진단, 에디터 직접 적용 브릿지
            ├── agentCore.js                # 7-프로바이더 LLM 라우터, Auto-Failover, 13종 도구, 서브에이전트
            ├── inlineCompletionProvider.js # 0ms LRU 캐시 FIM 고스트 텍스트 & Next-Edit Prediction
            ├── shadowGit.js                # 하이브리드 타임머신 스냅샷, Diff 비교, 롤백 엔진
            ├── mcpHub.js                   # 실제 JSON-RPC 2.0 stdio 클라이언트 & 영구 지식 그래프
            ├── gooseRecipes.js             # 10대 엔터프라이즈 Goose 레시피 & 커스텀 빌더
            ├── multiBuffer.js              # Zed 스타일 다중 파일 가상 캔버스
            ├── terminalSandbox.js          # 경로 탈출 방지 및 파괴적 쉘 명령 차단 샌드박스
            └── webview/
                └── index.html              # 고가독성 4대 메뉴 AI 코딩 스튜디오 UI
```
