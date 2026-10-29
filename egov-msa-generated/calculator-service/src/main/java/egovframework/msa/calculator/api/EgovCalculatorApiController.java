package egovframework.msa.calculator.web;

import java.util.HashMap;
import java.util.List;
import java.util.Map;
import jakarta.annotation.Resource;
import jakarta.validation.Valid;
import org.egovframe.rte.ptl.mvc.tags.ui.pagination.PaginationInfo;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import io.github.resilience4j.circuitbreaker.annotation.CircuitBreaker;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import egovframework.msa.calculator.service.EgovCalculatorMsaService;
import egovframework.msa.calculator.service.CalculatorDto;

/**
 * @Class Name : EgovCalculatorApiController.java
 * @Description : 공학용 계산기 클라우드 네이티브 MSA RESTful 컨트롤러 (OpenAPI 3 + CircuitBreaker)
 */
@Tag(name = "공학용 계산기 MSA API", description = "전자정부 클라우드 네이티브 calculator-service REST 엔드포인트")
@RestController
@RequestMapping("/api/v1/calculators")
public class EgovCalculatorApiController {

    private static final Logger LOGGER = LoggerFactory.getLogger(EgovCalculatorApiController.class);

    @Resource(name = "calculatorMsaService")
    private EgovCalculatorMsaService calculatorMsaService;

    @Operation(summary = "공학용 계산기 목록 페이징 조회", description = "PaginationInfo 기반 표준 페이징 목록을 JSON으로 반환합니다.")
    @GetMapping
    @CircuitBreaker(name = "calculatorCircuitBreaker", fallbackMethod = "fallbackSelectList")
    public ResponseEntity<Map<String, Object>> selectCalculatorList(@ModelAttribute CalculatorDto searchDto) throws Exception {
        PaginationInfo paginationInfo = new PaginationInfo();
        paginationInfo.setCurrentPageNo(searchDto.getPageIndex());
        paginationInfo.setRecordCountPerPage(searchDto.getPageUnit());
        paginationInfo.setPageSize(10);

        searchDto.setFirstIndex(paginationInfo.getFirstRecordIndex());
        searchDto.setRecordCountPerPage(paginationInfo.getRecordCountPerPage());

        List<CalculatorDto> items = calculatorMsaService.selectCalculatorList(searchDto);
        int totalCount = calculatorMsaService.selectCalculatorListTotCnt(searchDto);
        paginationInfo.setTotalRecordCount(totalCount);

        Map<String, Object> body = new HashMap<>();
        body.put("status", "SUCCESS");
        body.put("serviceId", "calculator-service");
        body.put("data", items);
        body.put("pagination", paginationInfo);
        return ResponseEntity.ok(body);
    }

    @Operation(summary = "공학용 계산기 단건 상세 조회")
    @GetMapping("/{id}")
    public ResponseEntity<Map<String, Object>> selectCalculator(@PathVariable("id") String id) throws Exception {
        CalculatorDto dto = new CalculatorDto();
        dto.setExpression(id);
        CalculatorDto result = calculatorMsaService.selectCalculator(dto);
        Map<String, Object> body = new HashMap<>();
        body.put("status", "SUCCESS");
        body.put("data", result);
        return ResponseEntity.ok(body);
    }

    @Operation(summary = "공학용 계산기 신규 등록 (Kafka Saga 이벤트 발행 포함)")
    @PostMapping
    public ResponseEntity<Map<String, Object>> insertCalculator(@Valid @RequestBody CalculatorDto dto) throws Exception {
        String createdId = calculatorMsaService.insertCalculator(dto);
        Map<String, Object> body = new HashMap<>();
        body.put("status", "CREATED");
        body.put("id", createdId);
        return ResponseEntity.status(HttpStatus.CREATED).body(body);
    }

    @Operation(summary = "공학용 계산기 수정")
    @PutMapping("/{id}")
    public ResponseEntity<Map<String, Object>> updateCalculator(@PathVariable("id") String id, @Valid @RequestBody CalculatorDto dto) throws Exception {
        dto.setExpression(id);
        calculatorMsaService.updateCalculator(dto);
        Map<String, Object> body = new HashMap<>();
        body.put("status", "UPDATED");
        body.put("id", id);
        return ResponseEntity.ok(body);
    }

    @Operation(summary = "공학용 계산기 삭제")
    @DeleteMapping("/{id}")
    public ResponseEntity<Map<String, Object>> deleteCalculator(@PathVariable("id") String id) throws Exception {
        CalculatorDto dto = new CalculatorDto();
        dto.setExpression(id);
        calculatorMsaService.deleteCalculator(dto);
        Map<String, Object> body = new HashMap<>();
        body.put("status", "DELETED");
        return ResponseEntity.ok(body);
    }

    @Operation(summary = "공학용 계산기 연산 수행 (덧셈, 뺄셈, 곱셈, 나눗셈, 제곱, 제곱근, 삼각함수 등)")
    @PostMapping("/calculate")
    @CircuitBreaker(name = "calculatorCircuitBreaker", fallbackMethod = "fallbackCalculate")
    public ResponseEntity<Map<String, Object>> calculateCalculator(@Valid @RequestBody CalculatorDto dto) throws Exception {
        CalculatorDto result = calculatorMsaService.calculateCalculator(dto);
        Map<String, Object> body = new HashMap<>();
        body.put("status", "SUCCESS");
        body.put("data", result);
        return ResponseEntity.ok(body);
    }

    /** Resilience4j CircuitBreaker 장애 격리 Fallback */
    public ResponseEntity<Map<String, Object>> fallbackSelectList(CalculatorDto searchDto, Throwable t) {
        LOGGER.error("[CircuitBreaker Fallback] calculator-service 장애 감지: {}", t.getMessage());
        Map<String, Object> fallback = new HashMap<>();
        fallback.put("status", "DEGRADED_FALLBACK");
        fallback.put("serviceId", "calculator-service");
        fallback.put("data", List.of());
        fallback.put("message", "일시적인 서비스 지연으로 서킷브레이커 보호 모드가 작동 중입니다.");
        return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).body(fallback);
    }

    /** 계산 전용 Fallback */
    public ResponseEntity<Map<String, Object>> fallbackCalculate(CalculatorDto dto, Throwable t) {
        LOGGER.error("[CircuitBreaker Fallback] 계산 서비스 장애 감지: {}", t.getMessage());
        Map<String, Object> fallback = new HashMap<>();
        fallback.put("status", "DEGRADED_FALLBACK");
        fallback.put("serviceId", "calculator-service");
        fallback.put("data", null);
        fallback.put("message", "계산 서비스 일시 지연으로 보호 모드 작동 중입니다.");
        return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).body(fallback);
    }
}
