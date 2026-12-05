package egovframework.msa.policyfundapply.service.impl;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.util.Collections;
import java.util.List;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import egovframework.msa.policyfundapply.client.PolicyFundApplyFeignClient;
import egovframework.msa.policyfundapply.event.PolicyFundApplyEventPublisher;
import egovframework.msa.policyfundapply.service.PolicyFundApplyDto;

/**
 * @Class Name : EgovPolicyFundApplyMsaServiceImplTest.java
 * @Description : PolicyFundApply 전자정부 서비스 비즈니스 서비스(EgovAbstractServiceImpl) + Kafka Saga + Feign 단위 테스트
 */
@ExtendWith(MockitoExtension.class)
public class EgovPolicyFundApplyMsaServiceImplTest {

    @Mock
    private PolicyFundApplyMsaMapper policyFundApplyMsaMapper;

    @Mock
    private PolicyFundApplyFeignClient policyFundApplyFeignClient;

    @Mock
    private PolicyFundApplyEventPublisher policyFundApplyEventPublisher;

    @InjectMocks
    private EgovPolicyFundApplyMsaServiceImpl policyFundApplyMsaService;

    @Test
    @DisplayName("[TC-SVC-01] PolicyFundApply 전자정부 서비스 목록 조회 비즈니스 로직 및 Mapper 위임 검증")
    public void shouldSelectListViaMapper() throws Exception {
        PolicyFundApplyDto dto = new PolicyFundApplyDto();
        when(policyFundApplyMsaMapper.selectPolicyFundApplyList(any(PolicyFundApplyDto.class)))
            .thenReturn(Collections.singletonList(dto));

        List<PolicyFundApplyDto> result = policyFundApplyMsaService.selectPolicyFundApplyList(dto);
        assertThat(result).hasSize(1);
        verify(policyFundApplyMsaMapper).selectPolicyFundApplyList(dto);
    }

    @Test
    @DisplayName("[TC-SVC-02] PolicyFundApply 전자정부 서비스 등록 시 Mapper 저장 및 Kafka Saga 이벤트(CREATED) 발행 검증")
    public void shouldInsertAndPublishKafkaSagaEvent() throws Exception {
        PolicyFundApplyDto dto = new PolicyFundApplyDto();
        policyFundApplyMsaService.insertPolicyFundApply(dto);

        verify(policyFundApplyMsaMapper).insertPolicyFundApply(dto);
        verify(policyFundApplyEventPublisher).publishDomainEvent(eq("CREATED"), eq(dto));
    }
}
