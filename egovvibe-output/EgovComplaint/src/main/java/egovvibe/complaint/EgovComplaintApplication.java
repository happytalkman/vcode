package egovvibe.complaint;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.mybatis.spring.annotation.MapperScan;
import org.springframework.cloud.client.discovery.EnableDiscoveryClient;

@SpringBootApplication
@MapperScan("egovvibe.complaint.mapper")
@EnableDiscoveryClient
public class EgovComplaintApplication {
    public static void main(String[] args) {
        SpringApplication.run(EgovComplaintApplication.class, args);
    }
}
