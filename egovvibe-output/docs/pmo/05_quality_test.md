# 05. 품질·시험계획

- 프로젝트: 민원 접수 및 처리 시스템과 공지사항. 승인/반려 워크플로 포함, 통계 포함
- 생성: eGovVibe 엔진 자동 산출 (2026-11-12)
- 영속화 모드: mybatis / PK: auto / 패키지: egovvibe
- 본 문서의 수치(공수 등)는 설정계수 기반 '추정'이며, 버전은 설정값(포털 최신 대조 필요)입니다.

## 1. 품질 게이트 (정적검증 V-01~V-08)

| Gate | 항목 | 판정 | 상세 |
|---|---|---|---|
| V-01 | jakarta 일관성 (javax.* 잔존 = fail) | PASS | Java/XML 29개 파일 검사, javax.* 잔존 0건 |
| V-02 | Gateway 전 서비스 라우팅 (lb://{EUREKA_NAME}) | PASS | 2개 서비스 모두 라우팅 확인 |
| V-03 | 포트 충돌 0건 | PASS | EurekaServer:8761, ConfigServer:8888, GatewayServer:9000, EgovNotice:9100, EgovComplaint:9101 |
| V-04 | MyBatis ${} 금지 (#{}) + 검색컬럼 choose 화이트리스트 | PASS | Mapper XML 2개: #{} 파라미터 + choose 화이트리스트 적용 확인 |
| V-05 | ServiceImpl extends EgovAbstractServiceImpl | PASS | 2개 ServiceImpl 모두 상속 확인 |
| V-06 | DDL 존재 (서비스별) | PASS | 2개 서비스 DDL 모두 존재 |
| V-07 | 버전 고정값 대조 (상시 WARN) | WARN | Java 17 / Boot 3.5.6 / Cloud 2025.0.0 / RTE 5.0.2 — eGovFrame 표준프레임워크 포털(www.egovframe.go.kr) 최신 버전 대조 필요. 하드코딩 신뢰 금지. |
| V-08 | 보안·분산트랜잭션 한계 (상시 WARN) | WARN | 인증/권한 필터(JWT, Spring Security)와 Saga/보상 트랜잭션 패턴은 생성 범위에서 미포함 — 운영 배포 전 별도 설계 필요 |

- Gate 정책: fail 1건 이상이면 릴리스 불가 / warn은 운영 전 조치 목록으로 관리

## 2. 시험 케이스 (TC)

| TC-ID | 유형 | 대상 | 절차 | 기대결과 | 커버 REQ |
|---|---|---|---|---|---|
| TC-NOTICE-001 | 단위 | 공지사항 notice 서비스 빈 로드 | SpringBootTest 기동 | 빈 null 아님 | REQ-NOTICE-* |
| TC-NOTICE-002 | 단위 | 공지사항 목록조회 | list API 호출(pageIndex=1) | 페이징 결과 반환 | REQ-NOTICE-* |
| TC-NOTICE-003 | 단위 | 공지사항 등록→상세 | 등록 후 상세조회 | 등록 데이터 일치 | REQ-NOTICE-* |
| TC-NOTICE-004 | 단위 | 공지사항 수정→상세 | 수정 후 상세조회 | 변경 데이터 일치 | REQ-NOTICE-* |
| TC-NOTICE-005 | 단위 | 공지사항 삭제 | 삭제 후 상세조회 | EgovBizException(notfound) | REQ-NOTICE-* |
| TC-NOTICE-006 | 통합 | 공지사항 게이트웨이 경유 | compose 기동 후 gateway :9000 경유 API | lb:// 라우팅 성공 | REQ-NOTICE-* |
| TC-NOTICE-007 | 단위 | 공지사항 승인/반려 | approve→상태 APPROVED, reject→REJECTED+반려사유 | 상태 전이 확인 | REQ-NOTICE-010/011 |
| TC-NOTICE-008 | 단위 | 공지사항 통계 | stats API 호출 | 상태별 cnt 반환 | REQ-NOTICE-020 |
| TC-COMPLAINT-001 | 단위 | 민원 complaint 서비스 빈 로드 | SpringBootTest 기동 | 빈 null 아님 | REQ-COMPLAINT-* |
| TC-COMPLAINT-002 | 단위 | 민원 목록조회 | list API 호출(pageIndex=1) | 페이징 결과 반환 | REQ-COMPLAINT-* |
| TC-COMPLAINT-003 | 단위 | 민원 등록→상세 | 등록 후 상세조회 | 등록 데이터 일치 | REQ-COMPLAINT-* |
| TC-COMPLAINT-004 | 단위 | 민원 수정→상세 | 수정 후 상세조회 | 변경 데이터 일치 | REQ-COMPLAINT-* |
| TC-COMPLAINT-005 | 단위 | 민원 삭제 | 삭제 후 상세조회 | EgovBizException(notfound) | REQ-COMPLAINT-* |
| TC-COMPLAINT-006 | 통합 | 민원 게이트웨이 경유 | compose 기동 후 gateway :9000 경유 API | lb:// 라우팅 성공 | REQ-COMPLAINT-* |
| TC-COMPLAINT-007 | 단위 | 민원 승인/반려 | approve→상태 APPROVED, reject→REJECTED+반려사유 | 상태 전이 확인 | REQ-COMPLAINT-010/011 |
| TC-COMPLAINT-008 | 단위 | 민원 통계 | stats API 호출 | 상태별 cnt 반환 | REQ-COMPLAINT-020 |

## 3. 위험 대응

| 위험 | 대응 |
|---|---|
| 생성 코드에 DB 미기동으로 테스트 실패 | compose(mysql) 기동 후 통합 TC 수행 |
| Archify vendor 미편입 | 후보 IR JSON 검토 후 수동 deliver |
| LLM 키 유출 위험 | 키는 브라우저 저장 금지, 서버 메모리 1회성 사용만 허용 |

## 4. 상시 경고 (warn)

- **V-07** Java 17 / Boot 3.5.6 / Cloud 2025.0.0 / RTE 5.0.2 — eGovFrame 표준프레임워크 포털(www.egovframe.go.kr) 최신 버전 대조 필요. 하드코딩 신뢰 금지.
- **V-08** 인증/권한 필터(JWT, Spring Security)와 Saga/보상 트랜잭션 패턴은 생성 범위에서 미포함 — 운영 배포 전 별도 설계 필요
