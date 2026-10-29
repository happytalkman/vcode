package egovframework.cloud.discovery;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.cloud.netflix.eureka.server.EnableEurekaServer;

/**
 * 전자정부 클라우드 네이티브 MSA 서비스 디스커버리 서버 (Netflix Eureka)
 */
@SpringBootApplication
@EnableEurekaServer
public class EgovEurekaServerApplication {
    public static void main(String[] args) {
        SpringApplication.run(EgovEurekaServerApplication.class, args);
    }
}
