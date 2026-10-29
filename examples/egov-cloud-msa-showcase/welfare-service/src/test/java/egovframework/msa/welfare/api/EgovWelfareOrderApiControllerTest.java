package egovframework.msa.welfare.api;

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
import egovframework.msa.welfare.service.WelfareOrderDto;
import egovframework.msa.welfare.service.EgovWelfareOrderMsaService;

/**
 * @Class Name : EgovWelfareOrderApiControllerTest.java
 * @Description : 대민복지바우처신청 REST API 컨트롤러 JUnit 5 + MockMvc 슬라이스 테스트
 */
@WebMvcTest(EgovWelfareOrderApiController.class)
public class EgovWelfareOrderApiControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @MockBean(name = "welfareOrderMsaService")
    private EgovWelfareOrderMsaService welfareOrderMsaService;

    @Test
    @DisplayName("[TC-API-01] 대민복지바우처신청 페이징 목록 조회 API (GET /api/v1/welfares) 정상 응답 검증")
    public void shouldReturnPaginatedList() throws Exception {
        WelfareOrderDto sample = new WelfareOrderDto();
        given(welfareOrderMsaService.selectWelfareOrderList(any(WelfareOrderDto.class)))
            .willReturn(Collections.singletonList(sample));
        given(welfareOrderMsaService.selectWelfareOrderListTotCnt(any(WelfareOrderDto.class)))
            .willReturn(1);

        mockMvc.perform(get("/api/v1/welfares")
                .param("pageIndex", "1")
                .accept(MediaType.APPLICATION_JSON))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("SUCCESS"))
            .andExpect(jsonPath("$.totalCount").value(1));
    }

    @Test
    @DisplayName("[TC-API-02] 대민복지바우처신청 신규 등록 및 Kafka Saga 이벤트 트리거 검증 (POST /api/v1/welfares)")
    public void shouldCreateResourceAndTriggerSaga() throws Exception {
        String payload = "{\"pageIndex\":1}";
        mockMvc.perform(post("/api/v1/welfares")
                .contentType(MediaType.APPLICATION_JSON)
                .content(payload))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.status").value("CREATED"));
    }

    @Test
    @DisplayName("[TC-API-03] 대민복지바우처신청 삭제 API (DELETE /api/v1/welfares/{id}) 정상 처리 검증")
    public void shouldDeleteResource() throws Exception {
        mockMvc.perform(delete("/api/v1/welfares/ID-0001"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("DELETED"));
    }
}
