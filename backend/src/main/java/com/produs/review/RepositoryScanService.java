package com.produs.review;

import com.produs.entity.User;
import com.produs.product.ProductProfile;
import com.produs.scanner.NormalizedFinding;
import com.produs.scanner.ScanRun;
import com.produs.scanner.ScanSource;
import com.produs.scanner.ScannerEvidenceItem;
import com.produs.scanner.ToolRun;
import jakarta.persistence.EntityManager;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Duration;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;

import static com.produs.review.ReviewJson.*;

@Service
@RequiredArgsConstructor
class RepositoryScanService {
    private static final String TOOL = "ProdUS source file sizes";
    private static final String RULE = "large-source-file-v1";
    private final ReviewProperties config;
    private final JdbcTemplate db;
    private final RepositoryScanGitHub github;
    private final TransactionTemplate tx;
    private final EntityManager entities;

    record Result(UUID scanId, int findings, int files) {}

    Result scan(User user, UUID product, UUID source) {
        if (user == null || user.getId() == null || user.getRole() != User.UserRole.PRODUCT_OWNER) throw denied();
        UUID owner = user.getId();
        ReviewRepository pin = require(owner, product, source);
        LocalDateTime started = LocalDateTime.now();
        var metrics = pin.privateRepositoryId() == null ? github.scan(pin) :
                github.scan(pin, config.githubAccess(owner, product).require(pin.name(), pin.privateRepositoryId()));

        // No locks or database transaction during GitHub I/O. Keep ownership and the pin stable through commit.
        return tx.execute(status -> {
            if (db.queryForList("select id from product_profiles where id=? and owner_id=? for update",
                    UUID.class, product, owner).isEmpty()) throw denied();
            if (db.queryForList("""
                    select s.id from scan_sources s join connected_review_repositories c on c.source_id=s.id
                    where s.id=? and s.product_profile_id=? and s.owner_id=? for update
                    """, UUID.class, source, product, owner).isEmpty()) throw denied();
            if (!pin.equals(require(owner, product, source))) throw conflict();
            return save(owner, product, pin, started, metrics);
        });
    }

    private ReviewRepository require(UUID owner, UUID product, UUID source) {
        if (!config.ownerReady() || !config.isConnectedRepositories()) throw denied();
        var pin = ConnectedRepositories.require(db, owner, product, source);
        if (!"GITHUB".equals(pin.provider()) || !source.equals(pin.sourceId())) throw denied();
        return pin;
    }

    private Result save(UUID owner, UUID product, ReviewRepository pin, LocalDateTime started,
                        RepositoryScanMetrics metrics) {
        LocalDateTime completed = LocalDateTime.now();
        var run = new ScanRun();
        run.setScanSource(entities.getReference(ScanSource.class, pin.sourceId()));
        run.setProductProfile(entities.getReference(ProductProfile.class, product));
        run.setRequestedBy(entities.getReference(User.class, owner));
        run.setTriggerType(ScanRun.TriggerType.HOSTED_SCAN);
        run.setDepth(ScanRun.ScanDepth.SAFE_STATIC);
        run.setStatus(ScanRun.RunStatus.COMPLETED);
        run.setStartedAt(started);
        run.setCompletedAt(completed);
        run.setBranchRef(pin.branch());
        run.setScanPlan(json(Map.of("rule", RULE, "commit", pin.revision(), "files", metrics.files(),
                "thresholdBytes", RepositoryScanMetrics.THRESHOLD, "maxFindings", RepositoryScanMetrics.MAX_FINDINGS)));
        entities.persist(run);

        var tool = new ToolRun();
        tool.setScanRun(run);
        tool.setToolKey("repository-file-sizes");
        tool.setToolName(TOOL);
        tool.setToolVersion("1");
        tool.setStatus(ToolRun.ToolStatus.COMPLETED);
        tool.setStartedAt(started);
        tool.setCompletedAt(completed);
        tool.setDurationMs(Duration.between(started, completed).toMillis());
        tool.setNormalizedCount(metrics.hotspots().size());
        entities.persist(tool);

        for (var hotspot : metrics.hotspots()) saveHotspot(run, tool, pin, hotspot);
        return new Result(run.getId(), tool.getNormalizedCount(), metrics.files());
    }

    private void saveHotspot(ScanRun run, ToolRun tool, ReviewRepository pin, RepositoryScanMetrics.Hotspot hotspot) {
        String measurement = "Source file size: %d bytes (over %d bytes).".formatted(
                hotspot.bytes(), RepositoryScanMetrics.THRESHOLD);
        var finding = new NormalizedFinding();
        finding.setProductProfile(run.getProductProfile());
        finding.setScanRun(run);
        finding.setToolRun(tool);
        // A refresh can replace the source ID without changing the file or rule.
        finding.setFingerprint(hash(json(List.of(run.getProductProfile().getId(), pin.provider(),
                pin.name().toLowerCase(Locale.ROOT), RULE, hotspot.path()))));
        finding.setSourceTool(TOOL);
        finding.setSourceRuleId(RULE);
        finding.setFindingCategory("MAINTAINABILITY");
        finding.setTitle("Large source file: " + hotspot.path());
        finding.setAffectedComponent(hotspot.path());
        finding.setDescription(measurement + " Review whether this file groups unrelated responsibilities.");
        finding.setConfidenceBasis("Committed GitHub tree metadata at " + pin.revision() + "; file contents not read.");
        finding.setSeverity(NormalizedFinding.FindingSeverity.INFO);
        finding.setStatus(NormalizedFinding.FindingStatus.OPEN);
        entities.persist(finding);

        var evidence = new ScannerEvidenceItem();
        evidence.setProductProfile(run.getProductProfile());
        evidence.setScanRun(run);
        evidence.setToolRun(tool);
        evidence.setFinding(finding);
        evidence.setCreatedBy(run.getRequestedBy());
        evidence.setEvidenceType(ScannerEvidenceItem.EvidenceType.SCAN_RESULT);
        evidence.setSource(TOOL);
        evidence.setTitle("Committed source file size");
        evidence.setSummary(measurement);
        evidence.setReviewedFileBytes(hotspot.bytes());
        evidence.setConfidenceLevel(ScannerEvidenceItem.ConfidenceLevel.HIGH);
        evidence.setRedactionStatus(ScannerEvidenceItem.RedactionStatus.REDACTED);
        entities.persist(evidence);
        finding.setEvidenceItem(evidence);
    }
}
