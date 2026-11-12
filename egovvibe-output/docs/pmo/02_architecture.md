# 02. 아키텍처정의서

- 프로젝트: 민원 접수 및 처리 시스템과 공지사항. 승인/반려 워크플로 포함, 통계 포함
- 생성: eGovVibe 엔진 자동 산출 (2026-11-12)
- 영속화 모드: mybatis / PK: auto / 패키지: egovvibe
- 본 문서의 수치(공수 등)는 설정계수 기반 '추정'이며, 버전은 설정값(포털 최신 대조 필요)입니다.

## 1. 시스템 구성 (모듈표)

| 모듈 | 유형 | spring.application.name | 포트 | 설명 |
|---|---|---|---|---|
| EurekaServer | 서비스 디스커버리 | eureka-server | 8761 | Eureka 레지스트리(8761) |
| ConfigServer | 설정서버 | config-server | 8888 | Spring Cloud Config(native, 8888) |
| GatewayServer | API 게이트웨이 | gateway-server | 9000 | Spring Cloud Gateway 라우팅(lb://) |
| EgovNotice | 업무서비스 | egov-notice | 9100 | 공지사항 업무서비스 — 테이블 egov_notice |
| EgovComplaint | 업무서비스 | egov-complaint | 9101 | 민원 업무서비스 — 테이블 egov_complaint |

**구동 순서**: EurekaServer → ConfigServer → GatewayServer → 업무서비스(Egov{Entity})

## 2. 계층 구조

```
Gateway(@RestController 라우팅 lb://{EUREKA_NAME})
  └ 업무서비스
      Controller (@RestController, jakarta.* 주입)
        └ Service / ServiceImpl (extends EgovAbstractServiceImpl, EgovBizException)
            └ Mapper (org.egovframe.rte.psl.dataaccess.mapper.Mapper) + Mapper.xml(#{} 전용)
              └ MySQL (DDL: src/main/resources/db/*.sql)
```

- 페이징: org.egovframe.rte.ptl.mvc.tags.ui.pagination.PaginationInfo
- 게이트웨이 공통 응답: { result, list/vo, message }

## 3. Archify 다이어그램 (FR-7)

브리지 생성 대상: architecture / class / erd / tree 4종
- docs/archify/architecture.html (vendor deliver 산출, 상대경로)
- docs/archify/class.html (vendor deliver 산출, 상대경로)
- docs/archify/erd.html (vendor deliver 산출, 상대경로)
- docs/archify/tree.html (vendor deliver 산출, 상대경로)

**Receipt**
vendor/archify 미편입 — 후보 IR JSON만 생성됨(엔진 buildArchifyIrs 참조). 편입 후 deliver 실행 시 본 표가 자동 갱신됨.

## 4. 기술 스택 (설정값 — 포털 최신 대조 필요)

| 항목 | 값 |
|---|---|
| Java | 17 |
| Spring Boot | 3.5.6 |
| Spring Cloud | 2025.0.0 |
| eGovFrame RTE | 5.0.2 |
| 영속화 | mybatis |
| DB | mysql / PK auto |

## 5. 리스크

| ID | 리스크 | 영향 | 대응 |
|---|---|---|---|
| R-01 | 인증/권한 필터 미포함 | 무인증 노출 | JWT/Spring Security 별도 설계(REQ-NFR-004) |
| R-02 | Saga/보상 트랜잭션 미포함 | 분산 일관성 | 서비스 간 트랜잭션 요구 시 Saga 설계 |
| R-03 | 버전 하드코딩 신뢰 | 호환성 | 포털 최신 버전 대조(V-07 상시 warn) |
| R-04 | MySQL 종속 | 이식성 | 다른 DB 사용 시 DDL/드라이버/SQL 방언 재검토 |
