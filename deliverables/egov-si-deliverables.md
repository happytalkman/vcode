# 🏛️ 전자정부 표준프레임워크 4.x & 클라우드 MSA 공공 SI 표준 산출물 (감리 제출용)

- **생성 일시**: 2026-10-29T12:44:41.318Z
- **대상 경로**: `.`
- **생성 엔진**: HyperAgent IDE 2.0 eGovFrame 4.x & K-PaaS Cloud MSA Engine

---

## 1. 프로그램 목록서 (Program Inventory — 총 68본)

| 프로그램 ID | 프로그램 물리명 | 구분 | 소스 파일 경로 | 라인 수 |
|:---:|---|---|---|---:|
| `PGM-001` | **PipelineAutobaseliningConfig** | 클라우드/K-PaaS 매니페스트 | `.config/1espt/PipelineAutobaseliningConfig.yml` | 22 |
| `PGM-002` | **configuration.dsc** | 클라우드/K-PaaS 매니페스트 | `.configurations/configuration.dsc.yaml` | 57 |
| `PGM-003` | **config** | 클라우드/K-PaaS 매니페스트 | `.github/ISSUE_TEMPLATE/config.yml` | 2 |
| `PGM-004` | **hyperagent-ci** | 클라우드/K-PaaS 매니페스트 | `.github/workflows/hyperagent-ci.yml` | 26 |
| `PGM-005` | **triage** | 클라우드/K-PaaS 매니페스트 | `.github/workflows/triage.yml` | 61 |
| `PGM-006` | **cli-build-alpine** | 클라우드/K-PaaS 매니페스트 | `build/azure-pipelines/alpine/cli-build-alpine.yml` | 109 |
| `PGM-007` | **product-build-alpine** | 클라우드/K-PaaS 매니페스트 | `build/azure-pipelines/alpine/product-build-alpine.yml` | 183 |
| `PGM-008` | **cli-apply-patches** | 클라우드/K-PaaS 매니페스트 | `build/azure-pipelines/cli/cli-apply-patches.yml` | 9 |
| `PGM-009` | **cli-compile** | 클라우드/K-PaaS 매니페스트 | `build/azure-pipelines/cli/cli-compile.yml` | 164 |
| `PGM-010` | **cli-darwin-sign** | 클라우드/K-PaaS 매니페스트 | `build/azure-pipelines/cli/cli-darwin-sign.yml` | 62 |
| `PGM-011` | **cli-win32-sign** | 클라우드/K-PaaS 매니페스트 | `build/azure-pipelines/cli/cli-win32-sign.yml` | 71 |
| `PGM-012` | **install-rust-posix** | 클라우드/K-PaaS 매니페스트 | `build/azure-pipelines/cli/install-rust-posix.yml` | 52 |
| `PGM-013` | **install-rust-win32** | 클라우드/K-PaaS 매니페스트 | `build/azure-pipelines/cli/install-rust-win32.yml` | 52 |
| `PGM-014` | **test** | 클라우드/K-PaaS 매니페스트 | `build/azure-pipelines/cli/test.yml` | 11 |
| `PGM-015` | **install-builtin-extensions** | 클라우드/K-PaaS 매니페스트 | `build/azure-pipelines/common/install-builtin-extensions.yml` | 25 |
| `PGM-016` | **cli-build-darwin** | 클라우드/K-PaaS 매니페스트 | `build/azure-pipelines/darwin/cli-build-darwin.yml` | 89 |
| `PGM-017` | **product-build-darwin-cli-sign** | 클라우드/K-PaaS 매니페스트 | `build/azure-pipelines/darwin/product-build-darwin-cli-sign.yml` | 67 |
| `PGM-018` | **product-build-darwin-sign** | 클라우드/K-PaaS 매니페스트 | `build/azure-pipelines/darwin/product-build-darwin-sign.yml` | 82 |
| `PGM-019` | **product-build-darwin-test** | 클라우드/K-PaaS 매니페스트 | `build/azure-pipelines/darwin/product-build-darwin-test.yml` | 205 |
| `PGM-020` | **product-build-darwin-universal** | 클라우드/K-PaaS 매니페스트 | `build/azure-pipelines/darwin/product-build-darwin-universal.yml` | 101 |
| `PGM-021` | **product-build-darwin** | 클라우드/K-PaaS 매니페스트 | `build/azure-pipelines/darwin/product-build-darwin.yml` | 260 |
| `PGM-022` | **download-distro** | 클라우드/K-PaaS 매니페스트 | `build/azure-pipelines/distro/download-distro.yml` | 56 |
| `PGM-023` | **distro-build** | 클라우드/K-PaaS 매니페스트 | `build/azure-pipelines/distro-build.yml` | 17 |
| `PGM-024` | **cli-build-linux** | 클라우드/K-PaaS 매니페스트 | `build/azure-pipelines/linux/cli-build-linux.yml` | 160 |
| `PGM-025` | **product-build-linux-test** | 클라우드/K-PaaS 매니페스트 | `build/azure-pipelines/linux/product-build-linux-test.yml` | 251 |
| `PGM-026` | **product-build-linux** | 클라우드/K-PaaS 매니페스트 | `build/azure-pipelines/linux/product-build-linux.yml` | 437 |
| `PGM-027` | **snap-build-linux** | 클라우드/K-PaaS 매니페스트 | `build/azure-pipelines/linux/snap-build-linux.yml` | 65 |
| `PGM-028` | **product-build-pr-cache-linux** | 클라우드/K-PaaS 매니페스트 | `build/azure-pipelines/oss/product-build-pr-cache-linux.yml` | 77 |
| `PGM-029` | **product-build-pr-cache-win32** | 클라우드/K-PaaS 매니페스트 | `build/azure-pipelines/oss/product-build-pr-cache-win32.yml` | 72 |
| `PGM-030` | **product-build-pr** | 클라우드/K-PaaS 매니페스트 | `build/azure-pipelines/product-build-pr.yml` | 213 |
| `PGM-031` | **product-build** | 클라우드/K-PaaS 매니페스트 | `build/azure-pipelines/product-build.yml` | 785 |
| `PGM-032` | **product-compile** | 클라우드/K-PaaS 매니페스트 | `build/azure-pipelines/product-compile.yml` | 177 |
| `PGM-033` | **product-npm-package-validate** | 클라우드/K-PaaS 매니페스트 | `build/azure-pipelines/product-npm-package-validate.yml` | 95 |
| `PGM-034` | **product-publish** | 클라우드/K-PaaS 매니페스트 | `build/azure-pipelines/product-publish.yml` | 137 |
| `PGM-035` | **product-release** | 클라우드/K-PaaS 매니페스트 | `build/azure-pipelines/product-release.yml` | 35 |
| `PGM-036` | **publish-types** | 클라우드/K-PaaS 매니페스트 | `build/azure-pipelines/publish-types/publish-types.yml` | 85 |
| `PGM-037` | **product-build-web** | 클라우드/K-PaaS 매니페스트 | `build/azure-pipelines/web/product-build-web.yml` | 174 |
| `PGM-038` | **cli-build-win32** | 클라우드/K-PaaS 매니페스트 | `build/azure-pipelines/win32/cli-build-win32.yml` | 92 |
| `PGM-039` | **product-build-win32-cli-sign** | 클라우드/K-PaaS 매니페스트 | `build/azure-pipelines/win32/product-build-win32-cli-sign.yml` | 64 |
| `PGM-040` | **product-build-win32-test** | 클라우드/K-PaaS 매니페스트 | `build/azure-pipelines/win32/product-build-win32-test.yml` | 225 |
| `PGM-041` | **product-build-win32** | 클라우드/K-PaaS 매니페스트 | `build/azure-pipelines/win32/product-build-win32.yml` | 364 |
| `PGM-042` | **sdl-scan-win32** | 클라우드/K-PaaS 매니페스트 | `build/azure-pipelines/win32/sdl-scan-win32.yml` | 155 |
| `PGM-043` | **CodeQL** | 클라우드/K-PaaS 매니페스트 | `CodeQL.yml` | 31 |
| `PGM-044` | **docker-compose.msa** | 클라우드/K-PaaS 매니페스트 | `egov-msa-generated/calculator-service/docker-compose.msa.yml` | 30 |
| `PGM-045` | **gateway-route-calculator** | 클라우드/K-PaaS 매니페스트 | `egov-msa-generated/calculator-service/gateway-route-calculator.yml` | 16 |
| `PGM-046` | **k8s-kpaas-deployment** | 클라우드/K-PaaS 매니페스트 | `egov-msa-generated/calculator-service/k8s-kpaas-deployment.yaml` | 81 |
| `PGM-047` | **application-msa** | 클라우드/K-PaaS 매니페스트 | `egov-msa-generated/calculator-service/src/main/resources/application-msa.yml` | 48 |
| `PGM-048` | **Chart** | 클라우드/K-PaaS 매니페스트 | `examples/egov-cloud-msa-showcase/kpaas-cluster/helm-kpaas-chart/Chart.yaml` | 11 |
| `PGM-049` | **values-kpaas** | 클라우드/K-PaaS 매니페스트 | `examples/egov-cloud-msa-showcase/kpaas-cluster/helm-kpaas-chart/values-kpaas.yaml` | 28 |
| `PGM-050` | **prometheus-egov-msa** | 클라우드/K-PaaS 매니페스트 | `examples/egov-cloud-msa-showcase/kpaas-cluster/observability/prometheus-egov-msa.yml` | 9 |
| `PGM-051` | **docker-compose.msa** | 클라우드/K-PaaS 매니페스트 | `examples/egov-cloud-msa-showcase/welfare-service/docker-compose.msa.yml` | 30 |
| `PGM-052` | **gateway-route-welfare** | 클라우드/K-PaaS 매니페스트 | `examples/egov-cloud-msa-showcase/welfare-service/gateway-route-welfare.yml` | 16 |
| `PGM-053` | **k8s-kpaas-deployment** | 클라우드/K-PaaS 매니페스트 | `examples/egov-cloud-msa-showcase/welfare-service/k8s-kpaas-deployment.yaml` | 81 |
| `PGM-054` | **application-msa** | 클라우드/K-PaaS 매니페스트 | `examples/egov-cloud-msa-showcase/welfare-service/src/main/resources/application-msa.yml` | 48 |
| `PGM-055` | **basic** | 기타 설정 | `extensions/vscode-colorize-tests/test/colorize-fixtures/basic.java` | 43 |
| `PGM-056` | **issue-1550** | 클라우드/K-PaaS 매니페스트 | `extensions/vscode-colorize-tests/test/colorize-fixtures/issue-1550.yaml` | 4 |
| `PGM-057` | **issue-224862** | 클라우드/K-PaaS 매니페스트 | `extensions/vscode-colorize-tests/test/colorize-fixtures/issue-224862.yaml` | 10 |
| `PGM-058` | **issue-4008** | 클라우드/K-PaaS 매니페스트 | `extensions/vscode-colorize-tests/test/colorize-fixtures/issue-4008.yaml` | 4 |
| `PGM-059` | **issue-6303** | 클라우드/K-PaaS 매니페스트 | `extensions/vscode-colorize-tests/test/colorize-fixtures/issue-6303.yaml` | 9 |
| `PGM-060` | **test-7115** | MyBatis SQL 매퍼 | `extensions/vscode-colorize-tests/test/colorize-fixtures/test-7115.xml` | 7 |
| `PGM-061` | **test** | DB 스키마 DDL | `extensions/vscode-colorize-tests/test/colorize-fixtures/test.sql` | 6 |
| `PGM-062` | **test** | MyBatis SQL 매퍼 | `extensions/vscode-colorize-tests/test/colorize-fixtures/test.xml` | 21 |
| `PGM-063` | **test** | 클라우드/K-PaaS 매니페스트 | `extensions/vscode-colorize-tests/test/colorize-fixtures/test.yaml` | 18 |
| `PGM-064` | **.CodeQL** | 클라우드/K-PaaS 매니페스트 | `hyperagent-data/extensions/dbaeumer.vscode-eslint-3.0.34-universal/.CodeQL.yml` | 5 |
| `PGM-065` | **code-workspace** | MyBatis SQL 매퍼 | `resources/linux/code-workspace.xml` | 8 |
| `PGM-066` | **code.appdata** | MyBatis SQL 매퍼 | `resources/linux/code.appdata.xml` | 19 |
| `PGM-067` | **snapcraft** | 클라우드/K-PaaS 매니페스트 | `resources/linux/snap/snapcraft.yaml` | 85 |
| `PGM-068` | **VisualElementsManifest** | MyBatis SQL 매퍼 | `resources/win32/VisualElementsManifest.xml` | 10 |

---

## 2. 클래스 및 서비스 상세설계서 (Class & Method Specification — 총 1개)

| 클래스명 | 패키지 | 아키텍처 역할 | 주요 공개 메서드 (Operations) |
|---|---|---|---|
| **basic** | `foo` | 기타 설정 | `doSomething, someTests` |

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
  GW --> MSA_0["☁️ foo-service (0 API)"]
  MSA_0 --> DB_0[("🗄️ Dedicated DB")]
  MSA_0 <--> Kafka
  GW --> MSA_1["☁️ common-service (0 API)"]
  MSA_1 --> DB_1[("🗄️ Dedicated DB")]
  MSA_1 <--> Kafka
```
