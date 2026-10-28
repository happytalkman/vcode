# 📋 HyperAgent IDE 2.0 — Product Requirements Document (PRD)

> **문서 버전**: v2.0 (Next-Gen Stability & Trend Edition)  
> **저장소**: [https://github.com/happytalkman/vcode](https://github.com/happytalkman/vcode)  
> **통합 아키텍처**: Void (Code-OSS IDE) + Cline (Autonomous ReAct & Shadow Git) + Zed (Multi-Buffer & Ghost Text NEP) + Goose (Automation Recipes & MCP Hub) + OpenCode (Headless CLI/TUI) + Cursor/Windsurf (LSP Self-Healing, `@Mentions`, Multi-Agent Swarm, In-Editor AI Coding)

---

## 1. 제품 개요 및 비전 (Product Vision)

**HyperAgent IDE 2.0**은 세계 주요 오픈소스 및 차세대 AI 코딩 에디터들의 핵심 강점을 단일 Electron Code-OSS 플랫폼으로 통합한 **차세대 자율형 AI 소프트웨어 엔지니어링 스튜디오**입니다.

### 핵심 설계 목표
1. **Zero-Config 즉시 코딩 (Out-of-the-Box Live LLM)**: API 키 설정 없이도 즉시 작동하는 `Zero-Key Cloud LLM` 기본 탑재 및 7대 글로벌 LLM 프로바이더(OpenRouter, OpenAI, Google Gemini, Anthropic Claude, DeepSeek, Local Ollama/LM Studio) 통합 라우팅 제공.
2. **무중단 고가용성 (Smart Auto-Failover)**: OpenRouter 일일 무료 쿼터(429) 또는 크레딧 한도(402) 도달 시 `/api/v1/auth/key`로 키 유효성을 검증한 후 내장 백업 클라우드 LLM으로 자동 우회하여 작업 중단 0% 달성.
3. **고밀도·고가독성 4대 메뉴 UI/UX**: 개발자가 한눈에 읽고 클릭 한 번으로 처리할 수 있는 **4대 핵심 워크플로우 메뉴(`💻 AI 코딩`, `⚡ 작업 서비스`, `⏪ 타임머신`, `⚙️ 엔진/MCP`)** 및 에디터 직결 처리 서비스 제공.
4. **자가 치유(Self-Healing) & 엔터프라이즈 보안**: 파일 수정 직후 LSP/구문 진단을 자동 수행해 스스로 오류를 패치하며, 경로 탈출(Path Traversal) 차단 및 파괴적 터미널 명령 샌드박스 가드레일 보장.

---

## 2. 시스템 아키텍처 (System Architecture)

```mermaid
flowchart TB
    subgraph UI["4-Menu High-Readability Studio UI (webview/index.html & extension.js)"]
        M1["💻 Menu 1: AI 코딩 스튜디오\n(실시간 타겟 배지, 2x2 원클릭 서비스, 코드 적용 버튼)"]
        M2["⚡ Menu 2: 작업 서비스 허브\n(Zed Multi-Buffer, Goose 10종 레시피, 워크플로우 빌더)"]
        M3["⏪ Menu 3: 타임머신\n(Shadow Git 스냅샷, 변경파일 Diff 비교, 1-클릭 복원)"]
        M4["⚙️ Menu 4: 엔진 & MCP 설정\n(7대 LLM 라우터, 연결 테스트, stdio/SSE MCP 허브)"]
    end

    subgraph Core["HyperAgent Core Engine (agentCore.js)"]
        Router["Multi-Provider LLM Router & Auto-Failover\n(Zero-Key / OpenRouter / OpenAI / Gemini / Claude / DeepSeek / Ollama)"]
        ReAct["Autonomous ReAct Loop + SSE Token/<think> Streaming + AbortController"]
        Swarm["Multi-Agent Swarm Orchestrator\n(Architect / Coder / Reviewer / Tester)"]
        Mentions["Live @Context Resolver\n(@editor, @problems, @git, @tree, @memory, @file)"]
    end

    subgraph Subsystems["Core Subsystems & Security Guardrails"]
        Tools["13 Autonomous Tools\n(Fuzzy edit_file, multi_edit_file, grep_search, get_diagnostics 등)"]
        ShadowGit["High-Speed Hybrid Shadow Git\n(.hyperagent/checkpoints/manifest.json & Pre-Edit Capture)"]
        Sandbox["Terminal & Path Sandbox\n(Path Traversal 차단 & 위험 명령 승인 모달)"]
        MCP["Real JSON-RPC 2.0 MCP Client & Knowledge Graph Memory\n(.hyperagent/memory.json)"]
        Inline["Ghost Text FIM (LRU Cache) & Next-Edit Prediction (NEP)"]
    end

    UI --> Core --> Subsystems
```

---

## 3. 상세 기능 요구사항 (Functional Requirements)

### 3.1 멀티 프로바이더 LLM 라우터 & 무중단 Failover (`FR-LLM`)

| 요구사항 ID | 기능명 | 상세 구현 사양 | 구현 파일 | 상태 |
| :--- | :--- | :--- | :--- | :---: |
| **FR-LLM-01** | **Zero-Key 즉시 연결 LLM** | API 키 미입력 상태에서도 네이티브 Tool Calling과 추론을 지원하는 클라우드 LLM(`zero-key/openai`, `zero-key/qwen-coder`, `zero-key/deepseek`) 즉시 연결 | `agentCore.js` | ✅ 100% |
| **FR-LLM-02** | **7대 멀티 LLM 프로바이더 라우팅** | Zero-Key Cloud, OpenRouter, OpenAI(`gpt-4o`), Google Gemini(`gemini-2.0-flash`), Anthropic(`claude-3-7-sonnet`), DeepSeek(`deepseek-chat`), Local Ollama 및 커스텀 엔드포인트(LM Studio/vLLM) 지원 | `agentCore.js` | ✅ 100% |
| **FR-LLM-03** | **스마트 키 검증 & Auto-Failover** | OpenRouter HTTP 429(일일 1,000회 무료 한도 소진) 및 402 응답 감지 시 `/api/v1/auth/key`로 키 상태를 진단하고 자동으로 백업 클라우드 LLM으로 우회 처리 | `agentCore.js`<br>`extension.js` | ✅ 100% |
| **FR-LLM-04** | **실시간 SSE 스트리밍 & 중지 제어** | `text/event-stream` 토큰 스트리밍, `<think>` 추론 블록 실시간 분리 렌더링 및 `AbortController` 기반 `[⏹ 중지]` 지원 | `agentCore.js`<br>`index.html` | ✅ 100% |

---

### 3.2 자율 코딩 에이전트 & 멀티 에이전트 스웜 (`FR-AG`)

| 요구사항 ID | 기능명 | 상세 구현 사양 | 구현 파일 | 상태 |
| :--- | :--- | :--- | :--- | :---: |
| **FR-AG-01** | **자율 ReAct 루프 & LSP 자가 치유** | 파일 작성/수정(`write_file`, `edit_file`, `multi_edit_file`) 직후 VS Code LSP(`vscode.languages.getDiagnostics()`) 및 구문 검사(`node --check`)를 자동 수행하여 에러 발견 시 에이전트가 즉시 자가 교정 | `agentCore.js` | ✅ 100% |
| **FR-AG-02** | **Fuzzy Edit & Atomic Multi-Edit** | 줄바꿈(CRLF/LF) 및 들여쓰기 공백 차이를 자동 보정하는 3단계 퍼지 매칭과 다중 코드 블록 원자적 일괄 편집(`multi_edit_file`) 지원 | `agentCore.js` | ✅ 100% |
| **FR-AG-03** | **멀티 서브에이전트 스웜 (`delegate_subagent`)** | 역할을 분담한 4대 전문 서브에이전트(`architect`, `coder`, `reviewer`, `tester`)를 독립 컨텍스트로 호출하여 복합 엔지니어링 과업 해결 | `agentCore.js` | ✅ 100% |
| **FR-AG-04** | **Goose 스타일 자동화 레시피 10종 & 빌더** | 표준 10종 엔지니어링 레시피(`ci-test-fix`, `codebase-health-check`, `security-audit`, `refactor-clean-code`, `generate-unit-tests`, `generate-api-docs`, `performance-profiling`, `git-smart-commit`, `dockerize-app`, `migrate-module-esm`) 및 GUI 커스텀 레시피 빌더 | `recipeEngine.js`<br>`recipes/*.json` | ✅ 100% |
| **FR-AG-05** | **OpenCode 스타일 Headless CLI / TUI** | 터미널에서 단독 실행 가능한 대화형 REPL(`--tui`), 단일 명령 실행, 레시피 자동 실행(`--recipe <id>`) 지원 | `bin/hyperagent-cli.js` | ✅ 100% |

---

### 3.3 고가독성 4대 메뉴 UI/UX & 에디터 직결 처리 서비스 (`FR-UI`)

| 요구사항 ID | 기능명 | 상세 구현 사양 | 구현 파일 | 상태 |
| :--- | :--- | :--- | :--- | :---: |
| **FR-UI-01** | **4대 핵심 메뉴 아키텍처** | `💻 AI 코딩`, `⚡ 작업 서비스`, `⏪ 타임머신`, `⚙️ 엔진/MCP` 4개 탭을 배타적 전체 높이 뷰포트(`display: flex !important`)로 구성하여 최상의 가독성 확보 | `webview/index.html` | ✅ 100% |
| **FR-UI-02** | **에디터 코드 직접 수정 (`Ctrl+Shift+I`)** | 현재 열린 에디터의 선택 영역 또는 전체 파일을 대상으로 자연어 명령을 입력하면 LLM이 코드를 생성해 에디터에 즉시 반영 (`hyperagent.inlineAiCode`) | `extension.js`<br>`package.json` | ✅ 100% |
| **FR-UI-03** | **코드 블록 `[📥 에디터에 적용]` & `[📂 파일 열기]`** | 채팅창 내 모든 코드 블록에 `[📋 복사]`, `[📥 에디터에 적용]` 버튼을 제공하고, 수정된 파일 카드에서 `[📂 파일 열기]` 클릭 시 해당 파일을 에디터 탭에 즉시 표시 | `extension.js`<br>`webview/index.html` | ✅ 100% |
| **FR-UI-04** | **`@Context` 실시간 멘션 주입** | `+ 📄 현재파일(@editor)`, `+ 🩺 에러목록(@problems)`, `+ 🌿 Git상태(@git)`, `+ 📂 폴더구조(@tree)`, `+ 🧠 메모리(@memory)`, `@file:<경로>` 컨텍스트 자동 주입 | `agentCore.js`<br>`webview/index.html` | ✅ 100% |
| **FR-UI-05** | **Zed 스타일 Multi-Buffer 가상 캔버스** | 다중 파일 연관 코드 블록을 단일 가상 문서(`hyperagent-multibuffer://`)에 합성하고 `<Ctrl+S>` 저장 시 원본 파일들에 양방향 동기화(Two-Way Sync) | `multiBufferEngine.js`<br>`extension.js` | ✅ 100% |
| **FR-UI-06** | **Ghost Text FIM & Next-Edit Prediction** | 취소 토큰 연동 디바운스 + 0ms LRU 캐시 기반 실시간 인라인 코드 자동완성 및 다음 수정 위치(`TODO`/`FIXME`) 점프(`hyperagent.nextEditJump`) | `inlineCompletionProvider.js` | ✅ 100% |
| **FR-UI-07** | **Plan / Act 듀얼 모드 전환** | 상태바 및 상단 배지에서 `⚡ Act 자동수정` ↔ `📋 Plan 설계분석`(파일 쓰기 도구 엔진 레벨 잠금) 1-클릭 전환 | `extension.js`<br>`agentCore.js` | ✅ 100% |

---

### 3.4 안전성, 보안 가드레일 & 타임머신 (`FR-SAFE`)

| 요구사항 ID | 기능명 | 상세 구현 사양 | 구현 파일 | 상태 |
| :--- | :--- | :--- | :--- | :---: |
| **FR-SAFE-01** | **초고속 하이브리드 Shadow Git 타임머신** | 파일 수정 전 원본 자동 백업(`recordFileBeforeEdit`), `.hyperagent/checkpoints/index.json` 영구 보존, 스냅샷별 변경사항 비교(`getCheckpointDiff`), 특정 체크포인트 시점으로의 1-클릭 무손실 복원(신규 생성 파일 자동 정리 포함) | `shadowGit.js` | ✅ 100% |
| **FR-SAFE-02** | **터미널 샌드박스 & Path Traversal 차단** | `rm -rf`, `format`, `del /f /s`, 난독화 PowerShell(`-enc`), 레지스트리 삭제 등 위험 명령 차단/승인 모달 강제 및 워크스페이스 외부 경로(`../../`) 접근 원천 차단 | `terminalSandbox.js` | ✅ 100% |
| **FR-SAFE-03** | **Webview XSS 방어 마크다운 렌더러** | 모든 LLM 출력 및 툴 인자를 HTML 이스케이프 처리한 후 안전하게 코드 블록과 마크다운을 렌더링 | `webview/index.html` | ✅ 100% |

---

### 3.5 Model Context Protocol (MCP) & 영구 지식 그래프 (`FR-EXT`)

| 요구사항 ID | 기능명 | 상세 구현 사양 | 구현 파일 | 상태 |
| :--- | :--- | :--- | :--- | :---: |
| **FR-EXT-01** | **표준 JSON-RPC 2.0 MCP 클라이언트** | 로컬 `stdio` 프로세스 스폰(`initialize` → `tools/call`) 및 원격 `SSE` 서버 등록/삭제/활성 토글 관리 | `mcpHub.js` | ✅ 100% |
| **FR-EXT-02** | **영구 Knowledge Graph 프로젝트 메모리** | `.hyperagent/memory.json` 기반 아키텍처 결정 및 프로젝트 규칙 저장(`mcp_memory_store`)·검색(`mcp_memory_query`) 도구 내장 | `mcpHub.js` | ✅ 100% |

---

## 4. 에이전트 내장 13대 도구 명세 (Agent Tools Specification)

1. `read_file`: 파일 내용 읽기 (선택적 시작/종료 라인 범위 지정 지원)
2. `write_file`: 파일 생성/덮어쓰기 (수정 전 Shadow Git 자동 캡처 + 수정 직후 LSP/구문 에러 자동 진단)
3. `edit_file`: 3단계 퍼지 매칭(Exact → CRLF/LF 정규화 → 공백 정규화) 기반 코드 블록 치환 + 자동 진단
4. `multi_edit_file`: 단일 파일 내 복수 코드 블록 원자적(Atomic) 일괄 치환 + 자동 진단
5. `list_directory`: 디렉터리 구조 탐색
6. `grep_search`: 정규식/키워드 기반 초고속 코드베이스 검색 (파일명 및 라인 번호 반환)
7. `get_diagnostics`: VS Code Language Server(LSP) 실시간 에러/경고 및 구문 오류 수집
8. `delegate_subagent`: `architect`, `coder`, `reviewer`, `tester` 전문 서브에이전트 호출
9. `run_terminal_command`: 샌드박스 가드레일이 적용된 PowerShell/CMD 명령 실행
10. `mcp_workspace_stats`: 워크스페이스 파일/확장자 분포 및 통계 조회
11. `mcp_fetch_remote_resource`: 외부 API 및 기술 문서 안전 조회
12. `mcp_memory_store`: 프로젝트 아키텍처 지식 그래프 영구 저장
13. `mcp_memory_query`: 저장된 지식 그래프 검색 및 컨텍스트 복원

---

## 5. 통합 검증 매트릭스 (9-Suite Verification Matrix)

`node test-hyperagent-full.cjs` 실행을 통해 다음 9개 테스트 스위트를 100% 자동 검증합니다:
* **[SUITE 1]** Terminal Sandbox & Path Traversal Guardrails (`FR-SAFE-02`)
* **[SUITE 2]** Goose Recipe Hub (10 Standard Templates) & Builder Lifecycle (`FR-AG-04`)
* **[SUITE 3]** Model Context Protocol (MCP) Hub & Knowledge Graph Memory (`FR-EXT-01`, `FR-EXT-02`)
* **[SUITE 4]** Agent Core 13 Tools, Fuzzy Edit, Atomic Multi-Edit & Self-Healing Syntax Diagnostics (`FR-AG-01`, `FR-AG-02`)
* **[SUITE 5]** Dual Mode (Plan vs. Act) System Prompt & Write Lock Enforcement (`FR-UI-07`)
* **[SUITE 6]** High-Speed Shadow Git Checkpoints, Diff Inspection & Point-in-Time Rollback (`FR-SAFE-01`)
* **[SUITE 7]** Zed Multi-Buffer Synthesizer & Two-Way Sync (`FR-UI-05`)
* **[SUITE 8]** Multi-Agent Swarm, `@Mentions` Context Injection & Next-Edit Prediction (`FR-AG-03`, `FR-UI-04`, `FR-UI-06`)
* **[SUITE 9]** Multi-Provider LLM Router & Live Cloud AI Autonomous File Coding Execution (`FR-LLM-01` ~ `03`)
