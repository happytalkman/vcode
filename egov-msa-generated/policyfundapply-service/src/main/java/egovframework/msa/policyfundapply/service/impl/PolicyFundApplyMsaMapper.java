package egovframework.msa.policyfundapply.service.impl;

import java.util.List;
import org.egovframe.rte.psl.dataaccess.mapper.Mapper;
import egovframework.msa.policyfundapply.service.PolicyFundApplyDto;

@Mapper("policyFundApplyMsaMapper")
public interface PolicyFundApplyMsaMapper {
    void insertPolicyFundApply(PolicyFundApplyDto dto) throws Exception;
    void updatePolicyFundApply(PolicyFundApplyDto dto) throws Exception;
    void deletePolicyFundApply(PolicyFundApplyDto dto) throws Exception;
    PolicyFundApplyDto selectPolicyFundApply(PolicyFundApplyDto dto) throws Exception;
    List<PolicyFundApplyDto> selectPolicyFundApplyList(PolicyFundApplyDto searchDto) throws Exception;
    int selectPolicyFundApplyListTotCnt(PolicyFundApplyDto searchDto);
}
