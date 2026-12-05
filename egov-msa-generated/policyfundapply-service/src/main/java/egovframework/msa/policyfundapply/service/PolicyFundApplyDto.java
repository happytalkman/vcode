package egovframework.msa.policyfundapply.service;

import java.io.Serializable;
import jakarta.validation.constraints.NotBlank;
import io.swagger.v3.oas.annotations.media.Schema;

/**
 * @Class Name : PolicyFundApplyDto.java
 * @Description : 소상공인 정책자금 신청·심사 클라우드 MSA 데이터 전송 객체 (Jakarta Validation + OpenAPI 3 Schema)
 */
@Schema(description = "소상공인 정책자금 신청·심사 요청/응답 DTO")
public class PolicyFundApplyDto implements Serializable {

    private static final long serialVersionUID = 1L;

    /** 신청번호 */
    @Schema(description = "신청번호")
    private String reqId;

    /** 신청자(대표자)명 */
    @NotBlank(message = "신청자(대표자)명은(는) 필수 입력값입니다.")
    @Schema(description = "신청자(대표자)명")
    private String applicantNm;

    /** 사업자/식별번호 */
    @NotBlank(message = "사업자/식별번호은(는) 필수 입력값입니다.")
    @Schema(description = "사업자/식별번호")
    private String bizRegNo;

    /** 신청제목 */
    @NotBlank(message = "신청제목은(는) 필수 입력값입니다.")
    @Schema(description = "신청제목")
    private String title;

    /** 신청금액(원) */
    @Schema(description = "신청금액(원)")
    private int applyAmount;

    /** 관할지역 */
    @NotBlank(message = "관할지역은(는) 필수 입력값입니다.")
    @Schema(description = "관할지역")
    private String regionCd;

    /** 처리상태 */
    @NotBlank(message = "처리상태은(는) 필수 입력값입니다.")
    @Schema(description = "처리상태")
    private String statusCd;

    private int pageIndex = 1;
    private int pageUnit = 10;
    private int firstIndex = 0;
    private int recordCountPerPage = 10;
    private String searchKeyword = "";

    public String getReqId() { return this.reqId; }
    public void setReqId(String reqId) { this.reqId = reqId; }

    public String getApplicantNm() { return this.applicantNm; }
    public void setApplicantNm(String applicantNm) { this.applicantNm = applicantNm; }

    public String getBizRegNo() { return this.bizRegNo; }
    public void setBizRegNo(String bizRegNo) { this.bizRegNo = bizRegNo; }

    public String getTitle() { return this.title; }
    public void setTitle(String title) { this.title = title; }

    public int getApplyAmount() { return this.applyAmount; }
    public void setApplyAmount(int applyAmount) { this.applyAmount = applyAmount; }

    public String getRegionCd() { return this.regionCd; }
    public void setRegionCd(String regionCd) { this.regionCd = regionCd; }

    public String getStatusCd() { return this.statusCd; }
    public void setStatusCd(String statusCd) { this.statusCd = statusCd; }

    public int getPageIndex() { return pageIndex; }
    public void setPageIndex(int pageIndex) { this.pageIndex = pageIndex; }
    public int getPageUnit() { return pageUnit; }
    public void setPageUnit(int pageUnit) { this.pageUnit = pageUnit; }
    public int getFirstIndex() { return firstIndex; }
    public void setFirstIndex(int firstIndex) { this.firstIndex = firstIndex; }
    public int getRecordCountPerPage() { return recordCountPerPage; }
    public void setRecordCountPerPage(int recordCountPerPage) { this.recordCountPerPage = recordCountPerPage; }
    public String getSearchKeyword() { return searchKeyword; }
    public void setSearchKeyword(String searchKeyword) { this.searchKeyword = searchKeyword; }

    /** [Click-to-Vibe] 부가세(10%) (자동계산 및 @Max(100000000) 검증 연동) */
    private int vatAmount;
    public int getVatAmount() { return this.vatAmount; }
    public void setVatAmount(int vatAmount) { this.vatAmount = vatAmount; }
}
