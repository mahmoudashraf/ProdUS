package com.produs.scanner;

import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class LaunchCoverageTest {
    private ToolRun run(String key, ToolRun.ToolStatus status) {
        var run = new ToolRun();
        run.setToolKey(key);
        run.setStatus(status);
        return run;
    }

    @Test
    void onlyTheLatestSuccessfulResultForEveryRequiredCheckCounts() {
        var runs = new ArrayList<ToolRun>();
        assertThat(LaunchCoverage.complete(runs)).isFalse();
        for (var key : LaunchCoverage.REQUIRED) {
            if (!key.equals("syft")) runs.add(run(key, ToolRun.ToolStatus.COMPLETED));
        }
        runs.add(run("checkov", ToolRun.ToolStatus.COMPLETED));
        runs.add(run("extra", ToolRun.ToolStatus.COMPLETED));
        assertThat(LaunchCoverage.complete(runs)).isFalse();
        runs.add(run("syft", ToolRun.ToolStatus.COMPLETED));
        assertThat(LaunchCoverage.complete(runs)).isTrue();
        for (var status : ToolRun.ToolStatus.values()) {
            runs.add(run("syft", status));
            assertThat(LaunchCoverage.complete(runs)).isEqualTo(status == ToolRun.ToolStatus.COMPLETED);
        }
    }

    @Test
    void resolvedFindingsAreNotOpenBlockers() {
        var resolved = new NormalizedFinding();
        resolved.setStatus(NormalizedFinding.FindingStatus.RESOLVED);
        resolved.setSeverity(NormalizedFinding.FindingSeverity.CRITICAL);
        var reopened = new NormalizedFinding();
        reopened.setStatus(NormalizedFinding.FindingStatus.REGRESSED);
        reopened.setSeverity(NormalizedFinding.FindingSeverity.HIGH);
        var result = LaunchCoverage.counts(List.of(resolved, reopened));
        assertThat(result.resolved()).isOne();
        assertThat(result.open()).isOne();
        assertThat(result.critical()).isZero();
        assertThat(result.high()).isOne();
    }
}
