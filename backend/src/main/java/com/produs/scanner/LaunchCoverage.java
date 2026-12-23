package com.produs.scanner;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

import static com.produs.scanner.ScannerService.ScannerSummaryCounts;

public final class LaunchCoverage {
    private LaunchCoverage() {}

    // The owner launch suite excludes optional imports and add-on checks.
    public static final Set<String> REQUIRED = Set.of("gitleaks", "osv-scanner", "semgrep", "trivy-fs",
            "checkov", "syft", "grype", "trivy-image", "lighthouse", "zap-baseline");

    public static Map<String, ToolRun> latest(List<ToolRun> oldestFirst) {
        Map<String, ToolRun> byKey = new LinkedHashMap<>();
        // A late completion must not overwrite a more recently requested check.
        for (ToolRun run : oldestFirst) {
            if (run.getToolKey() != null && !run.getToolKey().isBlank()) byKey.put(run.getToolKey(), run);
        }
        return byKey;
    }

    public static boolean complete(List<ToolRun> runs) {
        var latest = latest(runs);
        return REQUIRED.stream().allMatch(key -> latest.containsKey(key)
                && latest.get(key).getStatus() == ToolRun.ToolStatus.COMPLETED);
    }

    public static ScannerSummaryCounts counts(List<NormalizedFinding> findings) {
        var open = findings.stream().filter(f -> f.getStatus() == NormalizedFinding.FindingStatus.OPEN
                || f.getStatus() == NormalizedFinding.FindingStatus.NEW
                || f.getStatus() == NormalizedFinding.FindingStatus.REGRESSED).toList();
        return new ScannerSummaryCounts(
                findings.size(), open.size(),
                findings.stream().filter(f -> f.getStatus() == NormalizedFinding.FindingStatus.RESOLVED).count(),
                findings.stream().filter(f -> f.getStatus() == NormalizedFinding.FindingStatus.ACCEPTED_RISK).count(),
                open.stream().filter(f -> f.getSeverity() == NormalizedFinding.FindingSeverity.CRITICAL).count(),
                open.stream().filter(f -> f.getSeverity() == NormalizedFinding.FindingSeverity.HIGH).count(),
                open.stream().filter(f -> f.getSeverity() == NormalizedFinding.FindingSeverity.MEDIUM).count(),
                open.stream().filter(f -> f.getSeverity() == NormalizedFinding.FindingSeverity.LOW).count(),
                open.stream().filter(f -> f.getSeverity() == NormalizedFinding.FindingSeverity.INFO).count());
    }

    // The current assignment is on the risk thread, not the scan that first saw it.
    // Older scans may predate threads. Only count their latest row per fingerprint.
    public static ScannerSummaryCounts reportCounts(List<ScannerRiskThread> threads,
            List<NormalizedFinding> newestFirst, java.util.UUID workspaceId) {
        var seen = new java.util.HashSet<String>();
        var severity = new java.util.EnumMap<NormalizedFinding.FindingSeverity, Long>(NormalizedFinding.FindingSeverity.class);
        long total = 0, resolved = 0, accepted = 0;
        for (var thread : threads) {
            seen.add(thread.getFingerprint());
            if (workspaceId != null && (thread.getWorkspace() == null || !workspaceId.equals(thread.getWorkspace().getId()))) continue;
            total++;
            switch (thread.getCurrentState()) {
                case FIXED_BY_LATEST_SCAN -> resolved++;
                case ACCEPTED_RISK -> accepted++;
                case FALSE_POSITIVE -> { }
                default -> severity.merge(thread.getSeverity(), 1L, Long::sum);
            }
        }
        var legacy = counts(newestFirst.stream().filter(f -> seen.add(f.getFingerprint())).toList());
        return new ScannerSummaryCounts(total + legacy.total(),
                severity.values().stream().mapToLong(Long::longValue).sum() + legacy.open(),
                resolved + legacy.resolved(), accepted + legacy.acceptedRisk(),
                severity.getOrDefault(NormalizedFinding.FindingSeverity.CRITICAL, 0L) + legacy.critical(),
                severity.getOrDefault(NormalizedFinding.FindingSeverity.HIGH, 0L) + legacy.high(),
                severity.getOrDefault(NormalizedFinding.FindingSeverity.MEDIUM, 0L) + legacy.medium(),
                severity.getOrDefault(NormalizedFinding.FindingSeverity.LOW, 0L) + legacy.low(),
                severity.getOrDefault(NormalizedFinding.FindingSeverity.INFO, 0L) + legacy.info());
    }

    public static String findingSummary(ScannerSummaryCounts counts) {
        long blockers = counts.critical() + counts.high();
        long improvements = counts.open() - blockers;
        return counts.open() + (counts.open() == 1 ? " open finding: " : " open findings: ")
                + blockers + (blockers == 1 ? " blocker, " : " blockers, ")
                + improvements + (improvements == 1 ? " improvement." : " improvements.");
    }

    public static int score(ScannerSummaryCounts counts) {
        long penalty = counts.critical() * 18 + counts.high() * 10 + counts.medium() * 5 + counts.low() * 2;
        long resolvedCredit = Math.min(12, counts.resolved() * 2);
        return (int) Math.max(0, Math.min(100, 100 - penalty + resolvedCredit));
    }
}
