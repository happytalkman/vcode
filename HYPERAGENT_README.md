# ⚡ HyperAgent IDE 2.0 — Technical Architecture & User Guide

> **Zed Speed × Cline Autonomy × Goose Recipes × Cursor Tab × OpenCode TUI**  
> 상세 제품 요구사항 정의서는 [PRD.md](./PRD.md) 및 메인 소개서 [README.md](./README.md)를 참조하세요.

---

## 1. 시스템 아키텍처 요약

HyperAgent IDE 2.0은 VSCodium 코어 위에서 동작하는 **`hyperagent-core`** 익스텐션과 독립 실행형 **`hyperagent-cli.cjs`** 로 구성됩니다.

1. **`agentCore.js` (자율 ReAct 루프 & 7대 LLM 라우터)**
   - **Zero-Key Cloud AI 기본 내장**: API 키 없이도 실행 즉시 `https://text.pollinations.ai/openai` 게이트웨이의 코딩 모델(`openai`, `deepseek`, `deepseek-reasoning`, `mistral`)과 통신하며 OpenAI 호환 `tool_calls`를 수행합니다.
   - **7대 프로바이더 통합 지원**: `zero-key`, `openrouter`, `openai`, `gemini`, `anthropic`, `deepseek`, `ollama` 및 사내/로컬 커스텀 엔드포인트(`LM Studio`, `vLLM`)를 지원합니다.
   - **스마트 OpenRouter 진단 & 무중단 Auto-Failover**:
     - `/api/v1/auth/key`로 키 유효성 및 일일 무료 한도(1,000회/일)를 실시간 조회합니다.
     - OpenRouter가 `HTTP 429` 또는 `HTTP 402`를 반환하면 자동으로 내장 **Zero-Key Cloud AI**로 우회하여 코딩 작업을 중단 없이 완수합니다.
   - **13종 에이전트 도구**:
     - `read_file`, `write_file`, `edit_file` (들여쓰기 무시 Fuzzy 매칭), `multi_edit_file` (원자적 다중 패치 & 실패 시 자동 롤백), `list_files`, `grep_search`, `get_diagnostics` (VS Code LSP 실시간 연동), `run_command`, `open_multi_buffer`, `delegate_subagent` (`architect`/`coder`/`reviewer`/`tester`), `mcp_memory_store`, `mcp_memory_query`, `mcp_sequential_thinking`.
   - **실시간 `@Context` 멘션**: `@editor`, `@problems`, `@git`, `@tree`, `@memory`, `@file:<경로>` 자동 파싱 및 주입.

2. **`webview/index.html` & `extension.js` (고가독성 4대 메뉴 스튜디오 UI/UX)**
   - **💻 AI 코딩**: 실시간 스트리밍 응답, `<think>` 추론 블록 토글, 활성 에디터 타겟 파일 바(`🎯 타겟`), 5대 빠른 작업 칩, 코드 블록 **`[📥 에디터에 적용]`** / **`[📋 복사]`**, 자율 수정 파일 **`[📂 파일 열기]`** 원클릭 배지.
   - **⚡ 작업 서비스**: 10대 Goose 자동화 레시피 원클릭 실행, 커스텀 레시피 빌더, Zed Multi-Buffer 가상 캔버스 생성기.
   - **⏪ 타임머신**: 에이전트 파일 수정 전 자동 캡처된 체크포인트 히스토리, **`[🔍 변경사항(Diff)]`** 비교 뷰어, **`[⏪ 이 시점으로 복원]`** 롤백.
   - **⚙️ 엔진/MCP**: 프로바이더별 API 키/엔드포인트 저장, **`[🔌 연결 테스트]`**, MCP 서버 관리 및 추가.

3. **`shadowGit.js` (하이브리드 타임머신)**
   - 파일 수정 직전 원본을 `.hyperagent/checkpoints/`에 0ms로 백업하고 `index.json`에 영구 기록하며, 백그라운드 Shadow Git 커밋과 연동하여 시각적 Diff 및 1초 롤백을 제공합니다.

4. **`mcpHub.js` (JSON-RPC 2.0 MCP 클라이언트 & 영구 지식 그래프)**
   - 실제 `stdio` 자식 프로세스 JSON-RPC 2.0 핸드셰이크(`initialize` → `tools/call`)와 `.hyperagent/memory/knowledge-graph.json` 기반의 영구 지식 그래프 메모리를 제공합니다.

5. **`inlineCompletionProvider.js` (고속 FIM & Next-Edit Prediction)**
   - `CancellationToken` 디바운스 타이머와 0ms LRU 캐시로 실시간 고스트 텍스트 자동완성을 제공하며, `predictNextEditLocation()`으로 다음 수정 지점을 예측합니다.

6. **`terminalSandbox.js` (보안 샌드박스)**
   - `validateWorkspacePath()`로 워크스페이스 외부 경로 접근을 차단하고, 파괴적 쉘 명령어를 정규식 가드레일로 차단합니다.

---

## 2. 실행 및 검증 명령어

```powershell
# 데스크톱 IDE 실행
.\Launch-HyperAgent-IDE.bat

# OpenCode 헤드리스 CLI 실행
node hyperagent-cli.cjs status
node hyperagent-cli.cjs recipes
node hyperagent-cli.cjs run " 프로젝트 구조를 요약해줘"

# 9대 핵심 서브시스템 통합 테스트 실행
node test-hyperagent-full.cjs
```
