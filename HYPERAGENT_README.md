# ⚡ HyperAgent IDE: 차세대 하이브리드 오픈소스 AI 코딩 에디터
> **통합 아키텍처**: Void (UI/VS Code 호환) + Cline (ReAct 에이전트 & 도구) + OpenCode (Headless CLI/TUI) + Zed (Multi-Buffer & Ghost Text) + Goose (Recipe 자동화 & MCP Hub)  
> **개발 엔진**: OpenRouter 무료 LLM 라인업 (`openrouter/free`, `deepseek-r1:free`, `qwen-2.5-coder:free` 등) 및 로컬 오프라인 Ollama ($0 비용)

---

## 🌟 핵심 특징 & 100% PRD 구현 사양

1. **비용 0원의 무료 AI 개발 엔진 (OpenRouter Free Tier)**:
   * `openrouter/free`: 가장 빠르고 안정적인 무료 코딩 모델로 자동 지능 라우팅.
   * `deepseek/deepseek-r1:free`: 심층 추론 및 아키텍처 설계 특화 모델.
   * `qwen/qwen-2.5-coder-32b-instruct:free`: 엔지니어링 및 리팩토링 특화 32B 모델.
   * `meta-llama/llama-3.3-70b-instruct:free`: 고성능 오픈 가중치 70B 모델.
   * `google/gemini-2.0-flash-exp:free`: 초고속 멀티모달 에이전트 모델.
   * 오프라인 환경을 위한 **Local Ollama** (`http://127.0.0.1:11434`) 100% 지원.
   * API 키가 없어도 즉시 작동하는 **Zero-Cost Demo Simulation** 내장.

2. **자율 ReAct 실행 루프 & LSP 자가 치유 (Self-Healing Diagnostics)**:
   * 단순 챗봇이 아닌 파일 탐색(`grep_search`), 읽기, 생성, 퍼지 다중 수정(`edit_file`, `multi_edit_file`), 터미널 빌드/테스트를 자율 순환 수행.
   * 파일 수정 직후 **IDE Language Server(LSP) 및 구문 에러를 실시간 자동 감지(`get_diagnostics`)**하여 최대 5회까지 자율 원인 진단 및 자가 치유(Self-Healing) 수행.
   * **실시간 SSE 스트리밍 & `<think>` 추론 시각화**: 토큰 스트리밍, 접이식 추론 박스, 실행 중지(`AbortController` Stop 버튼) 지원.

3. **초고속 하이브리드 Shadow Git 타임머신 & Diff 비교 (FR-SAFE-01)**:
   * 에이전트가 코드를 수정하기 직전 `.hyperagent/checkpoints`에 변경 전 원본과 매니페스트(`manifest.json`)를 자동 백업.
   * 타임머신 탭에서 **변경사항 비교(Diff Preview)**를 확인하고 원하는 시점을 클릭하면 신규 생성 파일 정리까지 포함해 100% 정밀 복원.

4. **멀티 서브에이전트 스웜 (Multi-Agent Swarm) & `@Mentions` 컨텍스트 주입**:
   * `delegate_subagent` 툴을 통해 **Architect / Coder / Reviewer / Tester** 전문 서브에이전트를 독립 컨텍스트로 스폰하여 복합 과업 해결.
   * 채팅창에서 `@problems`, `@git`, `@tree`, `@memory`, `@file:<경로>` 멘션으로 실시간 워크스페이스 컨텍스트 즉시 주입.

5. **Zed 스타일 Multi-Buffer 가상 캔버스 (FR-UI-01)**:
   * 여러 파일의 수정 부위만 하나의 화면에 모아서 실시간으로 조망 및 편집.
   * **양방향 동기화 (Two-Way Sync)**: 가상 캔버스에서 수정 후 <kbd>Ctrl+S</kbd>를 누르면 원본 파일들에 자동 저장.

6. **Zed / Cursor 스타일 Ghost Text FIM & Next-Edit Prediction (FR-UI-03)**:
   * LRU 캐시 및 취소 토큰 연동 디바운스로 지연 없는 인라인 고스트 텍스트 자동 완성 제공.
   * `HyperAgent: Jump to Next Predicted Edit` 명령으로 파일 내 다음 수정 대상(`TODO`/`FIXME`) 위치로 즉시 점프.

7. **Goose 스타일 Automation Recipes 10종 & GUI Builder (FR-AG-02)**:
   * 표준 10종 레시피 탑재:
     1. `ci-test-fix`: 테스트 실패 감지 및 자동 패치
     2. `codebase-health-check`: 코드베이스 구조 및 건강 점검
     3. `refactor-clean-code`: 클린 코드 분석 및 리팩토링
     4. `generate-unit-tests`: 단위 테스트 자동 생성 및 검증
     5. `generate-api-docs`: API 및 아키텍처 사양 문서 자동 생성
     6. `security-audit`: 보안 취약점 및 하드코딩 시크릿 전수 조사
     7. `performance-profiling`: I/O 및 루프 병목 분석 및 성능 최적화
     8. `git-smart-commit`: 변경 diff 분석 기반 Conventional Commit 생성
     9. `dockerize-app`: 최적화된 Dockerfile 및 docker-compose 자동 생성
     10. `migrate-module-esm`: CommonJS에서 최신 ESM 문법으로 자동 전환
   * **Visual Recipe Builder**: 코딩 없이 GUI 폼에서 클릭으로 새 레시피를 만들어 팀원과 공유 가능.

7. **Universal Model Context Protocol (MCP) Hub (FR-EXT-01)**:
   * 로컬(`stdio`) 및 원격(`SSE`) MCP 서버를 GUI 패널에서 손쉽게 추가/삭제/토글.
   * MCP 툴(`mcp_workspace_stats`, `mcp_fetch_remote_resource`)을 에이전트가 실시간 호출.

8. **OpenCode 스타일 Headless 터미널 TUI / CLI (FR-AG-03)**:
   * GUI 없이도 터미널/SSH 서버 환경에서 `hyperagent --tui`로 대화형 코딩 에이전트 독립 실행.
   * 터미널에서 `hyperagent --recipe <id>`로 레시피 즉시 가동.

9. **Terminal Sandbox Guardrail (FR-SAFE-02)**:
   * `rm -rf`, `format`, `del /f /s` 등 파괴적 명령어를 사전 탐지하여 사용자 승인 모달 강제.

---

## 🚀 빠른 시작 가이드 (Quick Start)

### 1. 데스크톱 IDE 실행 (GUI Mode)
* 바탕화면의 **`HyperAgent IDE`** 바로가기를 더블클릭합니다.
* 또는 터미널에서 다음 스크립트를 실행합니다:
  ```cmd
  e:\void\launch-ide.bat
  ```

### 2. 터미널 에이전트 실행 (Headless TUI Mode)
GUI 없이 터미널에서 직접 실행할 수 있습니다:
```cmd
# 대화형 OpenCode TUI 모드 실행
e:\void\bin\hyperagent-cli.cmd --tui

# Goose 자동화 레시피 터미널 실행
e:\void\bin\hyperagent-cli.cmd --recipe ci-test-fix

# 단일 코딩 작업 즉시 실행
e:\void\bin\hyperagent-cli.cmd "프로젝트 구조를 분석하고 설명해줘"
```

### 3. 무료 OpenRouter API Key 등록
1. [openrouter.ai/keys](https://openrouter.ai/keys)에서 무료 키 생성 (신용카드 등록 불필요)
2. IDE 좌측 `⚡ HyperAgent` 사이드바 상단에 붙여넣고 `[Save Key]` 클릭
3. (키가 없어도 `[체험 데모 실행]` 또는 Local Ollama로 즉시 가동 가능)

---

## 🛠️ 주요 단축키 및 명령 (<kbd>Ctrl+Shift+P</kbd>)

* `HyperAgent: Switch Plan / Act Mode`: 분석 전용 모드 ↔ 자율 수정 모드 원클릭 전환
* `HyperAgent: Open Multi-Buffer Synthesizer (Zed-style)`: 다중 파일 가상 캔버스 열기
* `HyperAgent: Run Automation Recipe (Goose-style)`: 자동화 레시피 워크플로우 실행
* `HyperAgent: Create Shadow Git Checkpoint`: 수동 안전 스냅샷 생성
* `HyperAgent: 1-Click Rollback`: 직전 스냅샷으로 워크스페이스 완전 무손실 복구
* `HyperAgent: Open Terminal TUI`: 통합 터미널에서 OpenCode TUI 실행
