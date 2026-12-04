package egovframework.msa.policyfundapply.service;

import java.util.List;

public interface EgovPolicyFundApplyMsaService {
    String insertPolicyFundApply(PolicyFundApplyDto dto) throws Exception;
    void updatePolicyFundApply(PolicyFundApplyDto dto) throws Exception;
    void deletePolicyFundApply(PolicyFundApplyDto dto) throws Exception;
    PolicyFundApplyDto selectPolicyFundApply(PolicyFundApplyDto dto) throws Exception;
    List<PolicyFundApplyDto> selectPolicyFundApplyList(PolicyFundApplyDto searchDto) throws Exception;
    int selectPolicyFundApplyListTotCnt(PolicyFundApplyDto searchDto);
}
