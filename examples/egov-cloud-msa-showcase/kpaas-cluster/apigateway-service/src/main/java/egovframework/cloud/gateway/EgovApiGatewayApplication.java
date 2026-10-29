package egovframework.cloud.gateway;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.cloud.client.discovery.EnableDiscoveryClient;

/**
 * 전자정부 클라우드 네이티브 MSA API Gateway 서버 (Spring Cloud Gateway + Eureka)
 */
@SpringBootApplication
@EnableDiscoveryClient
public class EgovApiGatewayApplication {
    public static void main(String[] args) {
        SpringApplication.run(EgovApiGatewayApplication.class, args);
    }
}
