package egovvibe.complaint;

import static org.junit.jupiter.api.Assertions.assertNotNull;

import jakarta.annotation.Resource;

import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;

import egovvibe.complaint.service.EgovComplaintService;

@SpringBootTest
class EgovComplaintServiceTest {

    @Resource(name = "egovComplaintService")
    private EgovComplaintService service;

    @Test
    void serviceBeanIsLoaded() {
        assertNotNull(service, "EgovComplaintService 빈이 로드되어야 한다");
    }
}
