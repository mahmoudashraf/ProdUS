package com.produs.review;

import java.util.*;

public enum ReviewTool {
    START("start", "Start the approved read-only review. Pass the opening brief in instruction.",
            List.of("instruction", "evidenceScope")),
    STEER("steer", "Continue this job for approved references. Pass the next turn's instruction.",
            List.of("jobId", "instruction", "evidenceRefs", "expectedJobRevision")),
    STATUS("status", "Reconcile a review by delegation, command or first missing event.",
            List.of(), "jobId", "lookupCommandId", "fromSequence"),
    CANCEL("cancel", "Stop this review by delegation or verified job.",
            List.of("reason"), "jobId");

    private final String name;
    private final String description;
    private final List<String> required;
    final Set<String> fields;

    ReviewTool(String operation, String description, List<String> extra, String... optional) {
        name = "produs.review." + operation;
        this.description = description;
        required = new ArrayList<>(List.of("version", "runId", "delegationId", "commandId", "reviewGrantRef",
                "snapshotRef", "deadline"));
        required.addAll(extra);
        fields = new LinkedHashSet<>(required);
        fields.addAll(List.of(optional));
    }

    public static Optional<ReviewTool> find(String name) {
        return Arrays.stream(values()).filter(tool -> tool.name.equals(name)).findFirst();
    }

    public static List<Map<String, Object>> catalog() {
        return Arrays.stream(values()).map(ReviewTool::definition).toList();
    }

    private Map<String, Object> definition() {
        Map<String, Object> properties = new LinkedHashMap<>();
        for (String field : fields) {
            properties.put(field, switch (field) {
                case "version" -> Map.of("type", "integer", "enum", List.of(1));
                case "expectedJobRevision", "fromSequence" -> Map.of("type", "integer", "minimum", 1);
                case "evidenceScope", "evidenceRefs" -> Map.of("type", "array", "minItems", 1,
                        "maxItems", ReviewJson.MAX_REFS, "items", Map.of("type", "string", "maxLength", 128));
                case "instruction", "reason" -> Map.of("type", "string", "maxLength", 2048);
                default -> Map.of("type", "string", "maxLength", 128);
            });
        }
        return Map.of("name", name, "description", description,
                "inputSchema", Map.of("type", "object", "additionalProperties", false, "properties", properties,
                        "required", required),
                "annotations", Map.of("mode", this == STATUS ? "READ" : "WRITE", "readOnlyHint", this == STATUS,
                        "idempotentHint", true, "openWorldHint", false, "confirmationRequired", this != STATUS));
    }
}
