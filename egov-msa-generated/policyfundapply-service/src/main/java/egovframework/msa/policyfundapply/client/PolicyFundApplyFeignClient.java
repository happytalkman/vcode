package egovframework.msa.policyfundapply.client;

import java.util.Map;
import org.springframework.cloud.openfeign.FeignClient;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;

/**
 * @Class Name : PolicyFundApplyFeignClient.java
 * @Description : 전자정부 공통코드/통합인증 마이크로서비스 연동 OpenFeign 클라이언트
 */
@FeignClient(name = "egov-cmmn-service", path = "/api/v1/cmmn")
public interface PolicyFundApplyFeignClient {

    @GetMapping("/codes/{codeId}")
    Map<String, Object> getCommonCodeDetail(@PathVariable("codeId") String codeId);
}
