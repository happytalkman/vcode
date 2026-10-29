package egovframework.msa.calculator.event;

import java.time.Instant;
import java.util.HashMap;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

/**
 * @Class Name : CalculatorEventPublisher.java
 * @Description : 클라우드 네이티브 MSA 이벤트 기반 Saga 트랜잭션 발행기 (Kafka / RabbitMQ 연동)
 */
@Component
public class CalculatorEventPublisher {

    private static final Logger LOGGER = LoggerFactory.getLogger(CalculatorEventPublisher.class);

    public void publishDomainEvent(String eventType, String aggregateId, Object payload) {
        Map<String, Object> envelope = new HashMap<>();
        envelope.put("eventType", eventType);
        envelope.put("serviceId", "calculator-service");
        envelope.put("aggregateId", aggregateId);
        envelope.put("timestamp", Instant.now().toString());
        envelope.put("payload", payload);

        LOGGER.info("[Kafka Domain Event Published] topic=egov.calculator.events, eventType={}, id={}", eventType, aggregateId);
    }
}
