package com.produs.journey;

import com.fasterxml.jackson.databind.node.ObjectNode;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.List;

import static com.produs.journey.JourneyData.*;

/** Monthly amounts in minor currency units, durations in whole minutes. */
final class JourneyCosts {
    private static final List<String> INPUTS = List.of("customers", "price", "fixed", "variable",
            "shared", "minutes", "capacity", "hourly", "stressVariable", "stressMinutes");
    private static final List<String> EXTRA_TIME = List.of("onboardingMinutes", "acquisitionMinutes",
            "recoveryMinutes", "overloadMinutes");
    private static final List<String> OPTIONS = List.of("paidMinutes", "budget", "setupCost",
            "acquisitionCost", "stressCustomers", "stressExtraMinutes");

    static ObjectNode costs(ObjectNode d) {
        var result = obj("formula", "monthly-v1", "currency", one(d, "currency", "USD", "EUR", "GBP"),
                "basis", one(d, "basis", "forecast", "actual"), "period", text(d, "period", 60),
                "sources", text(d, "sources", 800), "exclusions", text(d, "exclusions", 400));
        boolean actual = result.get("basis").asText().equals("actual");
        if (d.hasNonNull("workflow")) result.put("workflow", text(d, "workflow", 200));
        if (d.hasNonNull("observations")) {
            check(actual);
            result.put("observations", text(d, "observations", 600));
        }
        // Only owner inputs are copied. Neither derived figures nor an observation on a forecast
        // can be supplied as calculated evidence.
        for (var group : List.of(INPUTS, OPTIONS, EXTRA_TIME)) {
            for (var key : group) {
                if (!d.hasNonNull(key)) continue;
                if (!INPUTS.contains(key)) result.put("formula", "monthly-v2");
                result.put(key, num(d, key, 0, 10_000_000));
            }
        }
        // Support is either a measured monthly total or a rate, never both.
        if (d.hasNonNull("supportMinutes")) {
            check(actual && !result.has("minutes"));
            result.put("supportMinutes", num(d, "supportMinutes", 0, 10_000_000));
            result.put("formula", "monthly-v2");
        }

        var missing = new ArrayList<String>();
        for (var key : INPUTS) {
            if (!result.has(key) && !(key.equals("minutes") && result.has("supportMinutes"))) missing.add(key);
        }
        var base = scenario(result, false);
        var stress = scenario(result, true);
        if (base.has("labour") && (!result.has("stressMinutes") || stress.has("labour"))) missing.remove("hourly");
        result.set("missing", JSON.valueToTree(missing));
        // The decision rules use the presence of base/stress as a completeness check.
        result.set(complete(base) ? "base" : "basePartial", base);
        if (complete(stress)) result.set("stress", stress);
        else if (result.has("stressVariable") || result.has("stressMinutes")) result.set("stressPartial", stress);
        return result;
    }

    private static boolean complete(ObjectNode scenario) {
        return scenario.has("afterTime") && scenario.has("over");
    }

    private static ObjectNode scenario(ObjectNode input, boolean stress) {
        var out = obj();
        String count = stress && input.has("stressCustomers") ? "stressCustomers" : "customers";
        if (input.has(count)) out.put("customers", input.get(count).longValue());
        cash(input, out, stress ? "stressVariable" : "variable");
        time(input, out, stress);
        if (out.has("labour") && out.has("cash"))
            out.put("afterTime", out.get("cash").decimalValue().subtract(out.get("labour").decimalValue()));
        return out;
    }

    private static void cash(ObjectNode input, ObjectNode out, String variable) {
        long n = out.path("customers").asLong();
        if (out.has("customers") && input.has("price")) out.put("revenue", n * input.get("price").longValue());
        if (!input.has("fixed") || !input.has(variable)) return;
        // Optional one-off items are outside the recurring model unless explicitly included.
        long fixed = input.get("fixed").longValue() + input.path("setupCost").asLong()
                + input.path("acquisitionCost").asLong();
        long usage = input.get(variable).longValue();
        if (input.has("budget")) {
            long available = input.get("budget").longValue() - fixed;
            if (available < 0) out.put("budgetLimit", 0);
            else if (usage > 0) out.put("budgetLimit", available / usage);
        }
        if (!out.has("customers")) return;
        long costs = fixed + n * usage;
        out.put("cashCosts", costs);
        if (input.has("budget")) out.put("overBudget", Math.max(0, costs - input.get("budget").longValue()));
        if (out.has("revenue")) {
            long cash = out.get("revenue").longValue() - costs;
            out.put("cash", cash);
            if (n == 0) out.putNull("perCustomer");
            else out.put("perCustomer", Math.round((double) cash / n));
        }
    }

    private static void time(ObjectNode input, ObjectNode out, boolean stress) {
        String rate = stress ? "stressMinutes" : "minutes";
        long n = out.path("customers").asLong();
        if (!stress && input.has("supportMinutes")) out.put("supportMinutes", input.get("supportMinutes").longValue());
        else if (input.has(rate) && out.has("customers")) out.put("supportMinutes", n * input.get(rate).longValue());
        if (!input.has("shared")) return;
        long overhead = input.get("shared").longValue();
        for (var key : EXTRA_TIME) if (input.has(key)) overhead += input.get(key).longValue();
        if (stress && input.has("stressExtraMinutes")) overhead += input.get("stressExtraMinutes").longValue();
        out.put("overheadMinutes", overhead);
        long support = out.path("supportMinutes").asLong();
        if (input.has("capacity")) {
            long available = Math.max(0, input.get("capacity").longValue() - overhead);
            if (n > 0) out.put("maxMinutes", available / n);
            if (overhead > input.get("capacity").longValue()) out.put("timeLimit", 0);
            else if (input.path(rate).asLong() > 0) out.put("timeLimit", available / input.get(rate).longValue());
            // Use the observed total directly: rounding an average first can admit an extra customer.
            else if (support > 0 && n > 0) out.put("timeLimit", available * n / support);
        }
        if (!out.has("supportMinutes")) return;
        long minutes = overhead + support;
        out.put("minutes", minutes);
        if (input.has("capacity")) out.put("over", Math.max(0, minutes - input.get("capacity").longValue()));
        long unpaid = Math.max(0, minutes - input.path("paidMinutes").asLong());
        out.put("unpaidMinutes", unpaid);
        if (unpaid == 0) out.put("labour", 0);
        else if (input.has("hourly"))
            out.put("labour", BigDecimal.valueOf(unpaid).multiply(input.get("hourly").decimalValue())
                    .divide(BigDecimal.valueOf(60), 0, RoundingMode.HALF_UP));
    }
}
