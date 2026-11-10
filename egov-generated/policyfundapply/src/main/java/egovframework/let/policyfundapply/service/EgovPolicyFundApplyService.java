package egovframework.let.policyfundapply.service;

import java.util.List;

/**
 * @Class Name : EgovPolicyFundApplyService.java
 * @Description : 소상공인 정책자금 신청·심사 비즈니스 로직 표준 인터페이스
 */
public interface EgovPolicyFundApplyService {

    /**
     * 소상공인 정책자금 신청·심사 정보를 신규 등록한다.
     * @param vo - 등록할 정보가 담긴 PolicyFundApplyVO
     * @return 등록 결과 ID
     * @exception Exception
     */
    String insertPolicyFundApply(PolicyFundApplyVO vo) throws Exception;

    /**
     * 소상공인 정책자금 신청·심사 정보를 수정한다.
     * @param vo - 수정할 정보가 담긴 PolicyFundApplyVO
     * @exception Exception
     */
    void updatePolicyFundApply(PolicyFundApplyVO vo) throws Exception;

    /**
     * 소상공인 정책자금 신청·심사 정보를 삭제한다.
     * @param vo - 삭제할 정보가 담긴 PolicyFundApplyVO
     * @exception Exception
     */
    void deletePolicyFundApply(PolicyFundApplyVO vo) throws Exception;

    /**
     * 소상공인 정책자금 신청·심사 상세 정보를 조회한다.
     * @param vo - 조회할 정보가 담긴 PolicyFundApplyVO
     * @return 조회한 PolicyFundApplyVO
     * @exception Exception
     */
    PolicyFundApplyVO selectPolicyFundApply(PolicyFundApplyVO vo) throws Exception;

    /**
     * 소상공인 정책자금 신청·심사 목록을 조회한다.
     * @param searchVO - 조회할 조건이 담긴 PolicyFundApplyDefaultVO
     * @return PolicyFundApply 목록
     * @exception Exception
     */
    List<?> selectPolicyFundApplyList(PolicyFundApplyDefaultVO searchVO) throws Exception;

    /**
     * 소상공인 정책자금 신청·심사 총 갯수를 조회한다.
     * @param searchVO - 조회할 조건이 담긴 PolicyFundApplyDefaultVO
     * @return 총 건수
     */
    int selectPolicyFundApplyListTotCnt(PolicyFundApplyDefaultVO searchVO);
}
