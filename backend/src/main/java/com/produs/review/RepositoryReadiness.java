package com.produs.review;

import java.io.IOException;
import java.util.*;
import java.util.concurrent.TimeUnit;
import java.util.function.BooleanSupplier;

import static com.produs.review.CodexReadiness.*;
import static com.produs.review.ReviewJson.*;

/** One bounded topic per signed manager command, including any citation correction. */
final class RepositoryReadiness {
    private final ReviewRepository target;
    private final CodexSession session;
    private final OpenAiEvidenceClient provider;
    private final RepositoryCheckout checkout;
    private final ReviewProperties.RepositoryBudget budget;

    RepositoryReadiness(ReviewRepository target, CodexSession session, OpenAiEvidenceClient provider,
                        RepositoryCheckout checkout) {
        this(target, session, provider, checkout, ReviewProperties.RepositoryBudget.STANDARD);
    }

    RepositoryReadiness(ReviewRepository target, CodexSession session, OpenAiEvidenceClient provider,
                        RepositoryCheckout checkout, ReviewProperties.RepositoryBudget budget) {
        this.target = target;
        this.session = session;
        this.provider = provider;
        this.checkout = checkout;
        this.budget = budget;
    }

    void check() throws IOException {
        if (!checkout.ready()) throw denied();
        checkout.reap();
    }

    // The worker resolves the owned journal entries. Bind that brief to this public pin and plan
    // before opening the checkout; the old location is a hint, not a required path in the new tree.
    private void checkVerification(Task task) {
        var brief = task.verification();
        String baseline = text(brief, "baseline", 40);
        String topic = id(brief, "topic");
        if (!"GITHUB".equals(target.provider()) || target.privateRepositoryId() != null
                || !target.name().equals(brief.get("repository"))
                || !target.revision().equals(brief.get("target")) || !baseline.matches("[0-9a-f]{40}")
                || baseline.equals(target.revision()) || ReviewPlan.inventory(topic)
                || !task.plan().areas().equals(List.of(topic))) throw denied();
        String journey = text(brief, "journey", 36);
        if (!journey.matches("[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}")
                || !text(brief, "step", 40).matches("[a-zA-Z0-9-]+")) throw invalid();
        positive(brief, "work");
        positive(brief, "note");
        positive(brief, "line");
        NativeFindings.verificationPath(brief);
        for (String field : List.of("title", "text", "proof")) {
            if (RepositoryCheckout.sensitive(text(brief, field, field.equals("title") ? 250 : 500))) throw denied();
        }
    }

    Set<String> remainingTopics(Task task) {
        var scope = List.of(target.source().repositoryId());
        if (!task.plan().supportedBy(task.methodDigest())
                || !scope.equals(task.files()) || !scope.equals(task.focus())
                || task.previous().isEmpty() != (task.thread() == null)
                || task.adaptive()==null && !task.plan().permits(task.previous().size() + 1, task.phase())) throw denied();
        if (task.adaptive()!=null) task.adaptive().check(task);
        if (task.verification() != null) checkVerification(task);
        var topics = new HashSet<>(task.plan().areas());
        topics.add("OVERVIEW");
        int step = 1;
        for (var turn : task.previous()) {
            var observation = object(turn.finding());
            if (task.adaptive()==null) {
                if (!task.plan().permits(step, turn.phase()) || !topics.remove(turn.phase())) throw denied();
            } else {
                if (!task.adaptive().state().phases().get(step-1).equals(turn.phase())) throw denied();
                topics.remove(turn.phase());
            }
            step++;
            if (!turn.phase().equals(observation.get("topic")) || !target.revision().equals(observation.get("revision")))
                throw denied();
            if (task.verification() != null && (!List.of().equals(observation.get("findings"))
                    || observation.containsKey("verification"))) throw denied();
        }
        if ((!topics.remove(task.phase()) && (task.adaptive()==null || !task.adaptive().followUp()))
                || task.instruction() == null || task.instruction().isBlank()
                || task.instruction().length() > 2048) throw denied();
        return topics;
    }

    Optional<Result> review(Task task, BooleanSupplier active) throws IOException {
        var topics = remainingTopics(task);
        boolean first = task.previous().isEmpty();
        long until = System.nanoTime() + TimeUnit.SECONDS.toNanos(budget.seconds);
        BooleanSupplier current = () -> System.nanoTime() < until && active.getAsBoolean();
        boolean retain = false;
        boolean discovery = task.adaptive()!=null && task.adaptive().discovery() && task.verification()==null;
        var turn = new RepositoryTurn(provider, current, until, budget, first, discovery);
        try {
            var workspace = checkout.workspace(task.job(), first, current);
            var result = RepositorySession.run(session, task, target, workspace, turn, current);
            if (!current.getAsBoolean()) throw denied();
            retain = task.adaptive()==null ? !topics.isEmpty() :
                    task.adaptive().keepSession(task.plan().areas().size(),result.finding());
            return Optional.of(result);
        } catch (IOException | RuntimeException stopped) {
            turn.diagnose(stopped);
            throw stopped;
        } finally {
            if (!retain) checkout.remove(task.job());
        }
    }
}
