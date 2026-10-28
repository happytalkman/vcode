# ⚡ HyperAgent IDE 2.0 (vcode)

> **Next-Gen Autonomous AI Coding Studio & Engine**  
> **Zed Speed × Cline Autonomy × Goose Recipes × Cursor Tab × OpenCode TUI**

[![Status](https://img.shields.io/badge/Status-Production%20Ready%20v2.0-10b981)](#)
[![LLM Router](https://img.shields.io/badge/LLM%20Router-Zero--Key%20%2B%207%20Providers%20%2B%20Auto--Failover-3b82f6)](#2-7대-유니버설-llm-라우터--스마트-자동-우회-auto-failover)
[![Tools](https://img.shields.io/badge/Autonomous%20Tools-13%20Tools%20%2B%204%20Sub--Agents-f59e0b)](#4-13종-자율-에이전트-도구--4대-서브-에이전트-스웜)
[![Tests](https://img.shields.io/badge/Test%20Matrix-9%2F9%20Suites%20Passed%20(100%25)-22c55e)](#9-통합-검증-테스트-스위트-99-통과)

📄 **상세 제품 요구사항 정의서(PRD v2.0)**: [PRD.md](./PRD.md)  
📘 **하이퍼에이전트 상세 기술 문서**: [HYPERAGENT_README.md](./HYPERAGENT_README.md)

---

## 🌟 프로젝트 개요 (Overview)

**HyperAgent IDE 2.0 (`vcode`)** 은 오픈소스 VSCodium 엔진 위에 구축된 **차세대 자율형 AI 코딩 통합개발환경(IDE) 및 터미널 에이전트(CLI/TUI)** 입니다.  
API 키 설정 없이도 실행 즉시 클라우드 LLM에 연결되어 실제 파일 생성·정밀 패치·터미널 빌드·LSP 진단 자가 치유(Self-Healing)를 수행하며, **직관적인 4대 핵심 메뉴 UI/UX**와 **타임머신 스냅샷 롤백**, **실제 JSON-RPC 2.0 MCP 허브**, **Zed 멀티-버퍼**, **Goose 10대 레시피**를 단일 스튜디오에서 제공합니다.

---

## 🚀 핵심 아키텍처 및 추가된 모든 기능

### 1. 가독성 중심 4대 메뉴 스튜디오 UI/UX (`webview/index.html`)
복잡한 화면을 배제하고 개발자가 **읽기 쉽고 즉시 처리하기 쉬운 4대 핵심 탭 구조**로 재설계되었습니다.
- **💻 AI 코딩 (AI Coding)**:
  - 실시간 스트리밍(`SSE`) 기반 AI 코딩 대화창 및 `<think>` 추론 과정 접기/펼치기 블록
  - **현재 타겟 파일 실시간 표시 바 (`🎯 타겟: 파일명`)**
  - **빠른 서비스 칩 (Quick Action Chips)**: `✨ 코드 리팩토링`, `🐛 에러 자동 수정`, `🧪 테스트 생성`, `📝 문서화`, `⚡ 성능 최적화` 원클릭 실행
  - **코드 블록 원클릭 액션 바**: 모든 AI 응답 코드 블록 상단에 **`[📋 복사]`**, **`[📥 에디터에 적용]`** 버튼 내장 (활성 에디터의 선택 영역 또는 커서 위치에 즉시 삽입 및 포커스)
  - **자율 파일 변경 배지**: 에이전트가 파일을 생성/수정할 때마다 **`[📂 파일 열기]`** 버튼이 달린 실행 배지를 출력하여 클릭 시 해당 파일로 즉시 이동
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

### 2. 7대 유니버설 LLM 라우터 & 스마트 자동 우회 (Auto-Failover) (`agentCore.js`)
- **⚡ Zero-Key Cloud AI 기본 탑재**:
  - 별도의 유료 API 키나 회원가입 없이도 설치 즉시 클라우드 코딩 모델(`Zero-Key Cloud Coder`, `DeepSeek V3 / R1 Cloud`)과 연결되어 자율 도구 호출(`tool_calls`) 및 코드 생성을 수행합니다.
- **🌐 7대 프로바이더 네이티브 연동**:
  1. `zero-key` (Pollinations OpenAI-호환 클라우드 게이트웨이 — **API 키 불필요**)
  2. `openrouter` (`openrouter/free`, `qwen/qwen3-coder:free`, `deepseek/deepseek-r1:free`, `meta-llama/llama-3.3-70b-instruct:free`, `google/gemma-3-27b-it:free` 등)
  3. `openai` (`gpt-4o`, `gpt-4o-mini`, `o3-mini` 등)
  4. `gemini` (`gemini-2.5-flash`, `gemini-2.5-pro` — Google OpenAI 호환 엔드포인트)
  5. `anthropic` (`claude-3-7-sonnet-latest` — 네이티브 Anthropic Messages API & `tool_use` 변환)
  6. `deepseek` (`deepseek-chat`, `deepseek-reasoner`)
  7. `ollama` (`qwen2.5-coder:7b` 등 로컬 LLM 및 LM Studio / vLLM 커스텀 엔드포인트)
- **🛡️ OpenRouter 키 유효성 정밀 진단 & 일일 한도 초과(HTTP 429) 자동 우회 (Auto-Failover)**:
  - `/api/v1/auth/key` 엔드포인트를 조회하여 OpenRouter API 키의 정상 여부와 일일 사용량(`usage_daily`)을 정밀 검증합니다.
  - 무료 모델 일일 한도(1,000회/일) 도달(`HTTP 429: free-models-per-day-high-balance`) 또는 크레딧 소진(`HTTP 402`) 발생 시 **에러로 멈추지 않고 즉시 내장 클라우드 AI 엔진(Zero-Key Cloud LLM)으로 무중단 자동 우회(Auto-Failover)** 하여 코딩 작업을 끝까지 완수합니다.

---

### 3. 에디터 직접 AI 코딩 (`Ctrl+Shift+I`) 및 실시간 인라인 탭 완성 (`inlineCompletionProvider.js`)
- **단축키 `Ctrl+Shift+I` (`HyperAgent: 에디터 직접 AI 코딩 요청`)**:
  - 에디터에서 코드 블록을 드래그(선택)하거나 커서를 둔 상태에서 `Ctrl+Shift+I`를 누르면 상단 입력창이 열리며, 지시사항 입력 즉시 해당 파일과 선택 영역(`@editor`)을 컨텍스트로 주입해 AI 코딩을 수행합니다.
- **고속 인라인 고스트 텍스트 & Next-Edit Prediction**:
  - `CancellationToken` 연동 350ms 타이머 디바운싱 및 **0ms LRU 캐시(최대 100개 엔트리)** 로 타이핑 렉 없는 실시간 코드 자동완성을 제공합니다.
  - **`predictNextEditLocation()`**: 최근 수정 지점 주변의 `TODO`, `FIXME`, 미구현 블록을 감지하여 다음 수정 위치로 커서를 안내합니다.

---

### 4. 13종 자율 에이전트 도구 & 4대 서브 에이전트 스웜 (`agentCore.js`)
에이전트가 최대 10 스텝의 자율 ReAct 루프를 돌며 아래 13종 도구를 직접 호출합니다:

| 번호 | 도구명 (`tool_name`) | 설명 |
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
| 13 | `mcp_Sequential_thinking` | 복잡한 시스템 설계 및 디버깅을 위한 다단계 구조화 추론 체인 실행 |

#### 💬 실시간 `@Context` 멘션 자동 주입
프롬프트에 아래 멘션을 포함하면 에이전트가 실시간 워크스페이스 상태를 즉시 읽어들입니다:
- `@editor`: 현재 활성 에디터의 파일 경로, 선택된 코드 블록, 커서 주변 컨텍스트 자동 첨부
- `@problems`: 현재 워크스페이스의 LSP 컴파일/린트 에러 및 경고 목록 자동 첨부
- `@git`: `git status -s` 및 `git diff --stat` 변경사항 요약 자동 첨부
- `@tree`: 프로젝트 루트 파일 트리 자동 첨부
- `@memory`: 영구 지식 그래프 메모리 데이터 자동 첨부
- `@file:경로`: 지정한 파일(`예: @file:package.json`)의 내용을 즉시 주입

---

### 5. 하이브리드 Shadow Git 타임머신 (`shadowGit.js`)
- **0ms 파일 사전 캡처 + Git Snapshot 하이브리드 엔진**:
  - 에이전트가 `write_file`, `edit_file`, `multi_edit_file`을 수행하기 직전 원본 파일을 `.hyperagent/checkpoints/`에 즉시 스냅샷으로 보존하고 `index.json`에 영구 인덱싱합니다.
- **시각적 Diff 비교 및 원클릭 롤백**:
  - 스튜디오의 **`⏪ 타임머신`** 탭에서 각 스냅샷의 변경 내역(`Diff`)을 비교하거나 **`[⏪ 이 시점으로 복원]`** 버튼으로 언제든 1초 만에 복구할 수 있습니다.

---

### 6. 실제 JSON-RPC 2.0 MCP 허브 & 영구 지식 그래프 (`mcpHub.js`)
- **표준 JSON-RPC 2.0 `stdio` 클라이언트 (`invokeStdioJsonRpc`)**:
  - 외부 MCP 서버 프로세스를 스폰하여 `initialize` → `notifications/initialized` → `tools/call` 핸드셰이크를 실제로 수행합니다.
- **내장 영구 지식 그래프 (Knowledge Graph Memory)**:
  - `.hyperagent/memory/knowledge-graph.json`에 프로젝트의 핵심 지식을 영구 보존하여 세션이 바뀌어도 컨텍스트를 유지합니다.

---

### 7. 터미널 샌드박스 & 경로 탈출 방어 (`terminalSandbox.js`)
- **워크스페이스 경계 검증 (`validateWorkspacePath`)**:
  - `../../` 등을 이용한 상위 디렉토리 탈출(Path Traversal) 시도를 원천 차단합니다.
- **파괴적 명령어 정규식 가드레일**:
  - `rm -rf /`, `format`, `mkfs`, `dd if=`, `shutdown`, `reboot`, `Remove-Item -Recurse -Force C:\`, 포크 폭탄 등을 실행 전 차단하고, **Plan Mode**에서는 모든 파일 쓰기 및 쉘 명령 실행을 엄격히 제한합니다.

---

### 8. Goose 10대 자동화 레시피 & OpenCode 헤드리스 CLI (`hyperagent-cli.cjs`)
- **10종 내장 Goose 레시피 (`gooseRecipes.js`)**:
  1. `auto-fix-ci` (CI/테스트 실패 자동 디버깅 및 패치)
  2. `security-audit` (OWASP Top 10 보안 취약점 정밀 감사)
  3. `pr-review` (Git Diff 기반 코드 리뷰 리포트)
  4. `type-migration` (JavaScript → TypeScript 엄격 마이그레이션)
  5. `perf-profiler` (알고리즘/렌더링 병목 분석 및 최적화)
  6. `unit-test-gen` (엣지 케이스 포함 단위 테스트 자동 생성)
  7. `api-doc-gen` (JSDoc/TypeDoc 및 OpenAPI 3.1 문서화)
  8. `dead-code-elimination` (미사용 코드·임포트 정리)
  9. `i18n-extractor` (하드코딩 문자열 다국어 리소스 추출)
  10. `db-query-optimizer` (N+1 쿼리 제거 및 인덱스 최적화)
- **OpenCode 스타일 터미널 에이전트 (`hyperagent-cli.cjs`)**:
  - IDE를 띄우지 않고도 터미널에서 즉시 자율 에이전트와 10종 레시피를 실행할 수 있습니다.

---

## 🛠️ 설치 및 실행 방법 (Quick Start)

### 1. 데스크톱 IDE 실행 (Windows)
- **바탕화면 바로가기**: 바탕화면의 **`HyperAgent IDE`** 아이콘 더블클릭
- **배치 스크립트 실행**:
  ```powershell
  .\Launch-HyperAgent-IDE.bat
  ```
- **직접 명령어로 실행**:
  ```powershell
  .\vscodium\VSCodium.exe --user-data-dir ".\hyperagent-data\user-data" --extensions-dir ".\hyperagent-data\extensions" --new-window "."
  ```

### 2. 단축키 모음
| 단축키 | 명령 | 기능 |
|---|---|---|
| `Ctrl+Shift+A` | `HyperAgent: AI 코딩 스튜디오 열기` | 좌측 HyperAgent AI 스튜디오 패널 포커스 |
| `Ctrl+Shift+I` | `HyperAgent: 에디터 직접 AI 코딩 요청` | 현재 에디터/선택 영역에 대해 즉시 AI 코딩 지시 |
| `Ctrl+Shift+M` | `HyperAgent: Open Zed Multi-Buffer View` | 여러 파일의 연관 코드 블록을 단일 가상 버퍼로 열기 |
| `Ctrl+Alt+P` | `HyperAgent: Toggle Plan / Act Mode` | 안전한 설계 전용(Plan) ↔ 자율 실행(Act) 모드 전환 |

### 3. OpenCode 터미널 CLI/TUI 실행
```bash
# 대화형 TUI 실행
node hyperagent-cli.cjs

# 헤드리스 자율 코딩 원샷 실행
node hyperagent-cli.cjs run "utils.js 파일을 분석하고 단위 테스트를 작성해줘"

# 내장 Goose 레시피 즉시 실행
node hyperagent-cli.cjs recipe security-audit
```

---

## 🧪 통합 검증 테스트 스위트 (9/9 통과)

모든 핵심 서브시스템을 검증하는 자동화 테스트 스위트(`test-hyperagent-full.cjs`)가 포함되어 있습니다:

```bash
node test-hyperagent-full.cjs
```

- **[Suite 1]** Terminal Sandbox & Workspace Path Guardrails (`PASS`)
- **[Suite 2]** Hybrid Shadow Git Time-Machine (`PASS`)
- **[Suite 3]** MCP Hub & Persistent Knowledge Graph Memory (`PASS`)
- **[Suite 4]** Goose 10 Built-in Recipes & Custom Recipe Persistence (`PASS`)
- **[Suite 5]** Zed Multi-Buffer Virtual Canvas Engine (`PASS`)
- **[Suite 6]** Autonomous Agent Core (Fuzzy Edit, Multi-Edit, Grep, `@Mentions`, Sub-Agent) (`PASS`)
- **[Suite 7]** Inline Completion LRU Cache & Next-Edit Prediction (`PASS`)
- **[Suite 8]** OpenCode Headless CLI Runner (`PASS`)
- **[Suite 9]** Zero-Key Live Cloud LLM Autonomous Tool-Call Verification (`PASS`)

---

## 📂 디렉토리 구조

```text
vcode/
├── PRD.md                                  # 제품 요구사항 정의서 (PRD v2.0)
├── README.md                               # 메인 프로젝트 문서 (본 문서)
├── HYPERAGENT_README.md                    # 하이퍼에이전트 상세 아키텍처 가이드
├── Launch-HyperAgent-IDE.bat               # 데스크톱 IDE 원클릭 런처 (UTF-8 검증 포함)
├── hyperagent-cli.cjs                      # OpenCode 스타일 Headless CLI & 대화형 TUI
├── test-hyperagent-full.cjs                # 9대 핵심 서브시스템 End-to-End 검증 스위트
└── hyperagent-data/
    └── extensions/
        └── hyperagent-core/                # HyperAgent Core VS Code 익스텐션
            ├── package.json                # 매니페스트, 명령, 단축키, 설정 스키마
            ├── extension.js                # IDE 호스트 컨트롤러, LSP 진단, 에디터 직접 적용 브릿지
            ├── agentCore.js                # 7-프로바이설 LLM 라우터, Auto-Failover, 13종 도구, 서브에이전트
            ├── inlineCompletionProvider.js # 0ms LRU 캐시 FIM 고스트 텍스트 & Next-Edit Prediction
            ├── shadowGit.js                # 하이브리드 타임머신 스냅샷, Diff 비교, 롤백 엔진
            ├── mcpHub.js                   # 실제 JSON-RPC 2.0 stdio 클라이언트 & 영구 지식 그래프
            ├── gooseRecipes.js             # 10대 엔터프라이즈 Goose 레시피 & 커스텀 빌더
            ├── multiBuffer.js              # Zed 스타일 다중 파일 가상 캔버스
            ├── terminalSandbox.js          # 경로 탈출 방지 및 파괴적 쉘 명령 차단 샌드박스
            └── webview/
                └── index.html              # 고가독성 4대 메뉴 AI 코딩 스튜디오 UI
```
