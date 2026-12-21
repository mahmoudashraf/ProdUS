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

    Optional<Result> review(Task task, BooleanSupplier active) throws IOException {
        var scope = List.of(target.source().repositoryId());
        boolean first = task.previous().isEmpty();
        if (!PhaseMethod.areas(PhaseMethod.check(task.methodDigest())).containsAll(task.plan().areas())
                || !scope.equals(task.files()) || !scope.equals(task.focus()) || first != (task.thread() == null)
                || !task.plan().permits(task.previous().size() + 1, task.phase())) throw denied();
        var topics = new HashSet<>(task.plan().areas());
        topics.add("OVERVIEW");
        int step = 1;
        for (var turn : task.previous()) {
            var observation = object(turn.finding());
            if (!task.plan().permits(step++, turn.phase()) || !topics.remove(turn.phase())
                    || !turn.phase().equals(observation.get("topic")) || !target.revision().equals(observation.get("revision")))
                throw denied();
        }
        if (!topics.remove(task.phase()) || task.instruction() == null || task.instruction().isBlank()
                || task.instruction().length() > 2048) throw denied();
        long until = System.nanoTime() + TimeUnit.SECONDS.toNanos(budget.seconds);
        BooleanSupplier current = () -> System.nanoTime() < until && active.getAsBoolean();
        boolean retain = false;
        var turn = new RepositoryTurn(provider, current, until, budget, first);
        try {
            var workspace = checkout.workspace(task.job(), first, current);
            var result = RepositorySession.run(session, task, target, workspace, turn, current);
            if (!current.getAsBoolean()) throw denied();
            retain = !topics.isEmpty();
            return Optional.of(result);
        } catch (IOException | RuntimeException stopped) {
            turn.diagnose(stopped);
            throw stopped;
        } finally {
            if (!retain) checkout.remove(task.job());
        }
    }
}
