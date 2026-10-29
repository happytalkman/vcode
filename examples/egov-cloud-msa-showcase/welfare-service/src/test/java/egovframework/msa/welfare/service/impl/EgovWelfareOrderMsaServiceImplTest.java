package egovframework.msa.welfare.service.impl;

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
import egovframework.msa.welfare.client.WelfareOrderFeignClient;
import egovframework.msa.welfare.event.WelfareOrderEventPublisher;
import egovframework.msa.welfare.service.WelfareOrderDto;

/**
 * @Class Name : EgovWelfareOrderMsaServiceImplTest.java
 * @Description : 대민복지바우처신청 비즈니스 서비스(EgovAbstractServiceImpl) + Kafka Saga + Feign 단위 테스트
 */
@ExtendWith(MockitoExtension.class)
public class EgovWelfareOrderMsaServiceImplTest {

    @Mock
    private WelfareOrderMsaMapper welfareOrderMsaMapper;

    @Mock
    private WelfareOrderFeignClient welfareOrderFeignClient;

    @Mock
    private WelfareOrderEventPublisher welfareOrderEventPublisher;

    @InjectMocks
    private EgovWelfareOrderMsaServiceImpl welfareOrderMsaService;

    @Test
    @DisplayName("[TC-SVC-01] 대민복지바우처신청 목록 조회 비즈니스 로직 및 Mapper 위임 검증")
    public void shouldSelectListViaMapper() throws Exception {
        WelfareOrderDto dto = new WelfareOrderDto();
        when(welfareOrderMsaMapper.selectWelfareOrderList(any(WelfareOrderDto.class)))
            .thenReturn(Collections.singletonList(dto));

        List<WelfareOrderDto> result = welfareOrderMsaService.selectWelfareOrderList(dto);
        assertThat(result).hasSize(1);
        verify(welfareOrderMsaMapper).selectWelfareOrderList(dto);
    }

    @Test
    @DisplayName("[TC-SVC-02] 대민복지바우처신청 등록 시 Mapper 저장 및 Kafka Saga 이벤트(CREATED) 발행 검증")
    public void shouldInsertAndPublishKafkaSagaEvent() throws Exception {
        WelfareOrderDto dto = new WelfareOrderDto();
        welfareOrderMsaService.insertWelfareOrder(dto);

        verify(welfareOrderMsaMapper).insertWelfareOrder(dto);
        verify(welfareOrderEventPublisher).publishDomainEvent(eq("CREATED"), eq(dto));
    }
}
