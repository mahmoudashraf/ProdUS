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

    public static int score(ScannerSummaryCounts counts) {
        long penalty = counts.critical() * 18 + counts.high() * 10 + counts.medium() * 5 + counts.low() * 2;
        long resolvedCredit = Math.min(12, counts.resolved() * 2);
        return (int) Math.max(0, Math.min(100, 100 - penalty + resolvedCredit));
    }
}
