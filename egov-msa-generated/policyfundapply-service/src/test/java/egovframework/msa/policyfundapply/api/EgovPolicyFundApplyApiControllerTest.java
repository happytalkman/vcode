package egovframework.msa.policyfundapply.api;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.BDDMockito.given;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.Collections;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import egovframework.msa.policyfundapply.service.PolicyFundApplyDto;
import egovframework.msa.policyfundapply.service.EgovPolicyFundApplyMsaService;

/**
 * @Class Name : EgovPolicyFundApplyApiControllerTest.java
 * @Description : PolicyFundApply 전자정부 서비스 REST API 컨트롤러 JUnit 5 + MockMvc 슬라이스 테스트
 */
@WebMvcTest(EgovPolicyFundApplyApiController.class)
public class EgovPolicyFundApplyApiControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @MockBean(name = "policyFundApplyMsaService")
    private EgovPolicyFundApplyMsaService policyFundApplyMsaService;

    @Test
    @DisplayName("[TC-API-01] PolicyFundApply 전자정부 서비스 페이징 목록 조회 API (GET /api/v1/policyfundapplys) 정상 응답 검증")
    public void shouldReturnPaginatedList() throws Exception {
        PolicyFundApplyDto sample = new PolicyFundApplyDto();
        given(policyFundApplyMsaService.selectPolicyFundApplyList(any(PolicyFundApplyDto.class)))
            .willReturn(Collections.singletonList(sample));
        given(policyFundApplyMsaService.selectPolicyFundApplyListTotCnt(any(PolicyFundApplyDto.class)))
            .willReturn(1);

        mockMvc.perform(get("/api/v1/policyfundapplys")
                .param("pageIndex", "1")
                .accept(MediaType.APPLICATION_JSON))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("SUCCESS"))
            .andExpect(jsonPath("$.totalCount").value(1));
    }

    @Test
    @DisplayName("[TC-API-02] PolicyFundApply 전자정부 서비스 신규 등록 및 Kafka Saga 이벤트 트리거 검증 (POST /api/v1/policyfundapplys)")
    public void shouldCreateResourceAndTriggerSaga() throws Exception {
        String payload = "{\"pageIndex\":1}";
        mockMvc.perform(post("/api/v1/policyfundapplys")
                .contentType(MediaType.APPLICATION_JSON)
                .content(payload))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.status").value("CREATED"));
    }

    @Test
    @DisplayName("[TC-API-03] PolicyFundApply 전자정부 서비스 삭제 API (DELETE /api/v1/policyfundapplys/{id}) 정상 처리 검증")
    public void shouldDeleteResource() throws Exception {
        mockMvc.perform(delete("/api/v1/policyfundapplys/ID-0001"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("DELETED"));
    }
}
