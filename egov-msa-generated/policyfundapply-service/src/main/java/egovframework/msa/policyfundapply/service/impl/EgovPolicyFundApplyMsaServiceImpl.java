package egovframework.msa.policyfundapply.service.impl;

import java.util.List;
import java.util.UUID;
import jakarta.annotation.Resource;
import org.egovframe.rte.fdl.cmmn.EgovAbstractServiceImpl;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import egovframework.msa.policyfundapply.client.PolicyFundApplyFeignClient;
import egovframework.msa.policyfundapply.event.PolicyFundApplyEventPublisher;
import egovframework.msa.policyfundapply.service.EgovPolicyFundApplyMsaService;
import egovframework.msa.policyfundapply.service.PolicyFundApplyDto;

/**
 * @Class Name : EgovPolicyFundApplyMsaServiceImpl.java
 * @Description : PolicyFundApply 전자정부 서비스 MSA 비즈니스 구현체 (EgovAbstractServiceImpl + FeignClient + Kafka Saga)
 */
@Service("policyFundApplyMsaService")
@Transactional(rollbackFor = Exception.class)
public class EgovPolicyFundApplyMsaServiceImpl extends EgovAbstractServiceImpl implements EgovPolicyFundApplyMsaService {

    private static final Logger LOGGER = LoggerFactory.getLogger(EgovPolicyFundApplyMsaServiceImpl.class);

    @Resource(name = "policyFundApplyMsaMapper")
    private PolicyFundApplyMsaMapper policyFundApplyMsaMapper;

    private final PolicyFundApplyFeignClient policyFundApplyFeignClient;
    private final PolicyFundApplyEventPublisher eventPublisher;

    public EgovPolicyFundApplyMsaServiceImpl(PolicyFundApplyFeignClient policyFundApplyFeignClient, PolicyFundApplyEventPublisher eventPublisher) {
        this.policyFundApplyFeignClient = policyFundApplyFeignClient;
        this.eventPublisher = eventPublisher;
    }

    @Override
    public String insertPolicyFundApply(PolicyFundApplyDto dto) throws Exception {
        String id = dto.getReqId() != null && !dto.getReqId().isEmpty()
                ? dto.getReqId()
                : "POLICYFUNDAPPLY-" + UUID.randomUUID().toString().substring(0, 8).toUpperCase();
        dto.setReqId(id);
        policyFundApplyMsaMapper.insertPolicyFundApply(dto);

        // 비동기 분산 트랜잭션 (Saga Event) 발행
        eventPublisher.publishDomainEvent("POLICYFUNDAPPLY_CREATED", id, dto);
        LOGGER.info("[MSA Saga] PolicyFundApply 전자정부 서비스 생성 및 이벤트 발행 완료: id={}", id);
        return id;
    }

    @Override
    public void updatePolicyFundApply(PolicyFundApplyDto dto) throws Exception {
        policyFundApplyMsaMapper.updatePolicyFundApply(dto);
        eventPublisher.publishDomainEvent("POLICYFUNDAPPLY_UPDATED", dto.getReqId(), dto);
    }

    @Override
    public void deletePolicyFundApply(PolicyFundApplyDto dto) throws Exception {
        policyFundApplyMsaMapper.deletePolicyFundApply(dto);
        eventPublisher.publishDomainEvent("POLICYFUNDAPPLY_DELETED", dto.getReqId(), dto);
    }

    @Override
    @Transactional(readOnly = true)
    public PolicyFundApplyDto selectPolicyFundApply(PolicyFundApplyDto dto) throws Exception {
        PolicyFundApplyDto result = policyFundApplyMsaMapper.selectPolicyFundApply(dto);
        if (result == null) {
            throw processException("info.nodata.msg");
        }
        return result;
    }

    @Override
    @Transactional(readOnly = true)
    public List<PolicyFundApplyDto> selectPolicyFundApplyList(PolicyFundApplyDto searchDto) throws Exception {
        return policyFundApplyMsaMapper.selectPolicyFundApplyList(searchDto);
    }

    @Override
    @Transactional(readOnly = true)
    public int selectPolicyFundApplyListTotCnt(PolicyFundApplyDto searchDto) {
        return policyFundApplyMsaMapper.selectPolicyFundApplyListTotCnt(searchDto);
    }
}
