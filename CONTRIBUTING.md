# 🤝 전자정부 표준 AI 코딩 엔진 기여 가이드 (Contributing Guide)

> **"누구나 5분 만에 참여하는 전자정부 표준프레임워크(eGovFramework) & Vercel agent-browser AI 코딩 엔진 오픈소스 프로젝트"**

환영합니다! **HyperAgent**는 대한민국 공공 소프트웨어 생태계의 표준인 [eGovFramework 공식 GitHub (24대 레포지토리)](https://github.com/eGovFramework) 전체 영역과 [Vercel agent-browser](https://github.com/vercel-labs/agent-browser)의 초경량 브라우저 자동화 기술을 융합한 차세대 AI 코딩 엔진입니다.

주니어 개발자부터 공공 SI 엔지니어, 오픈소스 기여자까지 **누구나 쉽게 코딩 엔진을 사용하고 개발에 참여**할 수 있도록 본 가이드를 제공합니다.

---

## 🧭 목차
1. [프로젝트 비전 및 핵심 가치](#1-프로젝트-비전-및-핵심-가치)
2. [5분 퀵스타트 (로컬 개발 환경 설정)](#2-5분-퀵스타트-로컬-개발-환경-설정)
3. [전자정부 24대 공식 레포지토리 아키텍처 매트릭스](#3-전자정부-24대-공식-레포지토리-아키텍처-매트릭스)
4. [Vercel agent-browser 웹 브라우저 QA 엔진](#4-vercel-agent-browser-웹-브라우저-qa-엔진)
5. [33대 자율 에이전트 도구 생태계](#5-33대-자율-에이전트-도구-생태계)
6. [신규 기능 기여 워크플로우](#6-신규-기능-기여-워크플로우)
7. [자동화 테스트 및 회귀 검증](#7-자동화-테스트-및-회귀-검증)
8. [커밋 및 Pull Request (PR) 가이드라인](#8-커밋-및-pull-request-pr-가이드라인)

---

## 1. 프로젝트 비전 및 핵심 가치
- **장벽 없는 참여 (Zero-Barrier)**: API 키 없이도 즉시 작동하는 Zero-Key AI 엔진(`zero-key/openai`) 기본 탑재.
- **전 도메인 커버리지**: 전자정부 공식 24대 깃허브 레포지토리(실행환경, 공통컴포넌트, 클라우드 MSA, 템플릿, AI·RAG, 모바일 Flutter, DevTools, 문서) 100% 반영.
- **Vercel agent-browser 적용**: 무거운 HTML 대신 초경량 접근성 트리(`@ref`) 기반 브라우저 조작으로 AI 프롬프트 토큰 90% 절약 및 대민 서비스 무결성 검증.
- **행안부 시큐어코딩 47개 항목 준수**: MyBatis `${}` 방어, 표준 클래스 상속 자동 치유(Auto-Healer) 및 공공 SI 감리 산출물 5종 자동화.

---

## 2. 5분 퀵스타트 (로컬 개발 환경 설정)

### 필수 요구 사항
- **Node.js**: v18.0.0 이상 (LTS 권장, v20/v22/v24 완벽 호환)
- **Git**: 최신 버전
- **IDE**: VS Code 또는 VSCodium (선택 사항 - 헤드리스 CLI만으로도 전 기능 동작)

### 설치 및 실행
```bash
# 1. 저장소 클론
git clone https://github.com/happytalkman/vcode.git
cd vcode

# 2. 풀스위트 자동화 테스트 실행 (16개 스위트 100% 검증)
node test-hyperagent-full.cjs

# 3. 헤드리스 터미널 CLI 실행
node bin/hyperagent-cli.js --tui

# 4. VS Code / VSCodium IDE 실행 (원클릭 파워셸 스크립트)
./launch-ide.ps1
```

---

## 3. 전자정부 24대 공식 레포지토리 아키텍처 매트릭스

HyperAgent는 공식 깃허브 조직(`github.com/eGovFramework`)의 전체 24개 레포지토리를 레지스트리(`egovRepoRegistry.js`)로 관리하며, 원클릭 스타터 생성과 shallow-clone을 지원합니다.

| 분류 | 공식 레포지토리명 | 기술 스택 | 스타터 지원 |
|:---:|---|---|:---:|
| 🎨 표준템플릿 | `egovframe-template-simple-react` (262★) | React 18 · Vite · JWT | `react-fullstack` |
| 🎨 표준템플릿 | `egovframe-template-simple-backend` (97★) | Spring Boot 3 · Swagger | `react-fullstack` |
| 🤖 AI·MCP | `egovframe-ai-rag` (19★) | Spring AI · LangChain4j | `ai-rag` |
| 🤖 AI·MCP | `egovframe-mcp-search-upload-data` (1★) | Model Context Protocol | `ai-rag` |
| ☁️ 클라우드MSA | `egovframe-msa-edu` (166★) | Spring Cloud · Eureka · Kafka | `cloud-msa` |
| ☁️ 클라우드MSA | `egovframe-operating-environment-msa` (3★) | Istio Mesh · Jaeger OTel | `cloud-msa` |
| 📦 공통컴포넌트 | `egovframe-common-components` (78★) | Spring MVC · 253개 컴포넌트 | `common-crud` |
| 📦 공통컴포넌트 | `egovframe-msa-common-components` (13★) | Spring Boot 3 MSA | `common-crud` |
| 📱 모바일 | `egovframe-mobile-device-api` (2★) | Flutter 3 · GPS · Camera | `mobile-flutter` |
| ⚡ 실행환경 | `egovframe-runtime` (49★) | Core/Persistence/Batch | `runtime-core` |
| ⚡ 실행환경 | `egovframe-ex-cloud-data-stream` (1★) | Spring Cloud Stream | `cloud-stream` |
| 🛠️ 개발도구 | `egovframe-vscode-initializr` (10★) | VS Code Extension | `initializr` |

### CLI에서 공식 레포지토리 스타터 즉시 생성:
```bash
# 공식 React 템플릿 기반 스타터 생성
node bin/hyperagent-cli.js --egov-init egovframe-template-simple-react:Welfare:대민복지포털

# 공식 AI RAG 템플릿 기반 스타터 생성
node bin/hyperagent-cli.js --egov-init egovframe-ai-rag:WelfareQnA:복지상담AI
```

---

## 4. Vercel agent-browser 웹 브라우저 QA 엔진

HyperAgent는 [Vercel `agent-browser`](https://github.com/vercel-labs/agent-browser) 규격을 프로젝트 코어에 완전히 결합했습니다:
- **초경량 접근성 트리**: 복잡한 HTML 돔 대신 `- button "제출하기" [ref=@e6]` 형태의 의미론적 요소 트리 파싱.
- **고유 Ref 식별자 조작**: `@e1`, `@e2` 등의 식별자로 `click`, `fill`, `hover`, `read`, `screenshot` 조작.
- **전자정부 E2E 무결성 검증**: 복지포털 신청서 제출, React SPA 메뉴 이동, Swagger API 조회를 AI 에이전트가 자율 검증.

### CLI 브라우저 테스트 실행:
```bash
# 복지포털 신청 시나리오 E2E 자동 검증
node bin/hyperagent-cli.js --browser-test welfare

# React SPA 시나리오 E2E 자동 검증
node bin/hyperagent-cli.js --browser-test react

# 특정 웹 사이트 열기 및 접근성 스냅샷 수집
node bin/hyperagent-cli.js --browser-open http://localhost:3000
node bin/hyperagent-cli.js --browser-snapshot
```

---

## 5. 33대 자율 에이전트 도구 생태계

HyperAgent 코어(`agentCore.js`)는 총 33개의 전문 도구를 탑재하고 있습니다:

1. **파일 및 코드 분석 (7종)**: `read_file`, `write_file`, `edit_file`, `multi_edit_file`, `list_directory`, `grep_search`, `get_diagnostics`
2. **에이전트 조율 및 터미널 (2종)**: `delegate_subagent`, `run_terminal_command`
3. **전자정부 표준 CRUD & 공통컴포넌트 (4종)**: `egov_search_component`, `egov_scaffold_crud`, `egov_import_component`, `egov_security_audit`
4. **전자정부 클라우드 MSA & K-PaaS (5종)**: `egov_scaffold_msa`, `egov_monolith_to_msa`, `analyze_code_graph`, `egov_scaffold_msa_cluster`, `egov_generate_msa_tests`
5. **보안 치유 및 공공 감리 (2종)**: `egov_auto_heal_security`, `egov_generate_deliverables`
6. **24대 공식 레포지토리 허브 (2종)**: `egov_list_official_repos`, `egov_init_official_repo`
7. **Vercel agent-browser 브라우저 자동화 (7종)**: `browser_open`, `browser_snapshot`, `browser_click`, `browser_fill`, `browser_screenshot`, `browser_read`, `browser_close`
8. **MCP 메모리 및 리소스 (4종)**: `mcp_workspace_stats`, `mcp_fetch_remote_resource`, `mcp_memory_store`, `mcp_memory_query`

---

## 6. 신규 기능 기여 워크플로우

1. **새로운 공통컴포넌트 추가**:
   - `hyperagent-data/extensions/hyperagent-core/egovEngine.js`의 `EGOV_KNOWN_COMPONENTS`에 정의 추가.
2. **새로운 전자정부 스타터 템플릿 추가**:
   - `hyperagent-data/extensions/hyperagent-core/egovRepoRegistry.js`의 `EGOV_OFFICIAL_REPOS` 및 `initFromOfficialRepo`에 스캐폴딩 템플릿 등록.
3. **새로운 브라우저 자동화 시나리오 추가**:
   - `hyperagent-data/extensions/hyperagent-core/agentBrowser.js`의 `_generateSyntheticEgovPage` 및 `runEgovVerification`에 검증 시나리오 작성.
4. **새로운 원클릭 레시피 추가**:
   - `recipes/` 디렉토리에 JSON 파일 생성 (`recipes/my-custom-recipe.json`).

---

## 7. 자동화 테스트 및 회귀 검증

모든 코드 변경은 프로젝트 루트의 종합 회귀 테스트를 통과해야 합니다.

```bash
# 16개 핵심 기능 스위트 전체 실행
node test-hyperagent-full.cjs
```

테스트 커버리지 항목:
- Suite 1~5: Shadow Git, Goose Recipes, Zero-Key LLM, Cline ReAct, Multi-Buffer
- Suite 6~9: eGov 공통컴포넌트, 표준 CRUD, 행안부 시큐어코딩 감사, 클라우드 MSA 14종
- Suite 10~14: Strangler-Fig 전환, AST 코드 그래프, 보안 자동 치유, 감리 산출물 5종, JUnit 5/MockMvc
- Suite 15: 공식 24대 GitHub 레포지토리 레지스트리 & 멀티도메인 Initializr 검증
- Suite 16: Vercel agent-browser 통합 및 초경량 접근성 스냅샷 엔진 검증

---

## 8. 커밋 및 Pull Request (PR) 가이드라인

### 커밋 메시지 컨벤션
- `feat:` 새로운 기능 (예: `feat: add vercel agent-browser integration`)
- `fix:` 버그 수정 (예: `fix: resolve egov abstract service impl check`)
- `docs:` 문서 수정 (예: `docs: update contributing guide for 24 official repos`)
- `test:` 테스트 추가 및 수정 (예: `test: add suite 16 for agent browser`)

### PR 체크리스트
- [ ] `node test-hyperagent-full.cjs`를 실행하여 16/16 스위트가 모두 통과하는지 확인했는가?
- [ ] 새로 추가된 코드에 적절한 주석 및 한글 설명이 포함되어 있는가?
- [ ] PRD 및 README 문서와 일치하는가?

기여해 주셔서 대단히 감사합니다! 공공 소프트웨어의 혁신을 함께 만들어갑시다. 🚀

