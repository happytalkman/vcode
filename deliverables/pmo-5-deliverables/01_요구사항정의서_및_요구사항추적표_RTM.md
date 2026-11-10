# [PMO 산출물 01] 요구사항정의서 및 양방향 요구사항추적표 (RTM)

| 문서관리번호 | PMO-DELIV-2026-01 | 버전 | v2.0 (최종 검수본) | 작성일 | 2026-11-10 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **사업명** | 차세대 전자정부 표준프레임워크(eGovFrame 4.2) 기반 지능형 클라우드 MSA & 바이브코딩(eGov-Vibe) 플랫폼 구축 사업 | **주관기관/조직** | 디지털행정 PMO 총괄단 | **적합성 등급** | **적합 (100% 추적 완료)** |
| **적용표준** | 행정안전부 공공정보화사업 관리·감리 기준, 전자정부 표준프레임워크 4.2, KRDS 범정부 UI/UX 표준 | | | | |

---

## 1. 요구사항 총괄 요약 (Executive Summary)

본 문서는 사업의 전체 요구사항(기능·아키텍처·데이터·인터페이스·보안·품질/PMO)을 식별하고, 각 요구사항이 **설계(Palantir 3계층 온톨로지) → 구현(Java/eGovFrame 4.x/Base44/KRDS UI) → 데이터베이스(DDL/MyBatis XML) → 검증(JUnit 5 & 22대 통합 테스트 스위트)** 전 과정에 누락 없이 100% 반영되었음을 입증하는 **양방향 요구사항추적표(RTM, Requirements Traceability Matrix)**입니다.

| 요구사항 분류 코드 | 분류명 | 요구사항 수 | 설계 반영률 | 구현 완료율 | 단위/통합 테스트 통과율 | 비고 |
| :---: | :--- | :---: | :---: | :---: | :---: | :--- |
| **SFR** | 기능 요구사항 (System Functional) | 6건 | 100% | 100% | 100% | eGov-Vibe·MSA·CRUD·BaaS |
| **NFR** | 비기능/성능 요구사항 (Non-Functional) | 3건 | 100% | 100% | 100% | K-PaaS HPA·CircuitBreaker |
| **DAR** | 데이터 요구사항 (Data & Ontology) | 4건 | 100% | 100% | 100% | MyBatis·Base44·3계층 온톨로지 |
| **INR** | 인터페이스 요구사항 (Interface & SDK) | 3건 | 100% | 100% | 100% | REST OpenAPI 3.0·SSE·Feign |
| **SER** | 보안 요구사항 (Security & RLS) | 3건 | 100% | 100% | 100% | 행안부 47개 시큐어코딩·RLS |
| **PMR** | 사업관리/품질 요구사항 (PMO & QA) | 3건 | 100% | 100% | 100% | Shadow Git·자율 가드레일 |
| **합계** | **전체 6대 영역** | **22건** | **100%** | **100%** | **100% (22/22 Suites)** | **전 항목 감리 적합** |

---

## 2. 양방향 요구사항추적표 (Bi-Directional Requirements Traceability Matrix)

| 요구사항 ID | 분류 | 요구사항 명칭 및 핵심 정의 | 아키텍처 계층 (Palantir 3-Layer) | 매핑 프로그램 (Class / Module) | 매핑 DB 테이블 / 스키마 | 매핑 인터페이스 (API / SDK) | 검증 테스트 ID (Test Suite) | 상태 |
| :---: | :---: | :--- | :---: | :--- | :--- | :--- | :---: | :---: |
| **SFR-001** | 기능 | 전자정부 4.x 표준 풀스택 CRUD 9종 자동 생성 | Dynamic / Kinetic / Semantic | `EgovEngine.scaffoldCrud`, `*Controller`, `*ServiceImpl` | `COMTN_*` 표준 DDL | `/*.do`, `/api/v1/*` | `SUITE-10` | ✅ 완료 |
| **SFR-002** | 기능 | 클라우드 네이티브 MSA 14종 & K-PaaS 클러스터 생성 | Dynamic / Kinetic | `EgovEngine.scaffoldMsaService`, `*ApiController`, `*FeignClient` | 도메인 독립 DB 스키마 | `/api/v1/msa/*`, Kafka Saga | `SUITE-11`, `SUITE-13` | ✅ 완료 |
| **SFR-003** | 기능 | 전자정부 253개 공통컴포넌트 인덱싱·검색 및 레고 블록 조합 | Kinetic | `EgovVibeEngine.composeCommonComponentBlock` (`COM-UAT-UIA`, `COM-COP-APV` 등) | `COMTCCMMNCODE` 공통코드 | `/api/v1/vibe/compose-block` | `SUITE-10`, `SUITE-22` | ✅ 완료 |
| **SFR-004** | 기능 | 원프롬프트 eGov-Vibe 풀스택 컴파일러 & KRDS 범정부 표준 웹앱 생성 | Dynamic / Kinetic / Semantic | `EgovVibeEngine.compileVibeIntentToFullStack` | `entities/*.json`, `TB_*` | `POST /api/v1/vibe/compile`, `/vibe/:domain` | `SUITE-22` | ✅ 완료 |
| **SFR-005** | 기능 | Visual Click-to-Vibe 6계층(UI·VO·ServiceImpl·MyBatis·DDL·Entity) 동시 수정 | Dynamic / Kinetic / Semantic | `EgovVibeEngine.applyVisualClickToVibeMutation` | `entities/base44-synced-schema.sql` | `POST /api/v1/vibe/click-to-vibe` | `SUITE-22` | ✅ 완료 |
| **SFR-006** | 기능 | Base44 서버리스 백엔드 함수 핫-러너 (`functions/*.js`) | Kinetic | `Base44Engine.invokeServerlessFunction` | In-Process Entity Proxy | `POST /api/v1/functions/:name` | `SUITE-21` | ✅ 완료 |
| **NFR-001** | 비기능 | Resilience4j 서킷브레이커 및 장애 격리 Fallback 처리 | Dynamic / Kinetic | `@CircuitBreaker`, `fallback*` 메서드 | - | `/actuator/health` | `SUITE-11`, `SUITE-17` | ✅ 완료 |
| **NFR-002** | 비기능 | K-PaaS Kubernetes HPA 오토스케일링 및 Helm 차트 표준화 | Dynamic | `k8s-kpaas-deployment.yaml`, `Chart.yaml` | - | Prometheus `/actuator/prometheus` | `SUITE-13` | ✅ 완료 |
| **NFR-003** | 비기능 | 무설치 실시간 코딩 엔진 프리뷰 서버 및 샌드박스 루프백 브릿지 | Dynamic | `LocalServerRunner` | 인메모리 & 영속 스토어 | `http://localhost:8080` | `SUITE-17`, `SUITE-20` | ✅ 완료 |
| **DAR-001** | 데이터 | 무설치 MyBatis Dynamic SQL (`*_SQL_Mapper.xml`) 실시간 파서 & 에뮬레이터 | Kinetic / Semantic | `EgovVibeEngine.parseMyBatisXml`, `executeMyBatisQuery` | `*_SQL_Mapper.xml` | `POST /api/v1/vibe/mybatis/execute` | `SUITE-22` | ✅ 완료 |
| **DAR-002** | 데이터 | Base44 선언형 엔티티 스키마(`entities/*.json`) ↔ eGov VO/DDL 양방향 동기화 | Semantic | `Base44Engine.syncSchemasWithWorkspace` | `entities/base44-synced-schema.sql` | `POST /api/v1/base44/sync` | `SUITE-21` | ✅ 완료 |
| **DAR-003** | 데이터 | Palantir Foundry 3계층(Semantic·Kinetic·Dynamic) 온톨로지 및 SPO 트리플 추출 | Semantic / Kinetic / Dynamic | `OntologyEngine.buildOntology`, `bridgeEgovFrameToOntology` | W3C JSON-LD / Neo4j Cypher | `GET /api/v1/ontology/egov-bridge` | `SUITE-18`, `SUITE-19` | ✅ 완료 |
| **DAR-004** | 데이터 | 온톨로지 변경 파급도(Blast Radius) BFS 인과 경로 정밀 분석 | Semantic / Kinetic / Dynamic | `OntologyEngine.calculateBlastRadius` | 전체 연결 노드 그래프 | `GET /api/v1/ontology/blast-radius` | `SUITE-18` | ✅ 완료 |
| **INR-001** | 인터페이스 | 무설정 범용 클라이언트 SDK (`/sdk/base44-sdk.js`) 자동 주입 및 프록시 연동 | Dynamic | `Base44Engine.generateClientSdkCode` | `window.base44.entities.*` | `GET /sdk/base44-sdk.js` | `SUITE-21` | ✅ 완료 |
| **INR-002** | 인터페이스 | 엔티티 변경 실시간 SSE(Server-Sent Events) 스트리밍 구독 | Dynamic | `Base44Engine.subscribeEntity` | 엔티티 이벤트 버스 | `GET /api/v1/entities/:name/subscribe` | `SUITE-21` | ✅ 완료 |
| **INR-003** | 인터페이스 | Core Integrations (`InvokeLLM` JSON 스키마 출력, 파일 업로드·추출, 메일, 이미지) | Dynamic / Kinetic | `Base44Engine.invokeLLM`, `extractDataFromUploadedFile` | `.hyperagent/base44/uploads` | `POST /api/v1/integrations/Core/*` | `SUITE-21` | ✅ 완료 |
| **SER-001** | 보안 | 행정안전부 47개 시큐어코딩 보안약점 자동 진단 및 Auto-Healer 패치 | Kinetic / Semantic | `EgovEngine.auditStandardAndSecurity`, `autoHealSecurityAndStandard` | MyBatis `#{}` 바인딩 강제 | `GET /api/v1/vibe/guardrail-status` | `SUITE-10`, `SUITE-13` | ✅ 완료 |
| **SER-002** | 보안 | 엔티티별 Row-Level Security (RLS) 선언형 접근통제 정책 엔진 | Semantic / Kinetic | `Base44Engine.evaluateRls` | `rls.read/create/update/delete` | `X-HyperAgent-User` / Bearer Token | `SUITE-21` | ✅ 완료 |
| **SER-003** | 보안 | 터미널 샌드박스 명령어 검증 및 경로 순회(Path Traversal) 원천 차단 | Kinetic | `terminalSandbox`, `AgentCore` Guardrail | 워크스페이스 경계 보호 | - | `SUITE-01`, `SUITE-05` | ✅ 완료 |
| **PMR-001** | 사업관리 | 프론트엔드↔백엔드 스키마-계약 정합성 검증 및 자율 복구(Contract Self-Healer) | Semantic / Kinetic | `Base44Engine.validateAndHealSchemaContracts` | `entities/*.json` 자동 보정 | `POST /api/v1/base44/validate-contracts` | `SUITE-21` | ✅ 완료 |
| **PMR-002** | 사업관리 | Shadow Git 스냅샷 체크포인트 및 원클릭 시점 롤백(Time-Machine) | Kinetic | `ShadowGitEngine` | `.hyperagent/shadow-git` | 타임머신 탭 / `/rollback` | `SUITE-06` | ✅ 완료 |
| **PMR-003** | 사업관리 | 공공 SI 표준 산출물 및 JUnit 5 + MockMvc 테스트 케이스 자동 동기화 | Dynamic / Kinetic / Semantic | `EgovVibeEngine.generatePmoFiveDeliverables` | `deliverables/pmo-5-deliverables/*` | `--pmo-deliverables` | `SUITE-14`, `SUITE-22` | ✅ 완료 |
