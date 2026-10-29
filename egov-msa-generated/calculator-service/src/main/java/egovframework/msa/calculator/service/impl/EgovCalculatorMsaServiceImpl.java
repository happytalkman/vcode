package egovframework.msa.calculator.service.impl;

import java.util.List;
import java.util.UUID;
import jakarta.annotation.Resource;
import org.egovframe.rte.fdl.cmmn.EgovAbstractServiceImpl;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import egovframework.msa.calculator.client.CalculatorFeignClient;
import egovframework.msa.calculator.event.CalculatorEventPublisher;
import egovframework.msa.calculator.service.EgovCalculatorMsaService;
import egovframework.msa.calculator.service.CalculatorDto;

/**
 * @Class Name : EgovCalculatorMsaServiceImpl.java
 * @Description : 공학용 계산기 MSA 비즈니스 구현체 (EgovAbstractServiceImpl + FeignClient + Kafka Saga)
 */
@Service("calculatorMsaService")
@Transactional(rollbackFor = Exception.class)
public class EgovCalculatorMsaServiceImpl extends EgovAbstractServiceImpl implements EgovCalculatorMsaService {

    private static final Logger LOGGER = LoggerFactory.getLogger(EgovCalculatorMsaServiceImpl.class);

    @Resource(name = "calculatorMsaMapper")
    private CalculatorMsaMapper calculatorMsaMapper;

    private final CalculatorFeignClient calculatorFeignClient;
    private final CalculatorEventPublisher eventPublisher;

    public EgovCalculatorMsaServiceImpl(CalculatorFeignClient calculatorFeignClient, CalculatorEventPublisher eventPublisher) {
        this.calculatorFeignClient = calculatorFeignClient;
        this.eventPublisher = eventPublisher;
    }

    @Override
    public String insertCalculator(CalculatorDto dto) throws Exception {
        String id = dto.getExpression() != null && !dto.getExpression().isEmpty()
                ? dto.getExpression()
                : "CALCULATOR-" + UUID.randomUUID().toString().substring(0, 8).toUpperCase();
        dto.setExpression(id);
        calculatorMsaMapper.insertCalculator(dto);

        // 비동기 분산 트랜잭션 (Saga Event) 발행
        eventPublisher.publishDomainEvent("CALCULATOR_CREATED", id, dto);
        LOGGER.info("[MSA Saga] 공학용 계산기 생성 및 이벤트 발행 완료: id={}", id);
        return id;
    }

    @Override
    public void updateCalculator(CalculatorDto dto) throws Exception {
        calculatorMsaMapper.updateCalculator(dto);
        eventPublisher.publishDomainEvent("CALCULATOR_UPDATED", dto.getExpression(), dto);
    }

    @Override
    public void deleteCalculator(CalculatorDto dto) throws Exception {
        calculatorMsaMapper.deleteCalculator(dto);
        eventPublisher.publishDomainEvent("CALCULATOR_DELETED", dto.getExpression(), dto);
    }

    @Override
    @Transactional(readOnly = true)
    public CalculatorDto selectCalculator(CalculatorDto dto) throws Exception {
        CalculatorDto result = calculatorMsaMapper.selectCalculator(dto);
        if (result == null) {
            throw processException("info.nodata.msg");
        }
        return result;
    }

    @Override
    @Transactional(readOnly = true)
    public List<CalculatorDto> selectCalculatorList(CalculatorDto searchDto) throws Exception {
        return calculatorMsaMapper.selectCalculatorList(searchDto);
    }

    @Override
    @Transactional(readOnly = true)
    public int selectCalculatorListTotCnt(CalculatorDto searchDto) {
        return calculatorMsaMapper.selectCalculatorListTotCnt(searchDto);
    }

    @Override
    @Transactional(readOnly = true)
    public CalculatorDto calculateCalculator(CalculatorDto dto) throws Exception {
        if (dto.getOperation() == null || dto.getOperation().isEmpty()) {
            throw new IllegalArgumentException("연산자(operation)는 필수입니다.");
        }

        String operation = dto.getOperation().trim();
        double operand1 = dto.getOperand1();
        double operand2 = dto.getOperand2();
        double result = 0.0;
        String expression = "";

        try {
            switch (operation) {
                case "+":
                case "add":
                    result = operand1 + operand2;
                    expression = String.format("%.10g + %.10g = %.10g", operand1, operand2, result);
                    break;
                case "-":
                case "subtract":
                    result = operand1 - operand2;
                    expression = String.format("%.10g - %.10g = %.10g", operand1, operand2, result);
                    break;
                case "*":
                case "multiply":
                    result = operand1 * operand2;
                    expression = String.format("%.10g * %.10g = %.10g", operand1, operand2, result);
                    break;
                case "/":
                case "divide":
                    if (operand2 == 0) {
                        throw new ArithmeticException("0으로 나눌 수 없습니다.");
                    }
                    result = operand1 / operand2;
                    expression = String.format("%.10g / %.10g = %.10g", operand1, operand2, result);
                    break;
                case "^":
                case "pow":
                    result = Math.pow(operand1, operand2);
                    expression = String.format("%.10g ^ %.10g = %.10g", operand1, operand2, result);
                    break;
                case "sqrt":
                    if (operand1 < 0) {
                        throw new ArithmeticException("음수의 제곱근은 계산할 수 없습니다.");
                    }
                    result = Math.sqrt(operand1);
                    expression = String.format("sqrt(%.10g) = %.10g", operand1, result);
                    break;
                case "sin":
                    result = Math.sin(Math.toRadians(operand1));
                    expression = String.format("sin(%.10g°) = %.10g", operand1, result);
                    break;
                case "cos":
                    result = Math.cos(Math.toRadians(operand1));
                    expression = String.format("cos(%.10g°) = %.10g", operand1, result);
                    break;
                case "tan":
                    result = Math.tan(Math.toRadians(operand1));
                    expression = String.format("tan(%.10g°) = %.10g", operand1, result);
                    break;
                case "log":
                    if (operand1 <= 0) {
                        throw new ArithmeticException("로그는 양수에 대해서만 정의됩니다.");
                    }
                    result = Math.log(operand1);
                    expression = String.format("ln(%.10g) = %.10g", operand1, result);
                    break;
                case "log10":
                    if (operand1 <= 0) {
                        throw new ArithmeticException("상용로그는 양수에 대해서만 정의됩니다.");
                    }
                    result = Math.log10(operand1);
                    expression = String.format("log10(%.10g) = %.10g", operand1, result);
                    break;
                case "exp":
                    result = Math.exp(operand1);
                    expression = String.format("e^%.10g = %.10g", operand1, result);
                    break;
                case "abs":
                    result = Math.abs(operand1);
                    expression = String.format("|%.10g| = %.10g", operand1, result);
                    break;
                case "floor":
                    result = Math.floor(operand1);
                    expression = String.format("floor(%.10g) = %.10g", operand1, result);
                    break;
                case "ceil":
                    result = Math.ceil(operand1);
                    expression = String.format("ceil(%.10g) = %.10g", operand1, result);
                    break;
                case "round":
                    result = Math.round(operand1);
                    expression = String.format("round(%.10g) = %.10g", operand1, result);
                    break;
                default:
                    throw new IllegalArgumentException("지원하지 않는 연산자입니다: " + operation);
            }
        } catch (ArithmeticException | IllegalArgumentException e) {
            LOGGER.error("계산 오류: {}", e.getMessage());
            throw e;
        }

        dto.setResult(result);
        dto.setExpression(expression);
        LOGGER.info("계산 완료: {}", expression);
        return dto;
    }
}
