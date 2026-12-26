package com.produs.review;

import com.produs.scanner.ScannerProperties;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.WebApplicationType;
import org.springframework.boot.autoconfigure.ImportAutoConfiguration;
import org.springframework.boot.autoconfigure.jdbc.DataSourceAutoConfiguration;
import org.springframework.boot.autoconfigure.jdbc.DataSourceTransactionManagerAutoConfiguration;
import org.springframework.boot.autoconfigure.jdbc.JdbcTemplateAutoConfiguration;
import org.springframework.boot.autoconfigure.transaction.TransactionAutoConfiguration;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Import;
import org.springframework.scheduling.annotation.EnableScheduling;

// A standalone primary source, deliberately not a component of the regular API.
@EnableScheduling
@EnableConfigurationProperties({ReviewProperties.class, ScannerProperties.class})
@ImportAutoConfiguration({DataSourceAutoConfiguration.class, JdbcTemplateAutoConfiguration.class,
        DataSourceTransactionManagerAutoConfiguration.class, TransactionAutoConfiguration.class})
@Import({ReviewGrants.class, ReviewEvents.class, OpenAiEvidenceClient.class, PilotReviewWorker.class})
public class ReviewWorkerBootstrap {
    // Require an actual worker, including its normal role and repository isolation checks.
    ReviewWorkerBootstrap(PilotReviewWorker worker) {}

    public static SpringApplication application() {
        var application = new SpringApplication(ReviewWorkerBootstrap.class);
        application.setWebApplicationType(WebApplicationType.NONE);
        return application;
    }
}
