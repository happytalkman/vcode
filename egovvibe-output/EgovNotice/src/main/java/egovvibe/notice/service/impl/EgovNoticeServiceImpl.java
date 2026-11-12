package egovvibe.notice.service.impl;

import java.util.List;
import java.util.Map;

import jakarta.annotation.Resource;

import org.egovframe.rte.fdl.cmmn.EgovAbstractServiceImpl;
import org.egovframe.rte.fdl.cmmn.exception.EgovBizException;
import org.springframework.stereotype.Service;

import egovvibe.notice.mapper.EgovNoticeMapper;
import egovvibe.notice.service.EgovNoticeService;
import egovvibe.notice.vo.EgovNoticeSearchVO;
import egovvibe.notice.vo.EgovNoticeVO;

@Service("egovNoticeService")
public class EgovNoticeServiceImpl extends EgovAbstractServiceImpl implements EgovNoticeService {

    @Resource(name = "egovNoticeMapper")
    private EgovNoticeMapper mapper;

    @Override
    public List<EgovNoticeVO> selectNoticeList(EgovNoticeSearchVO searchVO) {
        return mapper.selectNoticeList(searchVO);
    }

    @Override
    public int selectNoticeListTotalCount(EgovNoticeSearchVO searchVO) {
        return mapper.selectNoticeListTotalCount(searchVO);
    }

    @Override
    public EgovNoticeVO selectNotice(Long id) throws EgovBizException {
        EgovNoticeVO vo = mapper.selectNotice(id);
        if (vo == null) {
            throw new EgovBizException("error.egovNotice.notfound");
        }
        mapper.updateNoticeHitCnt(id);
        vo.setHitCnt(vo.getHitCnt() + 1);
        return vo;
    }

    @Override
    public void insertNotice(EgovNoticeVO vo) {
        if (vo.getStatus() == null || vo.getStatus().isEmpty()) {
            vo.setStatus("REQUESTED"); // 워크플로 기본 상태 (DDL DEFAULT 'REQUESTED'와 정합)
        }
        mapper.insertNotice(vo);
    }

    @Override
    public void updateNotice(EgovNoticeVO vo) {
        mapper.updateNotice(vo);
    }

    @Override
    public void deleteNotice(Long id) {
        mapper.deleteNotice(id);
    }

    @Override
    public void approveNotice(Long id, String approverId) throws EgovBizException {
        EgovNoticeVO found = mapper.selectNotice(id);
        if (found == null) {
            throw new EgovBizException("error.egovNotice.notfound");
        }
        if ("APPROVED".equals(found.getStatus()) || "REJECTED".equals(found.getStatus())) {
            throw new EgovBizException("error.egovNotice.alreadyprocessed"); // 최종 상태 재처리 금지
        }
        EgovNoticeVO vo = new EgovNoticeVO();
        vo.setId(id);
        vo.setStatus("APPROVED");
        vo.setApproverId(approverId);
        mapper.updateNoticeApproval(vo);
    }

    @Override
    public void rejectNotice(Long id, String approverId, String rejectReason) throws EgovBizException {
        EgovNoticeVO found = mapper.selectNotice(id);
        if (found == null) {
            throw new EgovBizException("error.egovNotice.notfound");
        }
        if ("APPROVED".equals(found.getStatus()) || "REJECTED".equals(found.getStatus())) {
            throw new EgovBizException("error.egovNotice.alreadyprocessed"); // 최종 상태 재처리 금지
        }
        EgovNoticeVO vo = new EgovNoticeVO();
        vo.setId(id);
        vo.setStatus("REJECTED");
        vo.setApproverId(approverId);
        vo.setRejectReason(rejectReason);
        mapper.updateNoticeApproval(vo);
    }
    @Override
    public List<Map<String, Object>> selectNoticeStats() {
        return mapper.selectNoticeStats();
    }
}
