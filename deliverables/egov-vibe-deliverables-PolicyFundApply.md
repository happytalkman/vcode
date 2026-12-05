# 🏛️ 전자정부 표준프레임워크 4.x & 클라우드 MSA 공공 SI 표준 산출물 (감리 제출용)

- **생성 일시**: 2026-12-05T06:34:10.022Z
- **대상 경로**: `egov-msa-generated/policyfundapply-service`
- **생성 엔진**: HyperAgent IDE 2.0 eGovFrame 4.x & K-PaaS Cloud MSA Engine

---

## 1. 프로그램 목록서 (Program Inventory — 총 5본)

| 프로그램 ID | 프로그램 물리명 | 구분 | 소스 파일 경로 | 라인 수 |
|:---:|---|---|---|---:|
| `PGM-001` | **docker-compose.msa** | 클라우드/K-PaaS 매니페스트 | `egov-msa-generated/policyfundapply-service/docker-compose.msa.yml` | 30 |
| `PGM-002` | **gateway-route-policyfundapply** | 클라우드/K-PaaS 매니페스트 | `egov-msa-generated/policyfundapply-service/gateway-route-policyfundapply.yml` | 16 |
| `PGM-003` | **k8s-kpaas-deployment** | 클라우드/K-PaaS 매니페스트 | `egov-msa-generated/policyfundapply-service/k8s-kpaas-deployment.yaml` | 81 |
| `PGM-004` | **application-msa** | 클라우드/K-PaaS 매니페스트 | `egov-msa-generated/policyfundapply-service/src/main/resources/application-msa.yml` | 48 |
| `PGM-005` | **PolicyFundApply_MSA_SQL_Mapper** | MyBatis SQL 매퍼 | `egov-msa-generated/policyfundapply-service/src/main/resources/egovframework/mapper/policyfundapply/PolicyFundApply_MSA_SQL_Mapper.xml` | 58 |

---

## 2. 클래스 및 서비스 상세설계서 (Class & Method Specification — 총 0개)

| 클래스명 | 패키지 | 아키텍처 역할 | 주요 공개 메서드 (Operations) |
|---|---|---|---|
| - | - | - | - |

---

## 3. REST API 및 URL 인터페이스 명세서 (Interface Specification — 총 0개)

| 인터페이스 ID | HTTP 메서드 | URI 엔드포인트 | 담당 컨트롤러 | 프로토콜 / 포맷 |
|:---:|:---:|---|---|---|
| - | - | - | - | - |

---

## 4. 데이터베이스 테이블 정의서 요약 (DB Schema Specification — 총 0개)

| 테이블 물리명 | 컬럼 수 | 주요 컬럼 구성 | DDL 파일 경로 |
|---|---:|---|---|
| `COMTN_SAMPLE` | 5 | `SAMPLE_ID, SAMPLE_NM, USE_AT` | 표준 DDL 템플릿 |

---

## 5. 클라우드 네이티브 MSA & K-PaaS 아키텍처 설계도 (Bounded Contexts)

```mermaid
flowchart TD
  Client["🌐 사용자 / 행정포털 프론트엔드"] --> GW["🛡️ Spring Cloud Gateway (apigateway-service)"]
  GW --> Eureka["🧭 Eureka Discovery & Config Server"]
  Kafka[["📨 Kafka / Event Saga Bus"]]
  GW --> MSA_0["☁️ policyfundapply-service (0 API)"]
  MSA_0 --> DB_0[("🗄️ COMTN_POLICYFUNDAPPLY")]
  MSA_0 <--> Kafka
```
