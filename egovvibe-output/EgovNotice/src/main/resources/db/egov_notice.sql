-- 공지사항 (egov_notice) — eGovVibe generated DDL
CREATE TABLE egov_notice (
  id BIGINT AUTO_INCREMENT NOT NULL COMMENT 'PK',
  title VARCHAR(200) NOT NULL COMMENT '제목',
  content TEXT COMMENT '내용',
  writer VARCHAR(50) NOT NULL COMMENT '작성자',
  hit_cnt INT DEFAULT 0 COMMENT '조회수',
  category VARCHAR(50) COMMENT '카테고리',
  status VARCHAR(20) DEFAULT 'REQUESTED' COMMENT '상태',
  approver_id VARCHAR(50) COMMENT '승인자',
  reject_reason VARCHAR(1000) COMMENT '반려사유',
  reg_user_id VARCHAR(50) COMMENT '등록자',
  reg_dt DATETIME COMMENT '등록일시',
  updt_user_id VARCHAR(50) COMMENT '수정자',
  updt_dt DATETIME COMMENT '수정일시',
  PRIMARY KEY (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='공지사항';
CREATE INDEX idx_egov_notice_search ON egov_notice (title);
