# 🏛️ 전자정부 표준프레임워크 4.x & 클라우드 MSA 공공 SI 표준 산출물 (감리 제출용)

- **생성 일시**: 2026-12-05T09:40:17.940Z
- **대상 경로**: `examples/egov-cloud-msa-showcase`
- **생성 엔진**: HyperAgent IDE 2.0 eGovFrame 4.x & K-PaaS Cloud MSA Engine

---

## 1. 프로그램 목록서 (Program Inventory — 총 8본)

| 프로그램 ID | 프로그램 물리명 | 구분 | 소스 파일 경로 | 라인 수 |
|:---:|---|---|---|---:|
| `PGM-001` | **application** | 클라우드/K-PaaS 매니페스트 | `examples/egov-cloud-msa-showcase/kpaas-cluster/apigateway-service/src/main/resources/application.yml` | 35 |
| `PGM-002` | **Chart** | 클라우드/K-PaaS 매니페스트 | `examples/egov-cloud-msa-showcase/kpaas-cluster/helm-kpaas-chart/Chart.yaml` | 11 |
| `PGM-003` | **values-kpaas** | 클라우드/K-PaaS 매니페스트 | `examples/egov-cloud-msa-showcase/kpaas-cluster/helm-kpaas-chart/values-kpaas.yaml` | 28 |
| `PGM-004` | **prometheus-egov-msa** | 클라우드/K-PaaS 매니페스트 | `examples/egov-cloud-msa-showcase/kpaas-cluster/observability/prometheus-egov-msa.yml` | 9 |
| `PGM-005` | **docker-compose.msa** | 클라우드/K-PaaS 매니페스트 | `examples/egov-cloud-msa-showcase/welfare-service/docker-compose.msa.yml` | 30 |
| `PGM-006` | **gateway-route-welfare** | 클라우드/K-PaaS 매니페스트 | `examples/egov-cloud-msa-showcase/welfare-service/gateway-route-welfare.yml` | 16 |
| `PGM-007` | **k8s-kpaas-deployment** | 클라우드/K-PaaS 매니페스트 | `examples/egov-cloud-msa-showcase/welfare-service/k8s-kpaas-deployment.yaml` | 81 |
| `PGM-008` | **application-msa** | 클라우드/K-PaaS 매니페스트 | `examples/egov-cloud-msa-showcase/welfare-service/src/main/resources/application-msa.yml` | 48 |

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
  GW --> MSA_0["☁️ auth-service (1 API)"]
  MSA_0 --> DB_0[("🗄️ COMVNUSERMASTER")]
  MSA_0 <--> Kafka
  GW --> MSA_1["☁️ board-service (1 API)"]
  MSA_1 --> DB_1[("🗄️ COMTNBBS, COMTNBBSMASTER")]
  MSA_1 <--> Kafka
  GW --> MSA_2["☁️ cmmncode-service (1 API)"]
  MSA_2 --> DB_2[("🗄️ COMTCCMMNCODE, COMTCCMMNDETAILCODE")]
  MSA_2 <--> Kafka
```
