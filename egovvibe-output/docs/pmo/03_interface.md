# 03. 인터페이스정의서

- 프로젝트: 민원 접수 및 처리 시스템과 공지사항. 승인/반려 워크플로 포함, 통계 포함
- 생성: eGovVibe 엔진 자동 산출 (2026-11-12)
- 영속화 모드: mybatis / PK: auto / 패키지: egovvibe
- 본 문서의 수치(공수 등)는 설정계수 기반 '추정'이며, 버전은 설정값(포털 최신 대조 필요)입니다.

## 1. 게이트웨이 라우팅 (lb://{EUREKA_NAME})

| Route ID | Path | 대상 | 업무포트 |
|---|---|---|---|
| egov-notice | /notice/** | lb://egov-notice | 9100 |
| egov-complaint | /complaint/** | lb://egov-complaint | 9101 |
| (게이트웨이) | - | gateway-server | 9000 |

## 2. 공통 규약

- 응답 포맷: JSON — 성공 `{ "result": "success", ... }`, 실패 `{ "result": "fail", "message": "..." }`
- 예외: EgovBizException → @ExceptionHandler에서 result:fail 변환
- 페이징 파라미터: pageIndex(1-base), pageUnit, pageSize / 내부 firstIndex, recordCountPerPage(PaginationInfo)
- 검색: searchCondition은 사전 화이트리스트 필드만 허용(MyBatis <choose>, JPA Specification switch)
- 인코딩: UTF-8, 날짜 ISO(yyyy-MM-dd), 타임존 Asia/Seoul(JDBC)

## 3. 서비스별 API

| 서비스 | Method | Path | 요청 | 응답 | 비고 |
|---|---|---|---|---|---|
| 공지사항 | GET | /notice/list | searchCondition, searchKeyword, pageIndex, pageUnit, pageSize | { list, totalCount, paginationInfo } | 페이징 |
| 공지사항 | GET | /notice/detail | id | { vo } |  |
| 공지사항 | POST | /notice/register | EgovNoticeVO | { result: success } | @Valid |
| 공지사항 | POST | /notice/update | EgovNoticeVO | { result: success } |  |
| 공지사항 | POST | /notice/delete | id | { result: success } |  |
| 공지사항 | POST | /notice/approve | id, approverId | { result: success } | 상태→APPROVED |
| 공지사항 | POST | /notice/reject | id, approverId, rejectReason | { result: success } | 상태→REJECTED |
| 공지사항 | GET | /notice/stats | - | { stats: [ {statKey, cnt} ] } | 상태별 집계 |
| 민원 | GET | /complaint/list | searchCondition, searchKeyword, pageIndex, pageUnit, pageSize | { list, totalCount, paginationInfo } | 페이징 |
| 민원 | GET | /complaint/detail | id | { vo } |  |
| 민원 | POST | /complaint/register | EgovComplaintVO | { result: success } | @Valid |
| 민원 | POST | /complaint/update | EgovComplaintVO | { result: success } |  |
| 민원 | POST | /complaint/delete | id | { result: success } |  |
| 민원 | POST | /complaint/approve | id, approverId | { result: success } | 상태→APPROVED |
| 민원 | POST | /complaint/reject | id, approverId, rejectReason | { result: success } | 상태→REJECTED |
| 민원 | GET | /complaint/stats | - | { stats: [ {statKey, cnt} ] } | 상태별 집계 |

## 4. VO 스키마 (필드 사전 기반)

| 서비스 | 필드(Java) | 컬럼 | SQL타입 | Java타입 | 필수 | 검색화이트리스트 |
|---|---|---|---|---|---|---|
| 공지사항 | title | title | VARCHAR(200) | String | Y | Y(화이트리스트) |
| 공지사항 | content | content | TEXT | String | N | N |
| 공지사항 | writer | writer | VARCHAR(50) | String | Y | Y(화이트리스트) |
| 공지사항 | hitCnt | hit_cnt | INT | int | N | N |
| 공지사항 | category | category | VARCHAR(50) | String | N | Y(화이트리스트) |
| 공지사항 | status | status | VARCHAR(20) | String | N | N |
| 공지사항 | approverId | approver_id | VARCHAR(50) | String | N | N |
| 공지사항 | rejectReason | reject_reason | VARCHAR(1000) | String | N | N |
| 공지사항 | regUserId | reg_user_id | VARCHAR(50) | String | N | N |
| 공지사항 | regDt | reg_dt | DATETIME | LocalDateTime | N | N |
| 공지사항 | updtUserId | updt_user_id | VARCHAR(50) | String | N | N |
| 공지사항 | updtDt | updt_dt | DATETIME | LocalDateTime | N | N |
| 민원 | title | title | VARCHAR(200) | String | Y | Y(화이트리스트) |
| 민원 | content | content | TEXT | String | N | N |
| 민원 | applicantId | applicant_id | VARCHAR(50) | String | N | N |
| 민원 | telno | telno | VARCHAR(20) | String | N | N |
| 민원 | deptCd | dept_cd | VARCHAR(20) | String | N | N |
| 민원 | status | status | VARCHAR(20) | String | N | N |
| 민원 | purpose | purpose | VARCHAR(500) | String | N | N |
| 민원 | approverId | approver_id | VARCHAR(50) | String | N | N |
| 민원 | rejectReason | reject_reason | VARCHAR(1000) | String | N | N |
| 민원 | regUserId | reg_user_id | VARCHAR(50) | String | N | N |
| 민원 | regDt | reg_dt | DATETIME | LocalDateTime | N | N |
| 민원 | updtUserId | updt_user_id | VARCHAR(50) | String | N | N |
| 민원 | updtDt | updt_dt | DATETIME | LocalDateTime | N | N |
