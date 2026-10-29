package egovframework.msa.welfare.service.impl;

import java.util.List;
import java.util.UUID;
import jakarta.annotation.Resource;
import org.egovframe.rte.fdl.cmmn.EgovAbstractServiceImpl;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import egovframework.msa.welfare.client.WelfareOrderFeignClient;
import egovframework.msa.welfare.event.WelfareOrderEventPublisher;
import egovframework.msa.welfare.service.EgovWelfareOrderMsaService;
import egovframework.msa.welfare.service.WelfareOrderDto;

/**
 * @Class Name : EgovWelfareOrderMsaServiceImpl.java
 * @Description : 대민복지바우처신청 MSA 비즈니스 구현체 (EgovAbstractServiceImpl + FeignClient + Kafka Saga)
 */
@Service("welfareOrderMsaService")
@Transactional(rollbackFor = Exception.class)
public class EgovWelfareOrderMsaServiceImpl extends EgovAbstractServiceImpl implements EgovWelfareOrderMsaService {

    private static final Logger LOGGER = LoggerFactory.getLogger(EgovWelfareOrderMsaServiceImpl.class);

    @Resource(name = "welfareOrderMsaMapper")
    private WelfareOrderMsaMapper welfareOrderMsaMapper;

    private final WelfareOrderFeignClient welfareOrderFeignClient;
    private final WelfareOrderEventPublisher eventPublisher;

    public EgovWelfareOrderMsaServiceImpl(WelfareOrderFeignClient welfareOrderFeignClient, WelfareOrderEventPublisher eventPublisher) {
        this.welfareOrderFeignClient = welfareOrderFeignClient;
        this.eventPublisher = eventPublisher;
    }

    @Override
    public String insertWelfareOrder(WelfareOrderDto dto) throws Exception {
        String id = dto.getOrderId() != null && !dto.getOrderId().isEmpty()
                ? dto.getOrderId()
                : "WELFAREORDER-" + UUID.randomUUID().toString().substring(0, 8).toUpperCase();
        dto.setOrderId(id);
        welfareOrderMsaMapper.insertWelfareOrder(dto);

        // 비동기 분산 트랜잭션 (Saga Event) 발행
        eventPublisher.publishDomainEvent("WELFAREORDER_CREATED", id, dto);
        LOGGER.info("[MSA Saga] 대민복지바우처신청 생성 및 이벤트 발행 완료: id={}", id);
        return id;
    }

    @Override
    public void updateWelfareOrder(WelfareOrderDto dto) throws Exception {
        welfareOrderMsaMapper.updateWelfareOrder(dto);
        eventPublisher.publishDomainEvent("WELFAREORDER_UPDATED", dto.getOrderId(), dto);
    }

    @Override
    public void deleteWelfareOrder(WelfareOrderDto dto) throws Exception {
        welfareOrderMsaMapper.deleteWelfareOrder(dto);
        eventPublisher.publishDomainEvent("WELFAREORDER_DELETED", dto.getOrderId(), dto);
    }

    @Override
    @Transactional(readOnly = true)
    public WelfareOrderDto selectWelfareOrder(WelfareOrderDto dto) throws Exception {
        WelfareOrderDto result = welfareOrderMsaMapper.selectWelfareOrder(dto);
        if (result == null) {
            throw processException("info.nodata.msg");
        }
        return result;
    }

    @Override
    @Transactional(readOnly = true)
    public List<WelfareOrderDto> selectWelfareOrderList(WelfareOrderDto searchDto) throws Exception {
        return welfareOrderMsaMapper.selectWelfareOrderList(searchDto);
    }

    @Override
    @Transactional(readOnly = true)
    public int selectWelfareOrderListTotCnt(WelfareOrderDto searchDto) {
        return welfareOrderMsaMapper.selectWelfareOrderListTotCnt(searchDto);
    }
}
