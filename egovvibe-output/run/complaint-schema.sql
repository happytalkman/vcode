CREATE TABLE IF NOT EXISTS egov_complaint (
  id BIGINT AUTO_INCREMENT NOT NULL,
  title VARCHAR(200) NOT NULL,
  content TEXT,
  applicant_id VARCHAR(50),
  telno VARCHAR(20),
  dept_cd VARCHAR(20),
  status VARCHAR(20) DEFAULT 'REQUESTED',
  purpose VARCHAR(500),
  approver_id VARCHAR(50),
  reject_reason VARCHAR(1000),
  reg_user_id VARCHAR(50),
  reg_dt DATETIME,
  updt_user_id VARCHAR(50),
  updt_dt DATETIME,
  PRIMARY KEY (id)
);
