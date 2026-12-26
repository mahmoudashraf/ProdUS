package com.produs;

import com.produs.review.ReviewWorkerBootstrap;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.autoconfigure.domain.EntityScan;
import org.springframework.data.jpa.repository.config.EnableJpaAuditing;
import org.springframework.data.jpa.repository.config.EnableJpaRepositories;
import org.springframework.scheduling.annotation.EnableScheduling;

@SpringBootApplication(scanBasePackages = "com.produs")
@EntityScan(basePackages = "com.produs")
@EnableJpaRepositories(basePackages = "com.produs")
@EnableJpaAuditing
@EnableScheduling
public class ProdusApplication {

    public static void main(String[] args) {
        if ("true".equalsIgnoreCase(System.getenv("PRODUS_MINIMAL_REVIEW_WORKER"))) {
            ReviewWorkerBootstrap.application().run(args);
            return;
        }
        SpringApplication.run(ProdusApplication.class, args);
    }
}
