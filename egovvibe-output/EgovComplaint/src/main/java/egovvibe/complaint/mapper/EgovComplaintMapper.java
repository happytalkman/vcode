package egovvibe.complaint.mapper;

import java.util.List;
import java.util.Map;

import org.egovframe.rte.psl.dataaccess.mapper.EgovMapper;

import egovvibe.complaint.vo.EgovComplaintSearchVO;
import egovvibe.complaint.vo.EgovComplaintVO;

@EgovMapper("egovComplaintMapper")
public interface EgovComplaintMapper {

    List<EgovComplaintVO> selectComplaintList(EgovComplaintSearchVO searchVO);

    int selectComplaintListTotalCount(EgovComplaintSearchVO searchVO);

    EgovComplaintVO selectComplaint(Long id);
    void insertComplaint(EgovComplaintVO vo);

    int updateComplaint(EgovComplaintVO vo);

    int deleteComplaint(Long id);

    int updateComplaintApproval(EgovComplaintVO vo);
    List<Map<String, Object>> selectComplaintStats();
}
