# 🏛️ 차세대 전자정부 표준프레임워크(eGovFrame 4.2) 기반 지능형 클라우드 MSA & 바이브코딩(eGov-Vibe) 플랫폼 구축 사업 — PMO 5대 핵심 산출물 통합 마스터북
> 생성일시: 2026-11-09T23:12:43.123Z | 전자정부 표준프레임워크 4.2 · 행정안전부 공공정보화사업 감리 표준 준수

# [PMO 산출물 01] 요구사항정의서 및 양방향 요구사항추적표 (RTM)

| 문서관리번호 | PMO-DELIV-2026-01 | 버전 | v2.0 (최종 검수본) | 작성일 | 2026-11-09 |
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


---

# [PMO 산출물 02] 시스템 및 클라우드 네이티브 MSA · 온톨로지 아키텍처 설계서 (SAD)

| 문서관리번호 | PMO-DELIV-2026-02 | 버전 | v2.0 (최종 검수본) | 작성일 | 2026-11-09 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **사업명** | 차세대 전자정부 표준프레임워크(eGovFrame 4.2) 기반 지능형 클라우드 MSA & 바이브코딩(eGov-Vibe) 플랫폼 구축 사업 | **아키텍처 등급** | **Grade A+ (100/100점)** | **보안 적합도** | **MOIS Grade A (우수 - 전자정부 표준 및 행안부 보안 적합) (100점)** |

---

## 1. 전체 목표 아키텍처 개요 (5-Tier eGovFrame 4.2 × Palantir 3-Layer Ontology × Base44 BaaS)

본 시스템은 **전자정부 표준프레임워크 4.2 (Spring Boot 3.x / Jakarta EE 10)**의 엄격한 5계층 표준 아키텍처와 **Palantir Foundry 3계층 온톨로지(Semantic·Kinetic·Dynamic)**, 그리고 **Base44 풀스택 BaaS & KRDS(범정부 UI/UX 디자인 시스템)**를 하나로 융합한 차세대 공공·엔터프라이즈 클라우드 아키텍처입니다.

```mermaid
flowchart TD
    subgraph UI_LAYER["1. 프레젠테이션 & KRDS 바이브 계층 (Presentation & KRDS Vibe Tier)"]
        KRDS["🏛️ KRDS 범정부 표준 웹앱 (/vibe/:domain)"]
        SDK["🧱 Base44 Universal Client SDK (/sdk/base44-sdk.js)"]
        ONT_VIEW["🌐 Palantir 3계층 온톨로지 D3.js 뷰어 (/ontology)"]
    end

    subgraph GATEWAY_LAYER["2. API 게이트웨이 & 동적 라우팅 계층 (Dynamic Tier)"]
        GW["☁️ Spring Cloud Gateway / LocalServerRunner (Port 8080)"]
        CB["🛡️ Resilience4j CircuitBreaker & RateLimiter"]
        SSE["📡 Real-Time SSE Event Stream (/api/v1/entities/:name/subscribe)"]
    end

    subgraph BIZ_LAYER["3. 전자정부 비즈니스 & 서버리스 계층 (Kinetic Tier)"]
        CTRL["@RestController (Egov*ApiController)"]
        SVC["Egov*MsaService & Egov*MsaServiceImpl (extends EgovAbstractServiceImpl)"]
        LEGO["🧩 전자정부 253 공통컴포넌트 블록 (COM-UAT-UIA · COM-SYM-CCM-CCA · COM-COP-APV)"]
        FN["⚡ Base44 Serverless Hot-Runner (functions/*.js)"]
    end

    subgraph DATA_LAYER["4. 데이터 영속성 & 실시간 MyBatis 에뮬레이터 계층 (Kinetic ↔ Semantic Tier)"]
        MAPPER["@Mapper (*MsaMapper)"]
        XML["🗄️ MyBatis Dynamic SQL (*_SQL_Mapper.xml - #{param} PreparedStatement)"]
        RLS["🔐 Base44 Row-Level Security (RLS) Policy Engine"]
    end

    subgraph SEMANTIC_LAYER["5. 시멘틱 도메인 & 스토어 계층 (Semantic Tier)"]
        VO["Java VO / DTO (*Dto.java, DefaultVO)"]
        ENT["선언형 엔티티 스키마 (entities/*.json)"]
        DDL["표준 RDBMS / In-Memory Store (COMTN_* / TB_*)"]
    end

    KRDS --> SDK
    SDK --> GW
    ONT_VIEW --> GW
    GW --> CB
    GW --> SSE
    CB --> CTRL
    CB --> FN
    CTRL --> SVC
    SVC --> LEGO
    SVC --> MAPPER
    MAPPER --> XML
    FN --> RLS
    XML --> RLS
    RLS --> VO
    RLS --> ENT
    ENT --> DDL
```

---

## 2. 전자정부 5계층 ↔ Palantir Foundry 3계층 온톨로지 매핑 현황

| 전자정부 5계층 (eGov 5-Tier) | Palantir 온톨로지 계층 | 역할 및 표준 규격 | 현재 워크스페이스 식별 자산 수 | 대표 식별 컴포넌트 |
| :--- | :---: | :--- | :---: | :--- |
| **Tier 1. 프레젠테이션 / API 진입점** | 🟠 **Dynamic Layer** | `@RestController`, OpenAPI 3.0, KRDS 웹앱, SSE 스트림 | 컨트롤러 **15개** / 엔드포인트 **6개** | `EgovCalculatorApiController`, `selectCalculatorList()`, `GET /api/v1/calculators` |
| **Tier 2. 비즈니스 서비스 계층** | 🟢 **Kinetic Layer** | `EgovAbstractServiceImpl` 상속 의무화, 트랜잭션 경계, 행정결재 상태머신 | Service **9개** / Impl **9개** | `EgovCalculatorMsaServiceImpl`, `EgovAbstractServiceImpl`, `insertCalculator()` |
| **Tier 3. 데이터 접근( 영속성 ) 계층** | 🟢 **Kinetic** ↔ 🟣 **Semantic** | `@Mapper` 인터페이스, MyBatis XML(`#{}` 바인딩 필수, `${}` 금지) | Mapper **7개** / SQL 구문 **6개** | `CalculatorMsaMapper`, `insertCalculator()`, `updateCalculator()` |
| **Tier 4. 도메인 모델 & 엔티티 스키마** | 🟣 **Semantic Layer** | Java `VO/DTO`, Base44 `entities/*.json`, 물리 DB 테이블(`TB_*`, `COMTN_*`) | VO/DTO **21개** / 테이블 **1개** / Base44 엔티티 **2개** | `CalculatorDto`, `getExpression()`, `setExpression()` |
| **Tier 5. 클라우드 네이티브 인프라** | 🟠 **Dynamic Layer** | Spring Cloud Gateway, Eureka, OpenFeign, Resilience4j, Kafka, K-PaaS Helm | 온톨로지 노드 총 **74개** / SPO 트리플 **92개** | `EgovApiGatewayApplication`, `EgovEurekaServerApplication` |

---

## 3. 클라우드 네이티브 K-PaaS 배포 및 장애 대응(Resilience) 설계

1. **API Gateway & Service Discovery**:
   - `apigateway-service` (Port 8000): 라우팅, JWT/Session 인증 필터, CORS 및 요청 속도 제한(Rate Limiting) 수행.
   - `discovery-service` (Port 8761): Netflix Eureka 기반 마이크로서비스 동적 레지스트리 및 헬스체크.
2. **CircuitBreaker & Saga Choreography**:
   - 모든 외부 연동 및 MSA 간 OpenFeign 호출에 `@CircuitBreaker(name = "...", fallbackMethod = "...")`를 적용하여 연쇄 장애(Cascading Failure) 원천 차단.
   - 도메인 상태 변경 시 `KafkaTemplate`을 통해 `egov.<domain>.events` 토픽으로 비동기 도메인 이벤트 발행.
3. **K-PaaS HPA (Horizontal Pod Autoscaler)**:
   - CPU 평균 사용률 70% 임계치 기준 최소 2 Pod ~ 최대 10 Pod 자동 확장(`values-kpaas.yaml` 및 `k8s-kpaas-deployment.yaml` 표준화).


---

# [PMO 산출물 03] 프로그램 목록서 및 클래스·컴포넌트 상세설계서 (PLD & CDD)

| 문서관리번호 | PMO-DELIV-2026-03 | 버전 | v2.0 (최종 검수본) | 작성일 | 2026-11-09 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **사업명** | 차세대 전자정부 표준프레임워크(eGovFrame 4.2) 기반 지능형 클라우드 MSA & 바이브코딩(eGov-Vibe) 플랫폼 구축 사업 | **등록 프로그램 수** | **총 66본** | **표준 준수율** | **100% (명명규칙·계층분리)** |

---

## 1. 전체 프로그램 목록서 (Program Inventory List)

| 프로그램 ID | 구분 | 프로그램/클래스명 | 소스 파일 경로 | 아키텍처 계층 | 주요 기능 및 역할 설명 | 구현상태 |
| :---: | :---: | :--- | :--- | :---: | :--- | :---: |
| **PRG-001** | Controller (API) | `EgovCalculatorApiController` | `egov-msa-generated/calculator-service/src/main/java/egovframework/msa/calculator/api/EgovCalculatorApiController.java` | Dynamic (Tier 1) | REST API 진입점 및 파라미터 검증·서킷브레이커 연동 | 완료 |
| **PRG-002** | Controller (API) | `selectCalculatorList()` | `egov-msa-generated/calculator-service/src/main/java/egovframework/msa/calculator/api/EgovCalculatorApiController.java` | Dynamic (Tier 1) | REST API 진입점 및 파라미터 검증·서킷브레이커 연동 | 완료 |
| **PRG-003** | Controller (API) | `GET /api/v1/calculators` | `egov-msa-generated/calculator-service/src/main/java/egovframework/msa/calculator/api/EgovCalculatorApiController.java` | Dynamic (Tier 1) | REST API 진입점 및 파라미터 검증·서킷브레이커 연동 | 완료 |
| **PRG-004** | Controller (API) | `selectCalculator()` | `egov-msa-generated/calculator-service/src/main/java/egovframework/msa/calculator/api/EgovCalculatorApiController.java` | Dynamic (Tier 1) | REST API 진입점 및 파라미터 검증·서킷브레이커 연동 | 완료 |
| **PRG-005** | Controller (API) | `GET /api/v1/calculators/{id}` | `egov-msa-generated/calculator-service/src/main/java/egovframework/msa/calculator/api/EgovCalculatorApiController.java` | Dynamic (Tier 1) | REST API 진입점 및 파라미터 검증·서킷브레이커 연동 | 완료 |
| **PRG-006** | Controller (API) | `insertCalculator()` | `egov-msa-generated/calculator-service/src/main/java/egovframework/msa/calculator/api/EgovCalculatorApiController.java` | Dynamic (Tier 1) | REST API 진입점 및 파라미터 검증·서킷브레이커 연동 | 완료 |
| **PRG-007** | Controller (API) | `POST /api/v1/calculators` | `egov-msa-generated/calculator-service/src/main/java/egovframework/msa/calculator/api/EgovCalculatorApiController.java` | Dynamic (Tier 1) | REST API 진입점 및 파라미터 검증·서킷브레이커 연동 | 완료 |
| **PRG-008** | Controller (API) | `updateCalculator()` | `egov-msa-generated/calculator-service/src/main/java/egovframework/msa/calculator/api/EgovCalculatorApiController.java` | Dynamic (Tier 1) | REST API 진입점 및 파라미터 검증·서킷브레이커 연동 | 완료 |
| **PRG-009** | Controller (API) | `PUT /api/v1/calculators/{id}` | `egov-msa-generated/calculator-service/src/main/java/egovframework/msa/calculator/api/EgovCalculatorApiController.java` | Dynamic (Tier 1) | REST API 진입점 및 파라미터 검증·서킷브레이커 연동 | 완료 |
| **PRG-010** | Controller (API) | `deleteCalculator()` | `egov-msa-generated/calculator-service/src/main/java/egovframework/msa/calculator/api/EgovCalculatorApiController.java` | Dynamic (Tier 1) | REST API 진입점 및 파라미터 검증·서킷브레이커 연동 | 완료 |
| **PRG-011** | Controller (API) | `DELETE /api/v1/calculators/{id}` | `egov-msa-generated/calculator-service/src/main/java/egovframework/msa/calculator/api/EgovCalculatorApiController.java` | Dynamic (Tier 1) | REST API 진입점 및 파라미터 검증·서킷브레이커 연동 | 완료 |
| **PRG-012** | Controller (API) | `calculateCalculator()` | `egov-msa-generated/calculator-service/src/main/java/egovframework/msa/calculator/api/EgovCalculatorApiController.java` | Dynamic (Tier 1) | REST API 진입점 및 파라미터 검증·서킷브레이커 연동 | 완료 |
| **PRG-013** | Controller (API) | `POST /api/v1/calculators/calculate` | `egov-msa-generated/calculator-service/src/main/java/egovframework/msa/calculator/api/EgovCalculatorApiController.java` | Dynamic (Tier 1) | REST API 진입점 및 파라미터 검증·서킷브레이커 연동 | 완료 |
| **PRG-014** | Controller (API) | `fallbackSelectList()` | `egov-msa-generated/calculator-service/src/main/java/egovframework/msa/calculator/api/EgovCalculatorApiController.java` | Dynamic (Tier 1) | REST API 진입점 및 파라미터 검증·서킷브레이커 연동 | 완료 |
| **PRG-015** | Controller (API) | `fallbackCalculate()` | `egov-msa-generated/calculator-service/src/main/java/egovframework/msa/calculator/api/EgovCalculatorApiController.java` | Dynamic (Tier 1) | REST API 진입점 및 파라미터 검증·서킷브레이커 연동 | 완료 |
| **PRG-016** | Service (Interface) | `EgovCalculatorMsaService` | `egov-msa-generated/calculator-service/src/main/java/egovframework/msa/calculator/api/EgovCalculatorApiController.java` | Kinetic (Tier 2) | 업무 비즈니스 서비스 표준 인터페이스 | 완료 |
| **PRG-017** | Service (Interface) | `selectCalculatorList()` | `egov-msa-generated/calculator-service/src/main/java/egovframework/msa/calculator/api/EgovCalculatorApiController.java` | Kinetic (Tier 2) | 업무 비즈니스 서비스 표준 인터페이스 | 완료 |
| **PRG-018** | Service (Interface) | `selectCalculatorListTotCnt()` | `egov-msa-generated/calculator-service/src/main/java/egovframework/msa/calculator/api/EgovCalculatorApiController.java` | Kinetic (Tier 2) | 업무 비즈니스 서비스 표준 인터페이스 | 완료 |
| **PRG-019** | Service (Interface) | `selectCalculator()` | `egov-msa-generated/calculator-service/src/main/java/egovframework/msa/calculator/api/EgovCalculatorApiController.java` | Kinetic (Tier 2) | 업무 비즈니스 서비스 표준 인터페이스 | 완료 |
| **PRG-020** | Service (Interface) | `insertCalculator()` | `egov-msa-generated/calculator-service/src/main/java/egovframework/msa/calculator/api/EgovCalculatorApiController.java` | Kinetic (Tier 2) | 업무 비즈니스 서비스 표준 인터페이스 | 완료 |
| **PRG-021** | Service (Interface) | `updateCalculator()` | `egov-msa-generated/calculator-service/src/main/java/egovframework/msa/calculator/api/EgovCalculatorApiController.java` | Kinetic (Tier 2) | 업무 비즈니스 서비스 표준 인터페이스 | 완료 |
| **PRG-022** | Service (Interface) | `deleteCalculator()` | `egov-msa-generated/calculator-service/src/main/java/egovframework/msa/calculator/api/EgovCalculatorApiController.java` | Kinetic (Tier 2) | 업무 비즈니스 서비스 표준 인터페이스 | 완료 |
| **PRG-023** | Service (Interface) | `calculateCalculator()` | `egov-msa-generated/calculator-service/src/main/java/egovframework/msa/calculator/api/EgovCalculatorApiController.java` | Kinetic (Tier 2) | 업무 비즈니스 서비스 표준 인터페이스 | 완료 |
| **PRG-024** | Service (Interface) | `CalculatorFeignClient` | `egov-msa-generated/calculator-service/src/main/java/egovframework/msa/calculator/client/CalculatorFeignClient.java` | Kinetic (Tier 2) | 업무 비즈니스 서비스 표준 인터페이스 | 완료 |
| **PRG-025** | ServiceImpl (Biz) | `EgovCalculatorMsaServiceImpl` | `egov-msa-generated/calculator-service/src/main/java/egovframework/msa/calculator/service/impl/EgovCalculatorMsaServiceImpl.java` | Kinetic (Tier 2) | EgovAbstractServiceImpl 상속 비즈니스 구현체 | 완료 |
| **PRG-026** | ServiceImpl (Biz) | `EgovAbstractServiceImpl` | `egov-msa-generated/calculator-service/src/main/java/egovframework/msa/calculator/service/impl/EgovCalculatorMsaServiceImpl.java` | Kinetic (Tier 2) | EgovAbstractServiceImpl 상속 비즈니스 구현체 | 완료 |
| **PRG-027** | ServiceImpl (Biz) | `insertCalculator()` | `egov-msa-generated/calculator-service/src/main/java/egovframework/msa/calculator/service/impl/EgovCalculatorMsaServiceImpl.java` | Kinetic (Tier 2) | EgovAbstractServiceImpl 상속 비즈니스 구현체 | 완료 |
| **PRG-028** | ServiceImpl (Biz) | `updateCalculator()` | `egov-msa-generated/calculator-service/src/main/java/egovframework/msa/calculator/service/impl/EgovCalculatorMsaServiceImpl.java` | Kinetic (Tier 2) | EgovAbstractServiceImpl 상속 비즈니스 구현체 | 완료 |
| **PRG-029** | ServiceImpl (Biz) | `deleteCalculator()` | `egov-msa-generated/calculator-service/src/main/java/egovframework/msa/calculator/service/impl/EgovCalculatorMsaServiceImpl.java` | Kinetic (Tier 2) | EgovAbstractServiceImpl 상속 비즈니스 구현체 | 완료 |
| **PRG-030** | ServiceImpl (Biz) | `selectCalculator()` | `egov-msa-generated/calculator-service/src/main/java/egovframework/msa/calculator/service/impl/EgovCalculatorMsaServiceImpl.java` | Kinetic (Tier 2) | EgovAbstractServiceImpl 상속 비즈니스 구현체 | 완료 |
| **PRG-031** | ServiceImpl (Biz) | `selectCalculatorList()` | `egov-msa-generated/calculator-service/src/main/java/egovframework/msa/calculator/service/impl/EgovCalculatorMsaServiceImpl.java` | Kinetic (Tier 2) | EgovAbstractServiceImpl 상속 비즈니스 구현체 | 완료 |
| **PRG-032** | ServiceImpl (Biz) | `selectCalculatorListTotCnt()` | `egov-msa-generated/calculator-service/src/main/java/egovframework/msa/calculator/service/impl/EgovCalculatorMsaServiceImpl.java` | Kinetic (Tier 2) | EgovAbstractServiceImpl 상속 비즈니스 구현체 | 완료 |
| **PRG-033** | ServiceImpl (Biz) | `calculateCalculator()` | `egov-msa-generated/calculator-service/src/main/java/egovframework/msa/calculator/service/impl/EgovCalculatorMsaServiceImpl.java` | Kinetic (Tier 2) | EgovAbstractServiceImpl 상속 비즈니스 구현체 | 완료 |
| **PRG-034** | Mapper (DAO) | `CalculatorMsaMapper` | `egov-msa-generated/calculator-service/src/main/java/egovframework/msa/calculator/service/impl/CalculatorMsaMapper.java` | Kinetic (Tier 3) | @Mapper 기반 MyBatis 데이터 접근 인터페이스 | 완료 |
| **PRG-035** | Mapper (DAO) | `insertCalculator()` | `egov-msa-generated/calculator-service/src/main/java/egovframework/msa/calculator/service/impl/EgovCalculatorMsaServiceImpl.java` | Kinetic (Tier 3) | @Mapper 기반 MyBatis 데이터 접근 인터페이스 | 완료 |
| **PRG-036** | Mapper (DAO) | `updateCalculator()` | `egov-msa-generated/calculator-service/src/main/java/egovframework/msa/calculator/service/impl/EgovCalculatorMsaServiceImpl.java` | Kinetic (Tier 3) | @Mapper 기반 MyBatis 데이터 접근 인터페이스 | 완료 |
| **PRG-037** | Mapper (DAO) | `deleteCalculator()` | `egov-msa-generated/calculator-service/src/main/java/egovframework/msa/calculator/service/impl/EgovCalculatorMsaServiceImpl.java` | Kinetic (Tier 3) | @Mapper 기반 MyBatis 데이터 접근 인터페이스 | 완료 |
| **PRG-038** | Mapper (DAO) | `selectCalculator()` | `egov-msa-generated/calculator-service/src/main/java/egovframework/msa/calculator/service/impl/EgovCalculatorMsaServiceImpl.java` | Kinetic (Tier 3) | @Mapper 기반 MyBatis 데이터 접근 인터페이스 | 완료 |
| **PRG-039** | Mapper (DAO) | `selectCalculatorList()` | `egov-msa-generated/calculator-service/src/main/java/egovframework/msa/calculator/service/impl/EgovCalculatorMsaServiceImpl.java` | Kinetic (Tier 3) | @Mapper 기반 MyBatis 데이터 접근 인터페이스 | 완료 |
| **PRG-040** | Mapper (DAO) | `selectCalculatorListTotCnt()` | `egov-msa-generated/calculator-service/src/main/java/egovframework/msa/calculator/service/impl/EgovCalculatorMsaServiceImpl.java` | Kinetic (Tier 3) | @Mapper 기반 MyBatis 데이터 접근 인터페이스 | 완료 |
| **PRG-041** | VO / DTO (Model) | `CalculatorDto` | `egov-msa-generated/calculator-service/src/main/java/egovframework/msa/calculator/service/CalculatorDto.java` | Semantic (Tier 4) | 도메인 데이터 전송 객체 및 직렬화 모델 | 완료 |
| **PRG-042** | VO / DTO (Model) | `getExpression()` | `egov-msa-generated/calculator-service/src/main/java/egovframework/msa/calculator/service/CalculatorDto.java` | Semantic (Tier 4) | 도메인 데이터 전송 객체 및 직렬화 모델 | 완료 |
| **PRG-043** | VO / DTO (Model) | `setExpression()` | `egov-msa-generated/calculator-service/src/main/java/egovframework/msa/calculator/service/CalculatorDto.java` | Semantic (Tier 4) | 도메인 데이터 전송 객체 및 직렬화 모델 | 완료 |
| **PRG-044** | VO / DTO (Model) | `getOperand1()` | `egov-msa-generated/calculator-service/src/main/java/egovframework/msa/calculator/service/CalculatorDto.java` | Semantic (Tier 4) | 도메인 데이터 전송 객체 및 직렬화 모델 | 완료 |
| **PRG-045** | VO / DTO (Model) | `setOperand1()` | `egov-msa-generated/calculator-service/src/main/java/egovframework/msa/calculator/service/CalculatorDto.java` | Semantic (Tier 4) | 도메인 데이터 전송 객체 및 직렬화 모델 | 완료 |
| **PRG-046** | VO / DTO (Model) | `getOperand2()` | `egov-msa-generated/calculator-service/src/main/java/egovframework/msa/calculator/service/CalculatorDto.java` | Semantic (Tier 4) | 도메인 데이터 전송 객체 및 직렬화 모델 | 완료 |
| **PRG-047** | VO / DTO (Model) | `setOperand2()` | `egov-msa-generated/calculator-service/src/main/java/egovframework/msa/calculator/service/CalculatorDto.java` | Semantic (Tier 4) | 도메인 데이터 전송 객체 및 직렬화 모델 | 완료 |
| **PRG-048** | VO / DTO (Model) | `getOperation()` | `egov-msa-generated/calculator-service/src/main/java/egovframework/msa/calculator/service/CalculatorDto.java` | Semantic (Tier 4) | 도메인 데이터 전송 객체 및 직렬화 모델 | 완료 |
| **PRG-049** | VO / DTO (Model) | `setOperation()` | `egov-msa-generated/calculator-service/src/main/java/egovframework/msa/calculator/service/CalculatorDto.java` | Semantic (Tier 4) | 도메인 데이터 전송 객체 및 직렬화 모델 | 완료 |
| **PRG-050** | VO / DTO (Model) | `getResult()` | `egov-msa-generated/calculator-service/src/main/java/egovframework/msa/calculator/service/CalculatorDto.java` | Semantic (Tier 4) | 도메인 데이터 전송 객체 및 직렬화 모델 | 완료 |
| **PRG-051** | VO / DTO (Model) | `setResult()` | `egov-msa-generated/calculator-service/src/main/java/egovframework/msa/calculator/service/CalculatorDto.java` | Semantic (Tier 4) | 도메인 데이터 전송 객체 및 직렬화 모델 | 완료 |
| **PRG-052** | VO / DTO (Model) | `getPageIndex()` | `egov-msa-generated/calculator-service/src/main/java/egovframework/msa/calculator/service/CalculatorDto.java` | Semantic (Tier 4) | 도메인 데이터 전송 객체 및 직렬화 모델 | 완료 |
| **PRG-053** | VO / DTO (Model) | `setPageIndex()` | `egov-msa-generated/calculator-service/src/main/java/egovframework/msa/calculator/service/CalculatorDto.java` | Semantic (Tier 4) | 도메인 데이터 전송 객체 및 직렬화 모델 | 완료 |
| **PRG-054** | VO / DTO (Model) | `getPageUnit()` | `egov-msa-generated/calculator-service/src/main/java/egovframework/msa/calculator/service/CalculatorDto.java` | Semantic (Tier 4) | 도메인 데이터 전송 객체 및 직렬화 모델 | 완료 |
| **PRG-055** | VO / DTO (Model) | `setPageUnit()` | `egov-msa-generated/calculator-service/src/main/java/egovframework/msa/calculator/service/CalculatorDto.java` | Semantic (Tier 4) | 도메인 데이터 전송 객체 및 직렬화 모델 | 완료 |
| **PRG-056** | VO / DTO (Model) | `getFirstIndex()` | `egov-msa-generated/calculator-service/src/main/java/egovframework/msa/calculator/service/CalculatorDto.java` | Semantic (Tier 4) | 도메인 데이터 전송 객체 및 직렬화 모델 | 완료 |
| **PRG-057** | VO / DTO (Model) | `setFirstIndex()` | `egov-msa-generated/calculator-service/src/main/java/egovframework/msa/calculator/service/CalculatorDto.java` | Semantic (Tier 4) | 도메인 데이터 전송 객체 및 직렬화 모델 | 완료 |
| **PRG-058** | VO / DTO (Model) | `getRecordCountPerPage()` | `egov-msa-generated/calculator-service/src/main/java/egovframework/msa/calculator/service/CalculatorDto.java` | Semantic (Tier 4) | 도메인 데이터 전송 객체 및 직렬화 모델 | 완료 |
| **PRG-059** | VO / DTO (Model) | `setRecordCountPerPage()` | `egov-msa-generated/calculator-service/src/main/java/egovframework/msa/calculator/service/CalculatorDto.java` | Semantic (Tier 4) | 도메인 데이터 전송 객체 및 직렬화 모델 | 완료 |
| **PRG-060** | VO / DTO (Model) | `getSearchKeyword()` | `egov-msa-generated/calculator-service/src/main/java/egovframework/msa/calculator/service/CalculatorDto.java` | Semantic (Tier 4) | 도메인 데이터 전송 객체 및 직렬화 모델 | 완료 |
| **PRG-061** | VO / DTO (Model) | `setSearchKeyword()` | `egov-msa-generated/calculator-service/src/main/java/egovframework/msa/calculator/service/CalculatorDto.java` | Semantic (Tier 4) | 도메인 데이터 전송 객체 및 직렬화 모델 | 완료 |
| **PRG-062** | Core Engine | `EgovEngine` | `hyperagent-data/extensions/hyperagent-core/egovEngine.js` | Kinetic | 전자정부 4.x CRUD/MSA 스캐폴딩·253 공통컴포넌트·행안부 47 시큐어코딩 감사·자동치유 엔진 | 완료 |
| **PRG-063** | Core Engine | `EgovVibeEngine` | `hyperagent-data/extensions/hyperagent-core/egovVibeEngine.js` | Kinetic / Dynamic | 전자정부 특화 바이브코딩 6대 고도화 엔진 (KRDS 앱·MyBatis 에뮬레이터·Click-to-Vibe) | 완료 |
| **PRG-064** | Core Engine | `Base44Engine` | `hyperagent-data/extensions/hyperagent-core/base44Engine.js` | Semantic / Kinetic | 선언형 엔티티(RLS/SSE)·범용 클라이언트 SDK·Core Integrations·서버리스 함수·계약 검증기 | 완료 |
| **PRG-065** | Core Engine | `OntologyEngine` | `hyperagent-data/extensions/hyperagent-core/ontologyGraph.js` | Semantic / Kinetic / Dynamic | Palantir Foundry 3계층 온톨로지·SPO 트리플·Blast Radius·eGov 5계층 브릿지 | 완료 |
| **PRG-066** | Core Engine | `LocalServerRunner` | `hyperagent-data/extensions/hyperagent-core/localServerRunner.js` | Dynamic | 무설치 실시간 코딩 엔진 서버 및 동적 REST/SSE/KRDS 라우터 | 완료 |

---

## 2. 핵심 계층별 클래스 상세설계 (Class Detailed Design)

```mermaid
classDiagram
    class EgovAbstractServiceImpl {
        <<eGovFrame Standard>>
        #egovLogger: Logger
        #leaveaTrace(String msgKey)
    }
    class EgovWelfareOrderApiController {
        -EgovWelfareOrderMsaService welfareOrderMsaService
        +selectWelfareOrderList(WelfareOrderDto) ResponseEntity
        +insertWelfareOrder(WelfareOrderDto) ResponseEntity
        +updateWelfareOrder(String id, WelfareOrderDto) ResponseEntity
        +deleteWelfareOrder(String id) ResponseEntity
        +fallbackWelfareOrder(WelfareOrderDto, Throwable) ResponseEntity
    }
    class EgovWelfareOrderMsaService {
        <<interface>>
        +selectWelfareOrderList(WelfareOrderDto) List~WelfareOrderDto~
        +selectWelfareOrderListTotCnt(WelfareOrderDto) int
        +insertWelfareOrder(WelfareOrderDto) int
        +updateWelfareOrder(WelfareOrderDto) int
        +deleteWelfareOrder(WelfareOrderDto) int
    }
    class EgovWelfareOrderMsaServiceImpl {
        -WelfareOrderMsaMapper welfareOrderMsaMapper
        -WelfareOrderEventPublisher eventPublisher
        +selectWelfareOrderList(WelfareOrderDto) List~WelfareOrderDto~
        +insertWelfareOrder(WelfareOrderDto) int
        +updateWelfareOrder(WelfareOrderDto) int
        +deleteWelfareOrder(WelfareOrderDto) int
    }
    class WelfareOrderMsaMapper {
        <<@Mapper>>
        +selectWelfareOrderList(WelfareOrderDto) List~WelfareOrderDto~
        +insertWelfareOrder(WelfareOrderDto) int
        +updateWelfareOrder(WelfareOrderDto) int
        +deleteWelfareOrder(WelfareOrderDto) int
    }
    class WelfareOrderDto {
        -String orderId
        -String citizenId
        -String serviceCode
        -int supportAmount
        -String status
    }

    EgovWelfareOrderApiController --> EgovWelfareOrderMsaService : DI (@RequiredArgsConstructor)
    EgovWelfareOrderMsaService <|.. EgovWelfareOrderMsaServiceImpl : implements
    EgovAbstractServiceImpl <|-- EgovWelfareOrderMsaServiceImpl : extends (표준 의무)
    EgovWelfareOrderMsaServiceImpl --> WelfareOrderMsaMapper : calls
    WelfareOrderMsaMapper ..> WelfareOrderDto : binds (#{param})
```

---

## 3. 전자정부 253개 공통컴포넌트 표준 연계 명세

| 공통컴포넌트 코드 | 컴포넌트 한글명 | 표준 패키지 경로 | 바이브코딩 / MSA 연계 기능 |
| :---: | :--- | :--- | :--- |
| **COM-UAT-UIA** | 일반로그인 / 통합인증 | `egovframework.com.uat.uia.web.EgovLoginController` | JWT/세션 기반 사용자 컨텍스트 추출 및 Base44 RLS(`ADMIN`/`USER`) 정책 강제 |
| **COM-SYM-CCM-CCA** | 공통코드관리 | `egovframework.com.sym.ccm.cca.service.EgovCcmCmmnCodeManageService` | `COM001`(처리상태), `COM002`(긴급도), `COM003`(관할지역) 코드 조회 및 KRDS UI 자동 바인딩 |
| **COM-CML-FUP** | 파일업로드/다운로드 | `egovframework.com.cmm.service.EgovFileMngUtil` | 민원/신청 증빙서류 다중 파일 업로드 및 정형 데이터 자동 추출(`ExtractDataFromUploadedFile`) |
| **COM-COP-APV** | 전자결재/승인워크플로우 | `egovframework.com.cop.apv.service.EgovApprovalManageService` | `DRAFT → SUBMITTED → IN_REVIEW → APPROVED / REJECTED` 상태전이 및 행정감사 로그 기록 |
| **COM-COP-BBS** | 통합게시판/코멘트 | `egovframework.com.cop.bbs.service.EgovArticleService` | 안건별 심사관 검토 의견 및 민원 피드백 기록 |


---

# [PMO 산출물 04] 데이터베이스 테이블 정의서 및 논리/물리 ERD · 표준 코드 명세서 (TDD & ERD)

| 문서관리번호 | PMO-DELIV-2026-04 | 버전 | v2.0 (최종 검수본) | 작성일 | 2026-11-09 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **사업명** | 차세대 전자정부 표준프레임워크(eGovFrame 4.2) 기반 지능형 클라우드 MSA & 바이브코딩(eGov-Vibe) 플랫폼 구축 사업 | **설계 테이블 수** | **총 3개 테이블 (공통코드·감사이력 포함)** | **데이터 보안** | **MyBatis `#{}` & Base44 RLS 적용** |

---

## 1. 핵심 도메인 논리/물리 데이터 모델 (ERD)

```mermaid
erDiagram
    COMTCCMMNCODE ||--o{ TB_DOMAIN_ENTITY : "공통코드 참조 (COM001/COM003)"
    COMTN_USER ||--o{ TB_DOMAIN_ENTITY : "신청/등록 (CREATED_BY)"
    TB_DOMAIN_ENTITY ||--o{ COMTN_AUDIT_TRAIL : "행정결재 상태전이 감사기록"

    COMTCCMMNCODE {
        varchar CODE_ID PK "공통코드 그룹ID (COM001~003)"
        varchar CODE PK "상세코드 (DRAFT/SUBMITTED/APPROVED)"
        varchar CODE_NM "코드 한글명"
        char USE_AT "사용여부 (Y/N)"
    }

    TB_DOMAIN_ENTITY {
        varchar ID PK "식별번호 (Primary Key)"
        varchar APPLICANT_NM "신청자/담당자명"
        varchar BIZ_REG_NO "사업자/식별번호"
        varchar TITLE "신청/업무 제목"
        numeric APPLY_AMOUNT "신청/지원 금액"
        numeric VAT_AMOUNT "부가세/수수료 자동계산"
        varchar REGION_CD FK "관할지역 코드 (COM003)"
        varchar STATUS_CD FK "처리상태 코드 (COM001)"
        varchar CREATED_BY FK "최초 등록자 ID (RLS)"
        varchar CREATED_DATE "등록일시"
    }

    COMTN_AUDIT_TRAIL {
        varchar AUDIT_ID PK "감사로그 식별자"
        varchar DOMAIN_NAME "대상 도메인명"
        varchar RECORD_ID FK "대상 레코드 ID"
        varchar NEXT_STATUS "전이 후 상태코드"
        varchar ACTOR "결재 처리자"
        varchar TIMESTAMP "처리일시"
    }
```

---

## 2. 엔티티 및 물리 테이블 상세 정의서

### 2.1 테이블 정의서: `TB_POLICY_FUND_APPLY` (PolicyFundApply 전자정부 서비스)

- **엔티티명**: `PolicyFundApply` (`entities/PolicyFundApply.json`)
- **Row-Level Security (RLS) 정책**:
  - 조회(`read`): `public`
  - 생성(`create`): `authenticated`
  - 수정(`update`): `$user.id == created_by || $user.role == "ADMIN"`
  - 삭제(`delete`): `$user.role == "ADMIN" || $user.id == created_by`

| 순번 | 물리 컬럼명 (Column) | 논리/VO 필드명 | 데이터 타입 | PK/FK | NULL 허용 | 기본값 | 한글 설명 및 제약조건 |
| :---: | :--- | :--- | :---: | :---: | :---: | :---: | :--- |
| 1 | `ID` | `id` | `VARCHAR(64)` | PK | NOT NULL | UUID 자동생성 | 고유 식별자 |
| 2 | `REQ_ID` | `reqId` | `VARCHAR(255)` | - | NULL | - | 신청번호  |
| 3 | `APPLICANT_NM` | `applicantNm` | `VARCHAR(255)` | - | NULL | - | 신청자(대표자)명  |
| 4 | `BIZ_REG_NO` | `bizRegNo` | `VARCHAR(255)` | - | NULL | - | 사업자/식별번호  |
| 5 | `TITLE` | `title` | `VARCHAR(255)` | - | NULL | - | 신청제목  |
| 6 | `APPLY_AMOUNT` | `applyAmount` | `NUMERIC(15, 2)` | - | NULL | - | 신청금액(원)  |
| 7 | `REGION_CD` | `regionCd` | `VARCHAR(255)` | - | NULL | - | 관할지역  |
| 8 | `STATUS_CD` | `statusCd` | `VARCHAR(255)` | - | NULL | - | 처리상태  |
| 9 | `CREATED_DATE` | `created_date` | `VARCHAR(40)` | - | NOT NULL | SYSDATE | 최초 등록일시 (ISO-8601) |
| 10 | `UPDATED_DATE` | `updated_date` | `VARCHAR(40)` | - | NOT NULL | SYSDATE | 최종 수정일시 (ISO-8601) |
| 11 | `CREATED_BY` | `created_by` | `VARCHAR(100)` | - | NOT NULL | 세션 사용자ID | 최초 등록자 ID (RLS 소유자 검증용) |

---

### 2.2 테이블 정의서: `TB_WORKSPACE_APP` (맞춤형업무서비스)

- **엔티티명**: `WorkspaceApp` (`entities/WorkspaceApp.json`)
- **Row-Level Security (RLS) 정책**:
  - 조회(`read`): `public`
  - 생성(`create`): `authenticated`
  - 수정(`update`): `$user.id == created_by || $user.role == "ADMIN"`
  - 삭제(`delete`): `$user.role == "ADMIN" || $user.id == created_by`

| 순번 | 물리 컬럼명 (Column) | 논리/VO 필드명 | 데이터 타입 | PK/FK | NULL 허용 | 기본값 | 한글 설명 및 제약조건 |
| :---: | :--- | :--- | :---: | :---: | :---: | :---: | :--- |
| 1 | `ID` | `id` | `VARCHAR(64)` | PK | NOT NULL | UUID 자동생성 | 고유 식별자 |
| 2 | `ITEM_ID` | `itemId` | `VARCHAR(255)` | - | NULL | - | 항목ID  |
| 3 | `ITEM_NAME` | `itemName` | `VARCHAR(255)` | - | NULL | - | 항목명  |
| 4 | `QUANTITY` | `quantity` | `NUMERIC(15, 2)` | - | NULL | - | 수량  |
| 5 | `STATUS_CD` | `statusCd` | `VARCHAR(255)` | - | NULL | - | 상태코드  |
| 6 | `CREATED_DATE` | `created_date` | `VARCHAR(40)` | - | NOT NULL | SYSDATE | 최초 등록일시 (ISO-8601) |
| 7 | `UPDATED_DATE` | `updated_date` | `VARCHAR(40)` | - | NOT NULL | SYSDATE | 최종 수정일시 (ISO-8601) |
| 8 | `CREATED_BY` | `created_by` | `VARCHAR(100)` | - | NOT NULL | 세션 사용자ID | 최초 등록자 ID (RLS 소유자 검증용) |


---

## 3. 전자정부 표준 공통코드 (`ComDefaultCodeVO`) 정의

| 코드그룹 ID | 코드그룹명 | 상세코드 (`CODE`) | 상세코드 한글명 (`CODE_NM`) | KRDS UI 배지 색상 | 사용여부 |
| :---: | :--- | :---: | :--- | :---: | :---: |
| **COM001** | 전자정부 행정결재 처리상태 | `DRAFT` | 임시저장 | `#64748b` | Y |
| **COM001** | 전자정부 행정결재 처리상태 | `SUBMITTED` | 접수완료 | `#0284c7` | Y |
| **COM001** | 전자정부 행정결재 처리상태 | `IN_REVIEW` | 심사중 | `#d97706` | Y |
| **COM001** | 전자정부 행정결재 처리상태 | `APPROVED` | 승인완료 | `#059669` | Y |
| **COM001** | 전자정부 행정결재 처리상태 | `REJECTED` | 반려 | `#dc2626` | Y |
| **COM002** | 안건 긴급도 분류코드 | `URGENT` / `NORMAL` / `LOW` | 긴급처리 / 일반처리 / 연기검토 | `#dc2626` ~ `#64748b` | Y |
| **COM003** | 관할 광역자치단체 코드 | `SEOUL` / `SEJONG` / `DAEJEON` / `BUSAN` | 서울특별시 / 세종특별자치시 / 대전광역시 / 부산광역시 | `#3b82f6` ~ `#f59e0b` | Y |

---

## 4. 자동 동기화된 표준 SQL DDL 스크립트 (`entities/base44-synced-schema.sql`)

```sql
-- Base44 <-> eGovFrame 4.x Synchronized DDL Schema
-- Generated at 2026-11-09T23:12:42.982Z

CREATE TABLE IF NOT EXISTS TB_POLICY_FUND_APPLY (
    ID VARCHAR(64) PRIMARY KEY,
    REQ_ID VARCHAR(255),
    APPLICANT_NM VARCHAR(255),
    BIZ_REG_NO VARCHAR(255),
    TITLE VARCHAR(255),
    APPLY_AMOUNT NUMERIC(15, 2),
    REGION_CD VARCHAR(255),
    STATUS_CD VARCHAR(255),
    CREATED_DATE VARCHAR(40),
    UPDATED_DATE VARCHAR(40),
    CREATED_BY VARCHAR(100)
);

CREATE TABLE IF NOT EXISTS TB_WORKSPACE_APP (
    ID VARCHAR(64) PRIMARY KEY,
    ITEM_ID VARCHAR(255),
    ITEM_NAME VARCHAR(255),
    QUANTITY NUMERIC(15, 2),
    STATUS_CD VARCHAR(255),
    CREATED_DATE VARCHAR(40),
    UPDATED_DATE VARCHAR(40),
    CREATED_BY VARCHAR(100)
);
```


---

# [PMO 산출물 05] 통합 인터페이스(REST API) 명세서 및 행정안전부 시큐어코딩·품질 감리 검증 결과서 (ISD & QAR)

| 문서관리번호 | PMO-DELIV-2026-05 | 버전 | v2.0 (최종 검수본) | 작성일 | 2026-11-09 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **사업명** | 차세대 전자정부 표준프레임워크(eGovFrame 4.2) 기반 지능형 클라우드 MSA & 바이브코딩(eGov-Vibe) 플랫폼 구축 사업 | **시큐어코딩 점수** | **100/100점 (Grade A (우수 - 전자정부 표준 및 행안부 보안 적합))** | **통합 테스트 결과** | **22/22 Suites 100% 통과** |

---

## 1. 통합 RESTful API 및 이벤트 인터페이스 명세서 (OpenAPI 3.0 표준)

| 인터페이스 ID | HTTP Method | URI 엔드포인트 | 인터페이스 기능 명칭 | 요청 포맷 (Request) | 응답 포맷 (Response) | 보안 및 장애대응 정책 |
| :---: | :---: | :--- | :--- | :--- | :--- | :--- |
| **IF-VIBE-001** | `POST` | `/api/v1/vibe/compile` | 원프롬프트 eGov 4.x 풀스택 + KRDS 웹앱 + 시드 데이터 컴파일 | JSON (`prompt`, `domainName`) | JSON (`krdsAppUrl`, `guardrail`, `deliverables`) | JWT / Session |
| **IF-VIBE-002** | `POST` | `/api/v1/vibe/click-to-vibe` | Visual Click-to-Vibe 6계층(UI·VO·ServiceImpl·XML·DDL·Entity) 동시 수정 | JSON (`domainName`, `targetField`, `mutationPrompt`) | JSON (`mutatedFiles`, `addedField`, `guardrail`) | JWT / Session |
| **IF-VIBE-003** | `POST` | `/api/v1/vibe/mybatis/execute` | 무설치 MyBatis Dynamic SQL (`*_SQL_Mapper.xml`) 실시간 파싱·실행 | JSON (`domainName`, `statementId`, `params`) | JSON (`telemetry`, `data`) | PreparedStatement (`#{}`) |
| **IF-VIBE-004** | `POST` | `/api/v1/vibe/compose-block` | 전자정부 253 공통컴포넌트 레고 블록(`COM-UAT-UIA` 등) 즉시 장착 | JSON (`domainName`, `blockCode`) | JSON (`block`, `activeBlocks`) | JWT / Session |
| **IF-VIBE-005** | `POST` | `/api/v1/vibe/workflow-transition` | 전자결재(`COM-COP-APV`) 상태전이 및 감사추적(`AuditTrail`) 기록 | JSON (`domainName`, `recordId`, `nextStatus`) | JSON (`updatedRecord`, `auditEntry`) | ADMIN Role |
| **IF-B44-001** | `GET/POST/PUT/DELETE` | `/api/v1/entities/:name` | Base44 선언형 엔티티 CRUD·필터·정렬·페이징 API | JSON Record / Query Params | JSON (`data`, `totalCount`) | Base44 RLS Policy |
| **IF-B44-002** | `GET` | `/api/v1/entities/:name/subscribe` | 엔티티 실시간 변경 스트리밍 구독 (Server-Sent Events) | EventSource Stream | `text/event-stream` (`created`/`updated`/`deleted`) | Base44 RLS Policy |
| **IF-B44-003** | `POST` | `/api/v1/integrations/Core/:action` | Base44 Core Integrations (`InvokeLLM`, `UploadFile`, `ExtractDataFromUploadedFile`, `SendEmail`, `GenerateImage`) | JSON (`prompt`, `response_json_schema` 등) | 정형 JSON Schema 응답 | Bearer Token |
| **IF-B44-004** | `POST` | `/api/v1/functions/:name` | Base44 핫-리로드 서버리스 백엔드 함수(`functions/*.js`) 실행 | JSON Payload | JSON (`status`, `result`) | VM Sandbox + RLS |
| **IF-ONT-001** | `GET` | `/api/v1/ontology/egov-bridge` | 전자정부 5계층 ↔ Palantir 3계층 온톨로지 지식그래프 및 인과 트리플 조회 | Query (`path`) | JSON (`integrityScore`, `graph`, `architectureTier`) | Public / Internal |
| **IF-MSA-001** | `GET` | `GET /api/v1/calculators` | 워크스페이스 도메인 컨트롤러(`EgovApiController`) 엔드포인트 | JSON / PathVariable | `ResponseEntity<Map>` | Resilience4j CircuitBreaker |
| **IF-MSA-002** | `GET` | `GET /api/v1/calculators/{id}` | 워크스페이스 도메인 컨트롤러(`EgovApiController`) 엔드포인트 | JSON / PathVariable | `ResponseEntity<Map>` | Resilience4j CircuitBreaker |
| **IF-MSA-003** | `GET` | `POST /api/v1/calculators` | 워크스페이스 도메인 컨트롤러(`EgovApiController`) 엔드포인트 | JSON / PathVariable | `ResponseEntity<Map>` | Resilience4j CircuitBreaker |
| **IF-MSA-004** | `GET` | `PUT /api/v1/calculators/{id}` | 워크스페이스 도메인 컨트롤러(`EgovApiController`) 엔드포인트 | JSON / PathVariable | `ResponseEntity<Map>` | Resilience4j CircuitBreaker |
| **IF-MSA-005** | `GET` | `DELETE /api/v1/calculators/{id}` | 워크스페이스 도메인 컨트롤러(`EgovApiController`) 엔드포인트 | JSON / PathVariable | `ResponseEntity<Map>` | Resilience4j CircuitBreaker |
| **IF-MSA-006** | `GET` | `POST /api/v1/calculators/calculate` | 워크스페이스 도메인 컨트롤러(`EgovApiController`) 엔드포인트 | JSON / PathVariable | `ResponseEntity<Map>` | Resilience4j CircuitBreaker |

---

## 2. 행정안전부 47개 시큐어코딩 & 전자정부 4.2 표준 준수 감리 결과

- **진단 대상**: 워크스페이스 내 전체 Java(`16개 파일`), MyBatis SQL Mapper XML, 설정 파일
- **종합 보안 점수**: **100 / 100점 (등급: A (우수 - 전자정부 표준 및 행안부 보안 적합))**
- **취약점 발견 현황**: CRITICAL **0건**, WARNING **0건**

| 점검 항목 코드 | 행정안전부 시큐어코딩 / 전자정부 표준 점검 항목 | 적용 및 검증 내용 | 판정 |
| :---: | :--- | :--- | :---: |
| **MOIS-SQL-01** | SQL 인젝션(SQL Injection) 보안약점 제거 | 모든 MyBatis XML 내 `${}` 문자열 결합 사용 금지, 100% `#{param}` PreparedStatement 바인딩 적용 | ✅ 적합 |
| **MOIS-ERR-02** | 오류 메시지 통한 정보노출(`e.printStackTrace()`) 차단 | 표준 SLF4J `LOGGER.error()` 및 `EgovAbstractServiceImpl` 로거로 일원화 | ✅ 적합 |
| **MOIS-XSS-03** | 크로스사이트 스크립팅(XSS) 및 경로 순회(Path Traversal) 방지 | 입출력 이스케이프 및 `terminalSandbox` / 파일 경로 경계 검증 강제 | ✅ 적합 |
| **EGOV-STD-01** | 전자정부 서비스 구현체 `EgovAbstractServiceImpl` 상속 의무 준수 | 모든 `*ServiceImpl.java` 클래스가 `EgovAbstractServiceImpl`을 표준 상속 | ✅ 적합 |
| **EGOV-STD-02** | Spring Boot 3 / Jakarta EE 10 (`jakarta.annotation.Resource`, `jakarta.validation`) 호환성 | 레거시 `javax.*` 패키지를 `jakarta.*` 네임스페이스로 100% 표준화 | ✅ 적합 |
| **EGOV-STD-03** | 5계층 관심사 분리 (`Controller → Service → ServiceImpl → @Mapper → MyBatis XML`) | 컨트롤러의 Mapper 직접 참조 0건 (아키텍처 무결성 점수 **100점**) | ✅ 적합 |

---

## 3. 자동화 품질 검증 (22대 전 영역 테스트 스위트 & JUnit 5 테스트 결과)

| 스위트 번호 | 검증 영역 (Test Suite Name) | 주요 검증 항목 | 판정 결과 |
| :---: | :--- | :--- | :---: |
| **SUITE 01 ~ 09** | 코어 에이전트·샌드박스·MCP·Dual Mode·Shadow Git·멀티버퍼·LLM 라우터 | 49개 에이전트 툴, Plan 모드 쓰기 잠금, 스냅샷 롤백, 멀티에이전트 스웜 | ✅ PASS |
| **SUITE 10 ~ 15** | 전자정부 4.x 엔진·253 공통컴포넌트·클라우드 MSA 14종·K-PaaS·JUnit5·24대 공식 레포 | CRUD 9종, MSA 14종, 시큐어코딩 100점, K-PaaS Helm 차트, JUnit 5 + MockMvc | ✅ PASS |
| **SUITE 16 ~ 20** | Vercel agent-browser·무설치 로컬 서버·Palantir 3계층 온톨로지·eGov 5계층 브릿지 | 접근성 트리 자동화, 동적 REST API, SPO 트리플, Blast Radius, 5계층 매핑 | ✅ PASS |
| **SUITE 21** | Base44 Full-Stack BaaS 6대 핵심 기능 | 엔티티+RLS+SSE, 범용 클라이언트 SDK, Core Integrations, 서버리스 함수, 계약 자가치유 | ✅ PASS |
| **SUITE 22** | eGovFrame 4.x 특화 바이브코딩 (`eGov-Vibe`) 6대 고도화 엔진 | 원프롬프트 풀스택+KRDS 웹앱, MyBatis 실시간 에뮬레이터, 253 레고 블록, Click-to-Vibe 6계층 동기화 | ✅ PASS |
