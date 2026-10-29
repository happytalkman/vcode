package egovframework.msa.welfare.service;

import java.io.Serializable;
import jakarta.validation.constraints.NotBlank;
import io.swagger.v3.oas.annotations.media.Schema;

/**
 * @Class Name : WelfareOrderDto.java
 * @Description : 대민복지바우처신청 클라우드 MSA 데이터 전송 객체 (Jakarta Validation + OpenAPI 3 Schema)
 */
@Schema(description = "대민복지바우처신청 요청/응답 DTO")
public class WelfareOrderDto implements Serializable {

    private static final long serialVersionUID = 1L;

    /** 바우처신청ID */
    @Schema(description = "바우처신청ID")
    private String orderId;

    /** 국민ID */
    @NotBlank(message = "국민ID은(는) 필수 입력값입니다.")
    @Schema(description = "국민ID")
    private String citizenId;

    /** 지원금액 */
    @Schema(description = "지원금액")
    private int supportAmt;

    /** 진행상태코드 */
    @NotBlank(message = "진행상태코드은(는) 필수 입력값입니다.")
    @Schema(description = "진행상태코드")
    private String statusCd;

    private int pageIndex = 1;
    private int pageUnit = 10;
    private int firstIndex = 0;
    private int recordCountPerPage = 10;
    private String searchKeyword = "";

    public String getOrderId() { return this.orderId; }
    public void setOrderId(String orderId) { this.orderId = orderId; }

    public String getCitizenId() { return this.citizenId; }
    public void setCitizenId(String citizenId) { this.citizenId = citizenId; }

    public int getSupportAmt() { return this.supportAmt; }
    public void setSupportAmt(int supportAmt) { this.supportAmt = supportAmt; }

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
}
