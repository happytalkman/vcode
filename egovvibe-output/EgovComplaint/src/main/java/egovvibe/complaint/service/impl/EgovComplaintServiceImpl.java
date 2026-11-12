package egovvibe.complaint.service.impl;

import java.util.List;
import java.util.Map;

import jakarta.annotation.Resource;

import org.egovframe.rte.fdl.cmmn.EgovAbstractServiceImpl;
import org.egovframe.rte.fdl.cmmn.exception.EgovBizException;
import org.springframework.stereotype.Service;

import egovvibe.complaint.mapper.EgovComplaintMapper;
import egovvibe.complaint.service.EgovComplaintService;
import egovvibe.complaint.vo.EgovComplaintSearchVO;
import egovvibe.complaint.vo.EgovComplaintVO;

@Service("egovComplaintService")
public class EgovComplaintServiceImpl extends EgovAbstractServiceImpl implements EgovComplaintService {

    @Resource(name = "egovComplaintMapper")
    private EgovComplaintMapper mapper;

    @Override
    public List<EgovComplaintVO> selectComplaintList(EgovComplaintSearchVO searchVO) {
        return mapper.selectComplaintList(searchVO);
    }

    @Override
    public int selectComplaintListTotalCount(EgovComplaintSearchVO searchVO) {
        return mapper.selectComplaintListTotalCount(searchVO);
    }

    @Override
    public EgovComplaintVO selectComplaint(Long id) throws EgovBizException {
        EgovComplaintVO vo = mapper.selectComplaint(id);
        if (vo == null) {
            throw new EgovBizException("error.egovComplaint.notfound");
        }
        return vo;
    }

    @Override
    public void insertComplaint(EgovComplaintVO vo) {
        if (vo.getStatus() == null || vo.getStatus().isEmpty()) {
            vo.setStatus("REQUESTED"); // 워크플로 기본 상태 (DDL DEFAULT 'REQUESTED'와 정합)
        }
        mapper.insertComplaint(vo);
    }

    @Override
    public void updateComplaint(EgovComplaintVO vo) {
        mapper.updateComplaint(vo);
    }

    @Override
    public void deleteComplaint(Long id) {
        mapper.deleteComplaint(id);
    }

    @Override
    public void approveComplaint(Long id, String approverId) throws EgovBizException {
        EgovComplaintVO found = mapper.selectComplaint(id);
        if (found == null) {
            throw new EgovBizException("error.egovComplaint.notfound");
        }
        if ("APPROVED".equals(found.getStatus()) || "REJECTED".equals(found.getStatus())) {
            throw new EgovBizException("error.egovComplaint.alreadyprocessed"); // 최종 상태 재처리 금지
        }
        EgovComplaintVO vo = new EgovComplaintVO();
        vo.setId(id);
        vo.setStatus("APPROVED");
        vo.setApproverId(approverId);
        mapper.updateComplaintApproval(vo);
    }

    @Override
    public void rejectComplaint(Long id, String approverId, String rejectReason) throws EgovBizException {
        EgovComplaintVO found = mapper.selectComplaint(id);
        if (found == null) {
            throw new EgovBizException("error.egovComplaint.notfound");
        }
        if ("APPROVED".equals(found.getStatus()) || "REJECTED".equals(found.getStatus())) {
            throw new EgovBizException("error.egovComplaint.alreadyprocessed"); // 최종 상태 재처리 금지
        }
        EgovComplaintVO vo = new EgovComplaintVO();
        vo.setId(id);
        vo.setStatus("REJECTED");
        vo.setApproverId(approverId);
        vo.setRejectReason(rejectReason);
        mapper.updateComplaintApproval(vo);
    }
    @Override
    public List<Map<String, Object>> selectComplaintStats() {
        return mapper.selectComplaintStats();
    }
}
