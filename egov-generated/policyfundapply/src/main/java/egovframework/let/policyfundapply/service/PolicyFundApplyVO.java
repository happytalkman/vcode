package egovframework.let.policyfundapply.service;

/**
 * @Class Name : PolicyFundApplyVO.java
 * @Description : 소상공인 정책자금 신청·심사 도메인 Value Object 클래스
 */
public class PolicyFundApplyVO extends PolicyFundApplyDefaultVO {

    private static final long serialVersionUID = 1L;

    /** 신청번호 */
    private String reqId;

    /** 신청자(대표자)명 */
    private String applicantNm;

    /** 사업자/식별번호 */
    private String bizRegNo;

    /** 신청제목 */
    private String title;

    /** 신청금액(원) */
    private int applyAmount;

    /** 관할지역 */
    private String regionCd;

    /** 처리상태 */
    private String statusCd;

    public String getReqId() {
        return this.reqId;
    }

    public void setReqId(String reqId) {
        this.reqId = reqId;
    }

    public String getApplicantNm() {
        return this.applicantNm;
    }

    public void setApplicantNm(String applicantNm) {
        this.applicantNm = applicantNm;
    }

    public String getBizRegNo() {
        return this.bizRegNo;
    }

    public void setBizRegNo(String bizRegNo) {
        this.bizRegNo = bizRegNo;
    }

    public String getTitle() {
        return this.title;
    }

    public void setTitle(String title) {
        this.title = title;
    }

    public int getApplyAmount() {
        return this.applyAmount;
    }

    public void setApplyAmount(int applyAmount) {
        this.applyAmount = applyAmount;
    }

    public String getRegionCd() {
        return this.regionCd;
    }

    public void setRegionCd(String regionCd) {
        this.regionCd = regionCd;
    }

    public String getStatusCd() {
        return this.statusCd;
    }

    public void setStatusCd(String statusCd) {
        this.statusCd = statusCd;
    }
}
