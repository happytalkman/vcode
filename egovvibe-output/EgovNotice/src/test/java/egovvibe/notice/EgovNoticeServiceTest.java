package egovvibe.notice;

import static org.junit.jupiter.api.Assertions.assertNotNull;

import jakarta.annotation.Resource;

import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;

import egovvibe.notice.service.EgovNoticeService;

@SpringBootTest
class EgovNoticeServiceTest {

    @Resource(name = "egovNoticeService")
    private EgovNoticeService service;

    @Test
    void serviceBeanIsLoaded() {
        assertNotNull(service, "EgovNoticeService 빈이 로드되어야 한다");
    }
}
