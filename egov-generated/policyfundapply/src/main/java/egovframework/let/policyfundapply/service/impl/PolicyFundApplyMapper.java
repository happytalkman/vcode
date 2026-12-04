package egovframework.let.policyfundapply.service.impl;

import java.util.List;
import org.egovframe.rte.psl.dataaccess.mapper.Mapper;
import egovframework.let.policyfundapply.service.PolicyFundApplyDefaultVO;
import egovframework.let.policyfundapply.service.PolicyFundApplyVO;

/**
 * @Class Name : PolicyFundApplyMapper.java
 * @Description : 소상공인 정책자금 신청·심사 MyBatis 데이터 접근 인터페이스 (@Mapper 표준)
 */
@Mapper("policyFundApplyMapper")
public interface PolicyFundApplyMapper {

    void insertPolicyFundApply(PolicyFundApplyVO vo) throws Exception;

    void updatePolicyFundApply(PolicyFundApplyVO vo) throws Exception;

    void deletePolicyFundApply(PolicyFundApplyVO vo) throws Exception;

    PolicyFundApplyVO selectPolicyFundApply(PolicyFundApplyVO vo) throws Exception;

    List<?> selectPolicyFundApplyList(PolicyFundApplyDefaultVO searchVO) throws Exception;

    int selectPolicyFundApplyListTotCnt(PolicyFundApplyDefaultVO searchVO);
}
