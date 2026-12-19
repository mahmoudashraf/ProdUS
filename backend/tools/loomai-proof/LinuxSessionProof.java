package com.produs.review;

import java.nio.file.Path;
import java.util.*;

import static com.produs.review.CodexReadiness.*;
import static java.nio.charset.StandardCharsets.UTF_8;

/** Run only in the release image with networking disabled and the two-file operator export. */
public final class LinuxSessionProof {
    public static void main(String[] args) throws Exception {
        var props = new ReviewProperties();
        props.setBindingId("offline");
        props.setApplicationSubject("offline");
        props.setPilotId("offline");
        props.setSourceProductId(UUID.randomUUID());
        props.setSourceOwnerId(UUID.randomUUID());
        props.setCodexSnapshot("c9b4c0aca2aa8dc3cace6961c614f08480043571a544515861ca86878f84d42e");
        var ids = props.source().files().stream().map(ReviewSource.Entry::id).toList();
        var job = UUID.randomUUID();
        UUID thread = null;
        var turns = new ArrayList<Turn>();
        for (String topic : List.of("OVERVIEW", "PERFORMANCE", "RELIABILITY")) {
            var cli = new CodexSession(Path.of("/usr/local/bin/codex"), Path.of("/review/sessions"));
            var reviewer = new SourceReadiness(props, cli, body -> {
                String transcript = new String(body, UTF_8);
                if (!transcript.contains("notifications.stream().limit(50)")
                        || !transcript.contains("interface PlatformNotificationRepository")
                        || turns.stream().anyMatch(turn -> !transcript.contains(turn.phase())))
                    throw new IllegalStateException("Missing source or history");
                return new Answer("{\"findings\":[]}", 1, 1);
            });
            var turn = reviewer.review(new Task(job, thread, topic, turns, ids, ids), () -> true)
                    .orElseThrow(() -> new IllegalStateException("CLI failed on " + topic));
            if (thread != null && !turn.thread().equals(thread)) throw new IllegalStateException("Thread changed");
            thread = turn.thread();
            turns.add(new Turn(topic, turn.finding()));
            System.out.println(topic + " thread=" + ReviewJson.hash(thread.toString()).substring(0,12)
                    + " scripted model, no provider calls");
        }
    }
}
