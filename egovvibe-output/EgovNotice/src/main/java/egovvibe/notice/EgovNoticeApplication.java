package egovvibe.notice;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.mybatis.spring.annotation.MapperScan;
import org.springframework.cloud.client.discovery.EnableDiscoveryClient;

@SpringBootApplication
@MapperScan("egovvibe.notice.mapper")
@EnableDiscoveryClient
public class EgovNoticeApplication {
    public static void main(String[] args) {
        SpringApplication.run(EgovNoticeApplication.class, args);
    }
}
