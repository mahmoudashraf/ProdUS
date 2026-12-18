package com.produs.scanner;

import com.produs.review.ReviewEvents;
import lombok.RequiredArgsConstructor;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

@Component
@RequiredArgsConstructor
public class ScannerJobScheduler {

    private final ScannerProperties properties;
    private final ScannerService scannerService;
    private final ScannerWorker worker;
    private final ReviewEvents reviews;

    @Scheduled(fixedDelayString = "${produs.review.poll-ms:2000}")
    public void runDueReviews() {
        if (properties.isSchedulerEnabled() && properties.isWorkerEnabled()) {
            reviews.executeNext();
        }
    }

    @Scheduled(fixedDelayString = "${app.scanner.poll-fixed-delay-ms:10000}")
    public void runDueScannerJobs() {
        if (!properties.isSchedulerEnabled() || !properties.isWorkerEnabled()) {
            return;
        }
        scannerService.enqueueDueSchedules();
        worker.executeNextQueuedJob();
    }
}
