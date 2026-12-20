package com.produs.review;

import java.io.IOException;
import java.util.*;
import java.util.concurrent.TimeUnit;
import java.util.function.BooleanSupplier;

import static com.produs.review.CodexReadiness.*;
import static com.produs.review.ReviewJson.*;

/** Exactly one Codex turn per signed manager command; the grant controls the topics and lifetime. */
final class RepositoryReadiness {
    private final ReviewRepository target;
    private final CodexSession session;
    private final OpenAiEvidenceClient provider;
    private final RepositoryCheckout checkout;

    RepositoryReadiness(ReviewRepository target, CodexSession session, OpenAiEvidenceClient provider,
                        RepositoryCheckout checkout) {
        this.target = target;
        this.session = session;
        this.provider = provider;
        this.checkout = checkout;
    }

    void check() throws IOException {
        if (!checkout.ready()) throw denied();
        checkout.reap();
    }

    Optional<Result> review(Task task, BooleanSupplier active) throws IOException {
        var scope = List.of(target.source().repositoryId());
        boolean first = task.previous().isEmpty();
        if (!scope.equals(task.files()) || !scope.equals(task.focus()) || first != (task.thread() == null)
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
        long until = System.nanoTime() + TimeUnit.SECONDS.toNanos(62);
        BooleanSupplier current = () -> System.nanoTime() < until && active.getAsBoolean();
        boolean retain = false;
        try {
            var tree = checkout.open(task.job(), first, current);
            var explorer = new RepositoryExplorer(checkout, task.job(), current, tree);
            var turn = new RepositoryTurn(provider, task, target, explorer, tree.size(), current, until);
            try {
                var result = RepositorySession.run(session, task, turn, current);
                if (!current.getAsBoolean()) throw denied();
                retain = !topics.isEmpty();
                return Optional.of(result);
            } catch (IOException | RuntimeException failed) {
                turn.diagnose();
                throw failed;
            }
        } finally {
            if (!retain) checkout.remove(task.job());
        }
    }
}
