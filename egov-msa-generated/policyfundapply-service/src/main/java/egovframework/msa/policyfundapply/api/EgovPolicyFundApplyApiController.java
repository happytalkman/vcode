package egovframework.msa.policyfundapply.web;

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
import egovframework.msa.policyfundapply.service.EgovPolicyFundApplyMsaService;
import egovframework.msa.policyfundapply.service.PolicyFundApplyDto;

/**
 * @Class Name : EgovPolicyFundApplyApiController.java
 * @Description : PolicyFundApply 전자정부 서비스 클라우드 네이티브 MSA RESTful 컨트롤러 (OpenAPI 3 + CircuitBreaker)
 */
@Tag(name = "PolicyFundApply 전자정부 서비스 MSA API", description = "전자정부 클라우드 네이티브 policyfundapply-service REST 엔드포인트")
@RestController
@RequestMapping("/api/v1/policyfundapplys")
public class EgovPolicyFundApplyApiController {

    private static final Logger LOGGER = LoggerFactory.getLogger(EgovPolicyFundApplyApiController.class);

    @Resource(name = "policyFundApplyMsaService")
    private EgovPolicyFundApplyMsaService policyFundApplyMsaService;

    @Operation(summary = "PolicyFundApply 전자정부 서비스 목록 페이징 조회", description = "PaginationInfo 기반 표준 페이징 목록을 JSON으로 반환합니다.")
    @GetMapping
    @CircuitBreaker(name = "policyFundApplyCircuitBreaker", fallbackMethod = "fallbackSelectList")
    public ResponseEntity<Map<String, Object>> selectPolicyFundApplyList(@ModelAttribute PolicyFundApplyDto searchDto) throws Exception {
        PaginationInfo paginationInfo = new PaginationInfo();
        paginationInfo.setCurrentPageNo(searchDto.getPageIndex());
        paginationInfo.setRecordCountPerPage(searchDto.getPageUnit());
        paginationInfo.setPageSize(10);

        searchDto.setFirstIndex(paginationInfo.getFirstRecordIndex());
        searchDto.setRecordCountPerPage(paginationInfo.getRecordCountPerPage());

        List<PolicyFundApplyDto> items = policyFundApplyMsaService.selectPolicyFundApplyList(searchDto);
        int totalCount = policyFundApplyMsaService.selectPolicyFundApplyListTotCnt(searchDto);
        paginationInfo.setTotalRecordCount(totalCount);

        Map<String, Object> body = new HashMap<>();
        body.put("status", "SUCCESS");
        body.put("serviceId", "policyfundapply-service");
        body.put("data", items);
        body.put("pagination", paginationInfo);
        return ResponseEntity.ok(body);
    }

    @Operation(summary = "PolicyFundApply 전자정부 서비스 단건 상세 조회")
    @GetMapping("/{id}")
    public ResponseEntity<Map<String, Object>> selectPolicyFundApply(@PathVariable("id") String id) throws Exception {
        PolicyFundApplyDto dto = new PolicyFundApplyDto();
        dto.setReqId(id);
        PolicyFundApplyDto result = policyFundApplyMsaService.selectPolicyFundApply(dto);
        Map<String, Object> body = new HashMap<>();
        body.put("status", "SUCCESS");
        body.put("data", result);
        return ResponseEntity.ok(body);
    }

    @Operation(summary = "PolicyFundApply 전자정부 서비스 신규 등록 (Kafka Saga 이벤트 발행 포함)")
    @PostMapping
    public ResponseEntity<Map<String, Object>> insertPolicyFundApply(@Valid @RequestBody PolicyFundApplyDto dto) throws Exception {
        String createdId = policyFundApplyMsaService.insertPolicyFundApply(dto);
        Map<String, Object> body = new HashMap<>();
        body.put("status", "CREATED");
        body.put("id", createdId);
        return ResponseEntity.status(HttpStatus.CREATED).body(body);
    }

    @Operation(summary = "PolicyFundApply 전자정부 서비스 수정")
    @PutMapping("/{id}")
    public ResponseEntity<Map<String, Object>> updatePolicyFundApply(@PathVariable("id") String id, @Valid @RequestBody PolicyFundApplyDto dto) throws Exception {
        dto.setReqId(id);
        policyFundApplyMsaService.updatePolicyFundApply(dto);
        Map<String, Object> body = new HashMap<>();
        body.put("status", "UPDATED");
        body.put("id", id);
        return ResponseEntity.ok(body);
    }

    @Operation(summary = "PolicyFundApply 전자정부 서비스 삭제")
    @DeleteMapping("/{id}")
    public ResponseEntity<Map<String, Object>> deletePolicyFundApply(@PathVariable("id") String id) throws Exception {
        PolicyFundApplyDto dto = new PolicyFundApplyDto();
        dto.setReqId(id);
        policyFundApplyMsaService.deletePolicyFundApply(dto);
        Map<String, Object> body = new HashMap<>();
        body.put("status", "DELETED");
        return ResponseEntity.ok(body);
    }

    /** Resilience4j CircuitBreaker 장애 격리 Fallback */
    public ResponseEntity<Map<String, Object>> fallbackSelectList(PolicyFundApplyDto searchDto, Throwable t) {
        LOGGER.error("[CircuitBreaker Fallback] policyfundapply-service 장애 감지: {}", t.getMessage());
        Map<String, Object> fallback = new HashMap<>();
        fallback.put("status", "DEGRADED_FALLBACK");
        fallback.put("serviceId", "policyfundapply-service");
        fallback.put("data", List.of());
        fallback.put("message", "일시적인 서비스 지연으로 서킷브레이커 보호 모드가 작동 중입니다.");
        return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).body(fallback);
    }
}
