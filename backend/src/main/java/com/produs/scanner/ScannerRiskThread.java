package com.produs.scanner;

import com.produs.catalog.ServiceModule;
import com.produs.entity.User;
import com.produs.product.ProductProfile;
import com.produs.shared.BaseEntity;
import com.produs.workspace.ProjectWorkspace;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Embeddable;
import jakarta.persistence.Embedded;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.UUID;

@Getter
@Setter
@NoArgsConstructor
@Entity
@org.hibernate.annotations.DynamicUpdate
@Table(name = "scanner_risk_threads")
public class ScannerRiskThread extends BaseEntity {

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "product_profile_id", nullable = false)
    private ProductProfile productProfile;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "workspace_id")
    private ProjectWorkspace workspace;

    @Column(nullable = false)
    private String fingerprint;

    @Column(nullable = false)
    private String title;

    @Column(nullable = false, columnDefinition = "TEXT")
    private String description;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private NormalizedFinding.FindingSeverity severity = NormalizedFinding.FindingSeverity.MEDIUM;

    @Enumerated(EnumType.STRING)
    @Column(name = "current_state", nullable = false)
    private RiskState currentState = RiskState.NEW;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "first_seen_scan_run_id")
    private ScanRun firstSeenScanRun;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "last_seen_scan_run_id")
    private ScanRun lastSeenScanRun;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "last_fixed_scan_run_id")
    private ScanRun lastFixedScanRun;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "current_finding_id")
    private NormalizedFinding currentFinding;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "recommended_module_id")
    private ServiceModule recommendedModule;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "scanner_suggested_module_id")
    private ServiceModule scannerSuggestedModule;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "service_mapping_changed_by_id")
    private User serviceMappingChangedBy;

    @Column(name = "service_mapping_changed_at")
    private LocalDateTime serviceMappingChangedAt;

    @Column(name = "service_mapping_note", columnDefinition = "TEXT")
    private String serviceMappingNote;

    @Column(name = "source_tool")
    private String sourceTool;

    @Column(name = "source_rule_id")
    private String sourceRuleId;

    @Column(name = "affected_component", length = 1000)
    private String affectedComponent;

    @Column(name = "readiness_area")
    private String readinessArea;

    @Column(name = "business_risk", columnDefinition = "TEXT")
    private String businessRisk;

    @Column(name = "evidence_required", columnDefinition = "TEXT")
    private String evidenceRequired;

    @Column(name = "accepted_reason", columnDefinition = "TEXT")
    private String acceptedReason;

    @Column(name = "review_due_on")
    private LocalDate reviewDueOn;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "owner_id")
    private User owner;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "owner_assigned_by_id")
    private User ownerAssignedBy;

    @Column(name = "owner_assigned_at")
    private LocalDateTime ownerAssignedAt;

    @Column(name = "owner_note", columnDefinition = "TEXT")
    private String ownerNote;

    @Embedded
    @com.fasterxml.jackson.annotation.JsonIgnore
    private SavedFix savedFix;

    @Embeddable
    public record SavedFix(
            @Column(name = "fix_id") UUID id,
            @Column(name = "fix_finding_id") UUID findingId,
            @com.fasterxml.jackson.annotation.JsonIgnore @Column(name = "fix_review_ref", length = 128) String reviewRef,
            @Column(name = "fix_category", length = 64) String category,
            @Column(name = "fix_saved_at") LocalDateTime savedAt,
            @Column(name = "fix_suggestion", length = 360) String fix,
            @Column(name = "fix_verification", length = 240) String verification,
            @Column(name = "fix_limitation", length = 240) String limitation
    ) {}

    // A recurring risk keeps its thread, but a new observation needs its own review.
    public SavedFix currentFix() {
        return savedFix != null && currentFinding != null
                && currentFinding.getId().equals(savedFix.findingId())
                && savedFix.category().equals(currentFinding.getFindingCategory()) ? savedFix : null;
    }

    public enum RiskState {
        NEW,
        STILL_OPEN,
        READY_TO_CHECK,
        FIXED_BY_LATEST_SCAN,
        RETURNED,
        ACCEPTED_RISK,
        FALSE_POSITIVE,
        NEEDS_PROOF,
        INCOMPLETE_CHECK
    }
}
