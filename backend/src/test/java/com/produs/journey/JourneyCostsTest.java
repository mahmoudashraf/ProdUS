package com.produs.journey;

import com.fasterxml.jackson.databind.node.ObjectNode;
import org.junit.jupiter.api.Test;
import org.springframework.web.server.ResponseStatusException;

import static com.produs.journey.JourneyCosts.costs;
import static com.produs.journey.JourneyData.obj;
import static org.assertj.core.api.Assertions.*;

class JourneyCostsTest {
    private static ObjectNode relaybox(int customers) {
        return obj("currency", "USD", "basis", "forecast", "period", "December", "sources", "Estimate",
                "exclusions", "Tax", "customers", customers, "price", 4900, "fixed", 10000,
                "variable", 800, "shared", 240, "minutes", 45, "capacity", 720, "hourly", 3000,
                "stressMinutes", 90, "stressVariable", 1400);
    }

    @Test void relayboxPilotTargetAndScale() {
        var pilot = costs(relaybox(5));
        assertThat(pilot.at("/base/cash").asLong()).isEqualTo(10500);
        assertThat(pilot.at("/base/afterTime").asLong()).isEqualTo(-12750);
        assertThat(pilot.at("/base/minutes").asLong()).isEqualTo(465);
        assertThat(pilot.at("/stress/minutes").asLong()).isEqualTo(690);
        var target = costs(relaybox(20));
        assertThat(target.path("formula").asText()).isEqualTo("monthly-v1");
        assertThat(target.at("/base/revenue").asLong()).isEqualTo(98000);
        assertThat(target.at("/base/cashCosts").asLong()).isEqualTo(26000);
        assertThat(target.at("/base/cash").asLong()).isEqualTo(72000);
        assertThat(target.at("/base/afterTime").asLong()).isEqualTo(15000);
        assertThat(target.at("/base/minutes").asLong()).isEqualTo(1140);
        assertThat(target.at("/base/over").asLong()).isEqualTo(420);
        assertThat(target.at("/base/timeLimit").asLong()).isEqualTo(10);
        assertThat(target.at("/base/maxMinutes").asLong()).isEqualTo(24);
        assertThat(target.at("/stress/timeLimit").asLong()).isEqualTo(5);
        assertThat(target.at("/stress/minutes").asLong()).isEqualTo(2040);
        assertThat(target.at("/stress/afterTime").asLong()).isEqualTo(-42000);
        var scale = costs(relaybox(50));
        assertThat(scale.at("/base/cash").asLong()).isEqualTo(195000);
        assertThat(scale.at("/base/afterTime").asLong()).isEqualTo(70500);
    }

    @Test void preservesPartialObservationsButNeverTreatsThemAsCompleteOrFree() {
        var d = relaybox(20).putNull("fixed").putNull("stressMinutes").putNull("capacity");
        d.putObject("base").put("cash", 9999);
        var partial = costs(d);
        assertThat(partial.has("base") || partial.has("stress")).isFalse();
        assertThat(partial.at("/basePartial/minutes").asLong()).isEqualTo(1140);
        assertThat(partial.path("basePartial").has("over")).isFalse();
        assertThat(partial.path("basePartial").has("cash")).isFalse();
        assertThat(partial.path("stressPartial").has("minutes")).isFalse();
        assertThat(partial.path("missing").toString()).isEqualTo("[\"fixed\",\"capacity\",\"stressMinutes\"]");
        var noTime = costs(relaybox(20).putNull("shared").putNull("minutes"));
        assertThat(noTime.at("/basePartial/cash").asLong()).isEqualTo(72000);
        assertThat(noTime.path("basePartial").has("afterTime")).isFalse();
    }

    @Test void oneOffCostsAndPaidTimeCountOnceAndBusyChangesOnlyAffectStress() {
        var d = relaybox(5).put("paidMinutes", 120).put("budget", 18000)
                .put("onboardingMinutes", 60).put("acquisitionMinutes", 25)
                .put("recoveryMinutes", 10).put("overloadMinutes", 5)
                .put("setupCost", 1000).put("acquisitionCost", 2000);
        var before = costs(d);
        var result = costs(d.put("stressCustomers", 10).put("stressExtraMinutes", 90));
        assertThat(result.path("formula").asText()).isEqualTo("monthly-v2");
        assertThat(result.path("base")).isEqualTo(before.path("base"));
        assertThat(result.at("/base/minutes").asLong()).isEqualTo(565);
        assertThat(result.at("/base/unpaidMinutes").asLong()).isEqualTo(445);
        assertThat(result.at("/base/afterTime").asLong()).isEqualTo(7500 - 445 * 50);
        assertThat(result.at("/base/budgetLimit").asLong()).isEqualTo(6);
        assertThat(result.at("/stress/minutes").asLong()).isEqualTo(1330);
        assertThat(result.at("/stress/overBudget").asLong()).isEqualTo(9000);
        assertThat(result.at("/stress/budgetLimit").asLong()).isEqualTo(3);
        var covered = costs(relaybox(20).put("paidMinutes", 1140).putNull("hourly"));
        assertThat(covered.at("/base/afterTime").asLong()).isEqualTo(72000);
        assertThat(covered.has("stress")).isFalse();
        assertThat(covered.at("/stressPartial/unpaidMinutes").asLong()).isEqualTo(900);
    }

    @Test void actualSupportIsAMonthTotalAndRetainsWorkflowEvidence() {
        var actual = relaybox(3).put("basis", "actual").put("workflow", "File collection")
                .put("observations", "Three retries")
                .put("supportMinutes", 10).putNull("minutes").put("capacity", 252);
        var result = costs(actual);
        assertThat(result.at("/base/minutes").asLong()).isEqualTo(250);
        assertThat(result.at("/base/timeLimit").asLong()).isEqualTo(3);
        assertThat(result.path("missing")).isEmpty();
        assertThat(result.path("observations").asText()).isEqualTo("Three retries");
        assertThat(result.at("/stress/supportMinutes").asLong()).isEqualTo(270);
        assertThatThrownBy(() -> costs(actual.deepCopy().put("minutes", 3))).isInstanceOf(ResponseStatusException.class);
        assertThatThrownBy(() -> costs(actual.deepCopy().put("basis", "forecast"))).isInstanceOf(ResponseStatusException.class);
    }

    @Test void zeroAndUnknownAreDifferentAndBoundsProtectArithmetic() {
        var zero = costs(relaybox(0).put("minutes", 0).put("variable", 0).put("budget", 10000));
        assertThat(zero.at("/base/perCustomer").isNull()).isTrue();
        assertThat(zero.path("base").has("maxMinutes")).isFalse();
        assertThat(zero.path("base").has("timeLimit")).isFalse();
        assertThat(zero.path("base").has("budgetLimit")).isFalse();
        assertThat(zero.at("/base/cash").asLong()).isEqualTo(-10000);
        var large = costs(relaybox(10_000_000).put("minutes", 10_000_000).put("hourly", 10_000_000));
        assertThat(large.at("/base/labour").decimalValue()).isEqualByComparingTo("16666666666706666667");
        assertThatThrownBy(() -> costs(relaybox(-1))).isInstanceOf(ResponseStatusException.class);
        assertThatThrownBy(() -> costs(relaybox(5).put("paidMinutes", 10_000_001))).isInstanceOf(ResponseStatusException.class);
        assertThatThrownBy(() -> costs(relaybox(5).put("stressCustomers", 1.5))).isInstanceOf(ResponseStatusException.class);
    }
}
