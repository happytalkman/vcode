package egovvibe.complaint.service;

import java.util.List;
import java.util.Map;

import egovvibe.complaint.vo.EgovComplaintVO;
import egovvibe.complaint.vo.EgovComplaintSearchVO;

import org.egovframe.rte.fdl.cmmn.exception.EgovBizException;

public interface EgovComplaintService {

    List<EgovComplaintVO> selectComplaintList(EgovComplaintSearchVO searchVO);

    int selectComplaintListTotalCount(EgovComplaintSearchVO searchVO);

    EgovComplaintVO selectComplaint(Long id) throws EgovBizException;

    void insertComplaint(EgovComplaintVO vo);

    void updateComplaint(EgovComplaintVO vo) throws EgovBizException;

    void deleteComplaint(Long id);

    void approveComplaint(Long id, String approverId) throws EgovBizException;

    void rejectComplaint(Long id, String approverId, String rejectReason) throws EgovBizException;
    List<Map<String, Object>> selectComplaintStats();
}
