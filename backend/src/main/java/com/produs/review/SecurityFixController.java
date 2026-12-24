package com.produs.review;

import com.produs.entity.User;
import com.produs.scanner.ScannerRiskThread;
import com.produs.scanner.ScannerRiskThreadRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.time.LocalDateTime;
import java.util.Objects;
import java.util.UUID;

import static com.produs.review.ReviewJson.*;

@RestController
@RequiredArgsConstructor
@ConditionalOnProperty(name = {"produs.review.enabled", "produs.review.owner-enabled"}, havingValue = "true")
class SecurityFixController {
    private final OwnerReviewStore store;
    private final ReviewGrants grants;
    private final ScannerRiskThreadRepository risks;
    private final JdbcTemplate db;

    record Selection(UUID productId, UUID riskId, UUID evidenceId, UUID previousFixId) {}
    record Receipt(UUID riskId, UUID fixId) {}

    @PostMapping("/api/scanner/reviews/{ref}/security-fix")
    @Transactional
    public Receipt save(@AuthenticationPrincipal User owner, @PathVariable String ref,
                        @RequestBody Selection selection) {
        if (selection.riskId() == null || selection.evidenceId() == null || selection.productId() == null)
            throw invalid();
        var grant = store.owned(owner, ref);
        if (!grant.securityGuidance() || !grant.productId().equals(selection.productId())) throw denied();
        if (!"completed".equals(grant.outcome()) || !"completed".equals(grant.jobState())
                || !grants.evidenceComplete(grant)) throw conflict();

        // Only the worker's detailed choice is eligible, never a proposal or a browser-supplied fix.
        var rows = db.queryForList("""
                select finding from review_pilot_calls where job_id=? and step=2
                and state='received' and finding is not null
                """, String.class, grant.jobId());
        if (rows.size() != 1) throw conflict();
        var detail = object(rows.getFirst());
        var risk = risks.lockForAssignment(selection.riskId()).orElseThrow(ReviewJson::denied);
        if (!risk.getProductProfile().getId().equals(grant.productId())) throw denied();
        var fact = grants.verify(grant).facts().get(id(detail, "focus"));
        if (fact == null || fact.securityCategory() == null || !selection.evidenceId().equals(fact.id())
                || detail.get("advice") == null) throw denied();
        if (risk.getCurrentFinding() == null || !risk.getCurrentFinding().getId().equals(fact.finding())
                || risk.getLastSeenScanRun() == null || !grant.scanId().equals(risk.getLastSeenScanRun().getId()))
            throw conflict();
        switch (risk.getCurrentState()) {
            case FIXED_BY_LATEST_SCAN, ACCEPTED_RISK, FALSE_POSITIVE -> throw conflict();
            default -> { }
        }
        var previous = risk.currentFix();
        if (previous != null && ref.equals(previous.reviewRef())) return new Receipt(risk.getId(), previous.id());
        if (!Objects.equals(previous == null ? null : previous.id(), selection.previousFixId())) throw conflict();
        var advice = SecurityDetail.advice(object(json(detail.get("advice"))));
        var saved = new ScannerRiskThread.SavedFix(UUID.randomUUID(), fact.finding(), ref,
                fact.securityCategory().name(), LocalDateTime.now(), advice.fix(), advice.verification(), advice.limitation());
        risk.setSavedFix(saved);
        return new Receipt(risk.getId(), saved.id());
    }
}
