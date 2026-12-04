-- 민원 (egov_complaint) — eGovVibe generated DDL
CREATE TABLE egov_complaint (
  id BIGINT AUTO_INCREMENT NOT NULL COMMENT 'PK',
  title VARCHAR(200) NOT NULL COMMENT '제목',
  content TEXT COMMENT '내용',
  applicant_id VARCHAR(50) COMMENT '신청자',
  telno VARCHAR(20) COMMENT '전화번호',
  dept_cd VARCHAR(20) COMMENT '부서',
  status VARCHAR(20) DEFAULT 'REQUESTED' COMMENT '상태',
  purpose VARCHAR(500) COMMENT '목적',
  approver_id VARCHAR(50) COMMENT '승인자',
  reject_reason VARCHAR(1000) COMMENT '반려사유',
  reg_user_id VARCHAR(50) COMMENT '등록자',
  reg_dt DATETIME COMMENT '등록일시',
  updt_user_id VARCHAR(50) COMMENT '수정자',
  updt_dt DATETIME COMMENT '수정일시',
  PRIMARY KEY (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='민원';
CREATE INDEX idx_egov_complaint_search ON egov_complaint (title);
