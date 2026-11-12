# 01. 요구사항정의서

- 프로젝트: 민원 접수 및 처리 시스템과 공지사항. 승인/반려 워크플로 포함, 통계 포함
- 생성: eGovVibe 엔진 자동 산출 (2026-11-12)
- 영속화 모드: mybatis / PK: auto / 패키지: egovvibe
- 본 문서의 수치(공수 등)는 설정계수 기반 '추정'이며, 버전은 설정값(포털 최신 대조 필요)입니다.

## 1. 요구사항 목록

| REQ-ID | 구분 | 요구사항명 | 설명 | 우선순위 | 관련 서비스 |
|---|---|---|---|---|---|
| REQ-NOTICE-001 | 기능 | 공지사항 목록조회 | 공지사항 목록을 페이징(pageIndex/pageUnit)으로 조회한다. | 상 | 공지사항 |
| REQ-NOTICE-002 | 기능 | 공지사항 상세조회 | ID로 공지사항 1건을 조회한다. | 상 | 공지사항 |
| REQ-NOTICE-003 | 기능 | 공지사항 등록 | 공지사항 신규 데이터를 등록한다(@Valid 검증 포함). | 상 | 공지사항 |
| REQ-NOTICE-004 | 기능 | 공지사항 수정 | 공지사항 기존 데이터를 수정한다. | 중 | 공지사항 |
| REQ-NOTICE-005 | 기능 | 공지사항 삭제 | 공지사항 데이터를 삭제한다. | 중 | 공지사항 |
| REQ-NOTICE-010 | 기능 | 공지사항 승인처리 | 상태를 APPROVED로 변경하고 승인자를 기록한다. | 상 | 공지사항 |
| REQ-NOTICE-011 | 기능 | 공지사항 반려포함 | 상태를 REJECTED로 변경하고 반려사유를 기록한다. | 상 | 공지사항 |
| REQ-NOTICE-020 | 기능 | 공지사항 통계조회 | 상태별 집계 현황을 조회한다. | 중 | 공지사항 |
| REQ-COMPLAINT-001 | 기능 | 민원 목록조회 | 민원 목록을 페이징(pageIndex/pageUnit)으로 조회한다. | 상 | 민원 |
| REQ-COMPLAINT-002 | 기능 | 민원 상세조회 | ID로 민원 1건을 조회한다. | 상 | 민원 |
| REQ-COMPLAINT-003 | 기능 | 민원 등록 | 민원 신규 데이터를 등록한다(@Valid 검증 포함). | 상 | 민원 |
| REQ-COMPLAINT-004 | 기능 | 민원 수정 | 민원 기존 데이터를 수정한다. | 중 | 민원 |
| REQ-COMPLAINT-005 | 기능 | 민원 삭제 | 민원 데이터를 삭제한다. | 중 | 민원 |
| REQ-COMPLAINT-010 | 기능 | 민원 승인처리 | 상태를 APPROVED로 변경하고 승인자를 기록한다. | 상 | 민원 |
| REQ-COMPLAINT-011 | 기능 | 민원 반려포함 | 상태를 REJECTED로 변경하고 반려사유를 기록한다. | 상 | 민원 |
| REQ-COMPLAINT-020 | 기능 | 민원 통계조회 | 상태별 집계 현황을 조회한다. | 중 | 민원 |
| REQ-NFR-001 | 비기능 | 성능 | 목록 조회는 페이지당 10건 단위 페이징을 적용한다. | 중 | 공통 |
| REQ-NFR-002 | 비기능 | 호환성 | Java 17 / Jakarta EE 9+(javax 금지) / eGovFrame rte 5.0.2 | 상 | 공통 |
| REQ-NFR-003 | 비기능 | 운영 | 비루트 컨테이너 + healthcheck + HPA(replicas 2) 제공 | 중 | 공통 |
| REQ-NFR-004 | 비기능 | 보안(한계) | 인증/권한 필터는 생성 범위에 미포함 — 향후 설계 필요(OPEN 요구사항) | 상 | 공통 |

## 2. RTM (요구사항 추적표)

| REQ-ID | 서비스 | API | 근거(대화 원문) | 검증 Gate | 시험 TC |
|---|---|---|---|---|---|
| REQ-NOTICE-001 | 공지사항 | GET /notice/list | 대화 원문 키워드 | V-02 | TC-NOTICE-002 |
| REQ-NOTICE-002 | 공지사항 | GET /notice/detail | 대화 원문 키워드 | V-02 | TC-NOTICE-003 |
| REQ-NOTICE-003 | 공지사항 | POST /notice/register | 대화 원문 키워드 | V-01 | TC-NOTICE-003 |
| REQ-NOTICE-004 | 공지사항 | POST /notice/update | 대화 원문 키워드 | V-01 | TC-NOTICE-004 |
| REQ-NOTICE-005 | 공지사항 | POST /notice/delete | 대화 원문 키워드 | V-01 | TC-NOTICE-005 |
| REQ-NOTICE-010 | 공지사항 | POST /notice/approve | 대화 원문 키워드 | V-02 | TC-NOTICE-007 |
| REQ-NOTICE-011 | 공지사항 | POST /notice/reject | 대화 원문 키워드 | V-02 | TC-NOTICE-007 |
| REQ-NOTICE-020 | 공지사항 | GET /notice/stats | 대화 원문 키워드 | V-02 | TC-NOTICE-008 |
| REQ-COMPLAINT-001 | 민원 | GET /complaint/list | 대화 원문 키워드 | V-02 | TC-COMPLAINT-002 |
| REQ-COMPLAINT-002 | 민원 | GET /complaint/detail | 대화 원문 키워드 | V-02 | TC-COMPLAINT-003 |
| REQ-COMPLAINT-003 | 민원 | POST /complaint/register | 대화 원문 키워드 | V-01 | TC-COMPLAINT-003 |
| REQ-COMPLAINT-004 | 민원 | POST /complaint/update | 대화 원문 키워드 | V-01 | TC-COMPLAINT-004 |
| REQ-COMPLAINT-005 | 민원 | POST /complaint/delete | 대화 원문 키워드 | V-01 | TC-COMPLAINT-005 |
| REQ-COMPLAINT-010 | 민원 | POST /complaint/approve | 대화 원문 키워드 | V-02 | TC-COMPLAINT-007 |
| REQ-COMPLAINT-011 | 민원 | POST /complaint/reject | 대화 원문 키워드 | V-02 | TC-COMPLAINT-007 |
| REQ-COMPLAINT-020 | 민원 | GET /complaint/stats | 대화 원문 키워드 | V-02 | TC-COMPLAINT-008 |
| REQ-REQ-NFR-001 | 공통 | - | 비기능 요구 | V-07/V-08 | - |
| REQ-REQ-NFR-002 | 공통 | - | 비기능 요구 | V-07/V-08 | - |
| REQ-REQ-NFR-003 | 공통 | - | 비기능 요구 | V-07/V-08 | - |
| REQ-REQ-NFR-004 | 공통 | - | 비기능 요구 | V-07/V-08 | - |

## 3. 해석 가정 (assumptions)

- 키워드 '승인' 매칭 → approval 기능 활성화
- 키워드 '통계' 매칭 → statistics 기능 활성화
- 도메인 사전 키워드 '공지' 매칭 → 공지사항 서비스(EgovNotice) 분해
- 승인 기능 → 공지사항에 상태/승인자/반려사유 필드 및 승인·반려 API 추가
- 통계 기능 → 공지사항에 상태별 집계 API 추가
- 도메인 사전 키워드 '민원' 매칭 → 민원 서비스(EgovComplaint) 분해
- 승인 기능 → 민원에 상태/승인자/반려사유 필드 및 승인·반려 API 추가
- 통계 기능 → 민원에 상태별 집계 API 추가
