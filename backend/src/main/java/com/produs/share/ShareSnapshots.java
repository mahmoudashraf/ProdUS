package com.produs.share;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.produs.engine.LaunchReadinessReport;
import com.produs.engine.LaunchReadinessReportRepository;
import com.produs.entity.User;
import com.produs.share.ProductShareDtos.*;
import com.produs.workspace.WorkspaceParticipantRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import org.springframework.web.server.ResponseStatusException;

import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.UUID;

@Component
@RequiredArgsConstructor
class ShareSnapshots {
    private final LaunchReadinessReportRepository reports;
    private final WorkspaceParticipantRepository participants;
    private final ObjectMapper mapper;

    Preview preview(ProductShareLink link, List<String> sections, UUID reportId) {
        var product = link.getProductProfile();
        var report = reportId == null ? null : reports.findById(reportId)
                .filter(r -> product.getId().equals(r.getProductProfile().getId()))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
        if (report == null && sections.size() > 1) {
            throw new IllegalArgumentException("Choose a report for extra sections.");
        }
        var workspace = report == null ? null : report.getWorkspace();
        var owner = link.getOwner();
        if (workspace != null && (workspace.getPackageInstance() == null
                || workspace.getPackageInstance().getProductProfile() == null
                || !product.getId().equals(workspace.getPackageInstance().getProductProfile().getId())
                || owner.getRole() != User.UserRole.ADMIN && !workspace.getOwner().getId().equals(owner.getId())
                && !participants.existsByWorkspaceIdAndUserIdAndActiveTrue(workspace.getId(), owner.getId()))) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        }
        var source = report == null ? null : new ReportSource(reportId, report.getCreatedAt(),
                workspace == null ? null : workspace.getName(), report.getReportVersion(),
                (workspace == null
                        ? reports.findFirstByProductProfileIdAndWorkspaceIsNullOrderByCreatedAtDesc(product.getId())
                        : reports.findFirstByWorkspaceIdOrderByCreatedAtDesc(workspace.getId()))
                        .map(latest -> !latest.getId().equals(reportId)).orElse(false));
        var action = link.getAudience() == ProductShareLink.ShareAudience.INTERNAL_ONLY || link.getViewerActionUrl() == null ? null
                : new PublicViewerAction(link.getViewerActionLabel(), link.getViewerActionUrl());

        // Build a public projection, never serialize the underlying report, proof, or participants.
        var page = new PublicProductShareResponse(product.getId(), product.getName(), product.getSummary(),
                product.getBusinessStage().name(), link.getOwnerNote(), link.getAudience(), sections,
                sections.contains("LAUNCH_STATUS") ? launch(report) : null,
                sections.contains("SELECTED_SERVICES") ? items(report.getSelectedServicesJson()).stream()
                        .map(name -> new PublicSelectedService(name, null, null)).toList() : List.of(),
                sections.contains("FINDINGS_SUMMARY") ? findings(report) : null,
                sections.contains("EVIDENCE_SUMMARY") ? evidence(report) : null,
                sections.contains("TEAM_STATUS") ? team(report) : null,
                List.of(), action, true, source, link.getExpiresAt());
        // Optimistic concurrency only. No client-supplied page content is ever persisted.
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(encode(page).getBytes(StandardCharsets.UTF_8));
            return new Preview(page, HexFormat.of().formatHex(digest));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    private PublicLaunchStatus launch(LaunchReadinessReport report) {
        var coverage = tree(report.getSourceSnapshotJson()).path("checksCompleted");
        if (!coverage.isBoolean()) {
            return new PublicLaunchStatus("Not assessed", null, "This report did not record which checks ran.", false);
        }
        if (!coverage.asBoolean()) {
            return new PublicLaunchStatus("Not assessed", null, report.getSummary(), false);
        }
        return new PublicLaunchStatus(report.getStatusLabel(), report.getShipConfidenceScore(),
                report.getSummary(), true);
    }

    private PublicShareSummary team(LaunchReadinessReport report) {
        var count = tree(report.getSourceSnapshotJson()).path("teamCount");
        return new PublicShareSummary("Team status", count.isIntegralNumber()
                ? count.asInt() + " people assigned when the report was saved."
                : "Team information wasn’t recorded in this report.", List.of(), count.asInt());
    }

    private PublicShareSummary evidence(LaunchReadinessReport report) {
        int collected = items(report.getProofCollectedJson()).size();
        int missing = items(report.getProofMissingJson()).size();
        return new PublicShareSummary("Evidence summary",
                "Evidence recorded: " + collected + ". Missing items: " + missing + ".", List.of(), collected);
    }

    private PublicShareSummary findings(LaunchReadinessReport report) {
        int count = items(report.getRiskItemsJson()).size();
        return new PublicShareSummary("Findings summary",
                count == 0 ? "No individual risks listed. This does not confirm a clean review."
                        : "Risks listed in this report: " + count + ".", List.of(), count);
    }

    private com.fasterxml.jackson.databind.JsonNode tree(String json) {
        try {
            return mapper.readTree(json == null || json.isBlank() ? "{}" : json);
        } catch (JsonProcessingException ex) {
            throw new IllegalArgumentException("This report could not be read.", ex);
        }
    }

    private List<String> items(String json) {
        try {
            return mapper.readValue(json, new com.fasterxml.jackson.core.type.TypeReference<List<String>>() {});
        } catch (JsonProcessingException ex) {
            throw new IllegalArgumentException("This section could not be read.", ex);
        }
    }

    String encode(PublicProductShareResponse page) {
        try {
            return mapper.writeValueAsString(page);
        } catch (JsonProcessingException ex) {
            throw new IllegalStateException("Cannot save this report", ex);
        }
    }

    PublicProductShareResponse decode(String json) {
        try {
            var page = mapper.readValue(json, PublicProductShareResponse.class);
            if (page == null || !page.frozen()) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
            return page;
        } catch (JsonProcessingException ex) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        }
    }
}
