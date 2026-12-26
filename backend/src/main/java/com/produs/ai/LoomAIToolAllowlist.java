package com.produs.ai;

import java.util.List;

public final class LoomAIToolAllowlist {

    private LoomAIToolAllowlist() {
    }

    public static List<ToolDefinition> tools() {
        return List.of(
                read("produs.catalog.search", "Search approved lifecycle service categories, modules, dependencies, and package templates."),
                read("produs.catalog.export", "Fetch the full active ProdUS lifecycle service catalog for broad service, package, dependency, and capability questions."),
                mutation("produs.productization_project.create", "Create the owner-approved initial product from an active AI product creation intent.", false)
        );
    }

    public static List<String> toolNames() {
        return tools().stream().map(ToolDefinition::name).toList();
    }

    private static ToolDefinition read(String name, String description) {
        return new ToolDefinition(name, "read", false, description);
    }

    private static ToolDefinition mutation(String name, String description) {
        return new ToolDefinition(name, "mutation", true, description);
    }

    private static ToolDefinition mutation(String name, String description, boolean confirmationRequired) {
        return new ToolDefinition(name, "mutation", confirmationRequired, description);
    }

    public record ToolDefinition(
            String name,
            String mode,
            boolean confirmationRequired,
            String description
    ) {
    }
}
