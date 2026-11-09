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
