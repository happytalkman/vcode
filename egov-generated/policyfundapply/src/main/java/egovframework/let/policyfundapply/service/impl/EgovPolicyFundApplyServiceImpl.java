package egovframework.let.policyfundapply.service.impl;

import java.util.List;
import jakarta.annotation.Resource;
import org.egovframe.rte.fdl.cmmn.EgovAbstractServiceImpl;
import org.egovframe.rte.fdl.idgnr.EgovIdGnrService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import egovframework.let.policyfundapply.service.EgovPolicyFundApplyService;
import egovframework.let.policyfundapply.service.PolicyFundApplyDefaultVO;
import egovframework.let.policyfundapply.service.PolicyFundApplyVO;

/**
 * @Class Name : EgovPolicyFundApplyServiceImpl.java
 * @Description : 소상공인 정책자금 신청·심사 비즈니스 구현 클래스 (EgovAbstractServiceImpl 표준 상속)
 */
@Service("policyFundApplyService")
public class EgovPolicyFundApplyServiceImpl extends EgovAbstractServiceImpl implements EgovPolicyFundApplyService {

    private static final Logger LOGGER = LoggerFactory.getLogger(EgovPolicyFundApplyServiceImpl.class);

    @Resource(name = "policyFundApplyMapper")
    private PolicyFundApplyMapper policyFundApplyMapper;

    @Resource(name = "egovPolicyFundApplyIdGnrService")
    private EgovIdGnrService egovIdGnrService;

    @Override
    public String insertPolicyFundApply(PolicyFundApplyVO vo) throws Exception {
        LOGGER.debug("소상공인 정책자금 신청·심사 신규 등록 요청: {}", vo);
        String id = egovIdGnrService.getNextStringId();
        vo.setReqId(id);
        policyFundApplyMapper.insertPolicyFundApply(vo);
        return id;
    }

    @Override
    public void updatePolicyFundApply(PolicyFundApplyVO vo) throws Exception {
        policyFundApplyMapper.updatePolicyFundApply(vo);
    }

    @Override
    public void deletePolicyFundApply(PolicyFundApplyVO vo) throws Exception {
        policyFundApplyMapper.deletePolicyFundApply(vo);
    }

    @Override
    public PolicyFundApplyVO selectPolicyFundApply(PolicyFundApplyVO vo) throws Exception {
        PolicyFundApplyVO resultVO = policyFundApplyMapper.selectPolicyFundApply(vo);
        if (resultVO == null) {
            throw processException("info.nodata.msg");
        }
        return resultVO;
    }

    @Override
    public List<?> selectPolicyFundApplyList(PolicyFundApplyDefaultVO searchVO) throws Exception {
        return policyFundApplyMapper.selectPolicyFundApplyList(searchVO);
    }

    @Override
    public int selectPolicyFundApplyListTotCnt(PolicyFundApplyDefaultVO searchVO) {
        return policyFundApplyMapper.selectPolicyFundApplyListTotCnt(searchVO);
    }
}
