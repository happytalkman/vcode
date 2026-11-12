package egovvibe.complaint.vo;

import java.time.LocalDateTime;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import lombok.Getter;
import lombok.Setter;

@Getter
@Setter
public class EgovComplaintVO {

    private Long id;

    @NotBlank
    @Size(max = 200)
    private String title;

    private String content;

    @Size(max = 50)
    private String applicantId;

    @Size(max = 20)
    private String telno;

    @Size(max = 20)
    private String deptCd;

    @Size(max = 20)
    private String status;

    @Size(max = 500)
    private String purpose;

    @Size(max = 50)
    private String approverId;

    @Size(max = 1000)
    private String rejectReason;

    @Size(max = 50)
    private String regUserId;

    private LocalDateTime regDt;

    @Size(max = 50)
    private String updtUserId;

    private LocalDateTime updtDt;

    public Long getId() {
        return id;
    }
    public void setId(Long id) {
        this.id = id;
    }

    public String getTitle() {
        return title;
    }
    public void setTitle(String title) {
        this.title = title;
    }

    public String getContent() {
        return content;
    }
    public void setContent(String content) {
        this.content = content;
    }

    public String getApplicantId() {
        return applicantId;
    }
    public void setApplicantId(String applicantId) {
        this.applicantId = applicantId;
    }

    public String getTelno() {
        return telno;
    }
    public void setTelno(String telno) {
        this.telno = telno;
    }

    public String getDeptCd() {
        return deptCd;
    }
    public void setDeptCd(String deptCd) {
        this.deptCd = deptCd;
    }

    public String getStatus() {
        return status;
    }
    public void setStatus(String status) {
        this.status = status;
    }

    public String getPurpose() {
        return purpose;
    }
    public void setPurpose(String purpose) {
        this.purpose = purpose;
    }

    public String getApproverId() {
        return approverId;
    }
    public void setApproverId(String approverId) {
        this.approverId = approverId;
    }

    public String getRejectReason() {
        return rejectReason;
    }
    public void setRejectReason(String rejectReason) {
        this.rejectReason = rejectReason;
    }

    public String getRegUserId() {
        return regUserId;
    }
    public void setRegUserId(String regUserId) {
        this.regUserId = regUserId;
    }

    public LocalDateTime getRegDt() {
        return regDt;
    }
    public void setRegDt(LocalDateTime regDt) {
        this.regDt = regDt;
    }

    public String getUpdtUserId() {
        return updtUserId;
    }
    public void setUpdtUserId(String updtUserId) {
        this.updtUserId = updtUserId;
    }

    public LocalDateTime getUpdtDt() {
        return updtDt;
    }
    public void setUpdtDt(LocalDateTime updtDt) {
        this.updtDt = updtDt;
    }
}
