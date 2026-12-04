CREATE TABLE IF NOT EXISTS egov_notice (
  id BIGINT AUTO_INCREMENT NOT NULL,
  title VARCHAR(200) NOT NULL,
  content TEXT,
  writer VARCHAR(50) NOT NULL,
  hit_cnt INT DEFAULT 0,
  category VARCHAR(50),
  status VARCHAR(20) DEFAULT 'REQUESTED',
  approver_id VARCHAR(50),
  reject_reason VARCHAR(1000),
  reg_user_id VARCHAR(50),
  reg_dt DATETIME,
  updt_user_id VARCHAR(50),
  updt_dt DATETIME,
  PRIMARY KEY (id)
);
