package egovvibe.notice.mapper;

import java.util.List;
import java.util.Map;

import org.egovframe.rte.psl.dataaccess.mapper.EgovMapper;

import egovvibe.notice.vo.EgovNoticeSearchVO;
import egovvibe.notice.vo.EgovNoticeVO;

@EgovMapper("egovNoticeMapper")
public interface EgovNoticeMapper {

    List<EgovNoticeVO> selectNoticeList(EgovNoticeSearchVO searchVO);

    int selectNoticeListTotalCount(EgovNoticeSearchVO searchVO);

    EgovNoticeVO selectNotice(Long id);
    void updateNoticeHitCnt(Long id);

    void insertNotice(EgovNoticeVO vo);

    int updateNotice(EgovNoticeVO vo);

    int deleteNotice(Long id);

    int updateNoticeApproval(EgovNoticeVO vo);
    List<Map<String, Object>> selectNoticeStats();
}
