# [PMO 산출물 02] 시스템 및 클라우드 네이티브 MSA · 온톨로지 아키텍처 설계서 (SAD)

| 문서관리번호 | PMO-DELIV-2026-02 | 버전 | v2.0 (최종 검수본) | 작성일 | 2026-11-10 |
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
| **Tier 4. 도메인 모델 & 엔티티 스키마** | 🟣 **Semantic Layer** | Java `VO/DTO`, Base44 `entities/*.json`, 물리 DB 테이블(`TB_*`, `COMTN_*`) | VO/DTO **21개** / 테이블 **1개** / Base44 엔티티 **1개** | `CalculatorDto`, `getExpression()`, `setExpression()` |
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
