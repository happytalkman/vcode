package egovvibe.notice.service;

import java.util.List;
import java.util.Map;

import egovvibe.notice.vo.EgovNoticeVO;
import egovvibe.notice.vo.EgovNoticeSearchVO;

import org.egovframe.rte.fdl.cmmn.exception.EgovBizException;

public interface EgovNoticeService {

    List<EgovNoticeVO> selectNoticeList(EgovNoticeSearchVO searchVO);

    int selectNoticeListTotalCount(EgovNoticeSearchVO searchVO);

    EgovNoticeVO selectNotice(Long id) throws EgovBizException;

    void insertNotice(EgovNoticeVO vo);

    void updateNotice(EgovNoticeVO vo) throws EgovBizException;

    void deleteNotice(Long id);

    void approveNotice(Long id, String approverId) throws EgovBizException;

    void rejectNotice(Long id, String approverId, String rejectReason) throws EgovBizException;
    List<Map<String, Object>> selectNoticeStats();
}
