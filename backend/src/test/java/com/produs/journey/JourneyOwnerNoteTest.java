package com.produs.journey;

import com.fasterxml.jackson.databind.node.ObjectNode;
import com.produs.entity.User;
import com.produs.review.ReviewObservation;
import com.produs.review.ReviewObservation.*;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.web.server.ResponseStatusException;
import java.util.*;
import static com.produs.journey.JourneyData.*;
import static com.produs.journey.JourneyStore.*;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;

class JourneyOwnerNoteTest {
    private final User owner = User.builder().id(UUID.randomUUID()).role(User.UserRole.PRODUCT_OWNER).build();
    private final UUID product = UUID.randomUUID(), review = UUID.randomUUID();
    private final OwnerSource pin = new OwnerSource(UUID.randomUUID(), "team/build", "a".repeat(40),
            List.of("DEVOPS", "RELIABILITY"));
    private final ReviewObservation observations = mock(ReviewObservation.class);
    private final JourneyWork work = new JourneyWork(null, observations, null, null);
    private final JourneyTasks tasks = new JourneyTasks(null, null, work, null, null);
    private Journal journal = new Journal(UUID.randomUUID(), owner.getId(), product, 0, new ArrayList<>());

    private Entry append(String kind, ObjectNode data) {
        var entry = new Entry(journal.version() + 1, UUID.randomUUID(), kind, read(data.toString()), now());
        journal.entries().add(entry);
        journal = new Journal(journal.id(), owner.getId(), product, entry.version(), journal.entries());
        return entry;
    }

    @BeforeEach void open() {
        append("goal", obj("goal", "Ship a build", "revision", pin.revision()));
        when(observations.ownerSource(owner, product, review)).thenReturn(Optional.of(pin));
    }

    private ObjectNode request() {
        return obj("basis", "owner", "review", review, "topic", "DEVOPS", "text", "Build skips the smoke test",
                "path", ".github/workflows/build.yml", "line", 12);
    }

    private JourneyFindings findings() {
        return work.findings(owner, journal);
    }

    private ObjectNode plan() {
        return obj("steps", List.of(obj("ref", "build", "kind", "fix", "title", "Run the smoke test",
                "proof", "Show a passing build", "assignee", "Me", "route", "DIY",
                "dependsOn", List.of(), "evidenceRefs", List.of("e2"))));
    }

    private void rejected(Runnable action) {
        assertThatThrownBy(action::run).isInstanceOf(ResponseStatusException.class);
    }

    @Test void savedOwnerIssueUsesOnlyAnEntryReferenceForDraftAndApply() {
        var note = append("finding", findings().accepted(request()));
        String identity = note.data().path("identity").textValue();
        assertThat(identity).hasSize(64);
        assertThat(note.data()).isEqualTo(obj("basis", "owner", "review", review, "topic", "DEVOPS",
                "identity", identity, "text", "Build skips the smoke test", "repository", pin.repository(),
                "revision", pin.revision(), "citations", List.of(new Citation(0, 0, "DEVOPS", ".github/workflows/build.yml", 12))));
        assertThat(findings().eligible(note)).isTrue();
        rejected(() -> findings().direct(note.data().deepCopy().put("step", 0).put("index", 0)));
        var input = tasks.input(owner, journal, "journey-plan", List.of("e2"));
        assertThat(input.path("facts")).isEqualTo(JSON.valueToTree(List.of(
                obj("ref", "e2", "kind", "accepted-finding", "text", "Build skips the smoke test"))));
        append("preview", work.preview(owner, journal, plan()));
        append("approve", work.approve(owner, journal, obj("preview", 3, "selected", List.of("build"))));
        var applied = append("apply", work.apply(owner, journal, obj("approval", 4)));
        assertThat(applied.data().at("/steps/0/evidenceRefs/0").textValue()).isEqualTo("e2");
        assertThat(applied.data().at("/steps/0/observation").isMissingNode()).isTrue();
        assertThat(applied.data().path("revision").textValue()).isEqualTo(pin.revision());
        assertThat(findings().eligible(note)).isFalse();
        rejected(() -> work.preview(owner, journal, plan()));
        verify(observations, never()).groups(any(), any(), any());
    }

    @Test void withdrawalBetweenOperationsInvalidatesTheNoteWithoutErasingHistory() {
        var note = append("finding", findings().accepted(request()));
        append("preview", work.preview(owner, journal, plan()));
        var selection = obj("preview", 3, "selected", List.of("build"));
        when(observations.ownerSource(owner, product, review)).thenReturn(Optional.empty());
        assertThat(findings().eligible(note)).isFalse();
        rejected(() -> tasks.input(owner, journal, "journey-plan", List.of("e2")));
        rejected(() -> work.preview(owner, journal, plan()));
        rejected(() -> work.approve(owner, journal, selection));
        when(observations.ownerSource(owner, product, review)).thenReturn(Optional.of(pin));
        append("approve", work.approve(owner, journal, selection));
        when(observations.ownerSource(owner, product, review)).thenReturn(Optional.empty());
        rejected(() -> work.apply(owner, journal, obj("approval", 4)));
        assertThat(note.data().path("text").textValue()).isEqualTo("Build skips the smoke test");
    }

    @Test void separateNotesDoNotAliasTheSameReportPositionOrARepeatedIssue() {
        for (var data : List.of(request(), request().put("line", 13), request().put("text", "Build omits artifacts"),
                request().put("topic", "RELIABILITY"), request().put("path", "scripts/build.sh")))
            append("finding", findings().accepted(data));
        rejected(() -> findings().accepted(request()));
        var other = UUID.randomUUID();
        when(observations.ownerSource(owner, product, other)).thenReturn(Optional.of(pin));
        rejected(() -> findings().accepted(request().put("review", other.toString())));
        var current = findings();
        for (var e : journal.entries().subList(1, journal.version())) assertThat(current.eligible(e)).isTrue();
        var first = journal.at(2, "finding");
        first.data().put("text", "Changed after acceptance");
        assertThat(findings().eligible(first)).isFalse();
        append("goal", obj("revision", pin.revision()));
        assertThat(findings().eligible(journal.at(3, "finding"))).isFalse();
    }

    @Test void notesRequireTheSelectedTopicProductAndExactGoalRevision() {
        rejected(() -> findings().accepted(request().put("topic", "CONTROLS")));
        rejected(() -> findings().accepted(request().put("topic", "PERFORMANCE")));
        rejected(() -> findings().accepted(request().put("identity", "client")));
        rejected(() -> findings().accepted(request().put("step", 0).put("index", 0)));
        rejected(() -> findings().accepted(request().put("revision", pin.revision())));
        var idea = new Journal(journal.id(), owner.getId(), null, journal.version(), journal.entries());
        rejected(() -> work.findings(owner, idea).accepted(request()));
        append("goal", obj("revision", "b".repeat(40)));
        rejected(() -> findings().accepted(request()));
    }

    @Test void coordinatesAndOwnerTextAreBoundedWithoutReadingFiles() {
        for (var path : List.of("", ".", "..", "/src/build", "src//build", "src/", "src/./build", "src/../build",
                "src\\build", "C:/src/build", ".git/config", "src\nfile", "a".repeat(241)))
            rejected(() -> findings().accepted(request().put("path", path)));
        rejected(() -> findings().accepted(request().put("line", 0)));
        rejected(() -> findings().accepted(request().put("line", 1.5)));
        rejected(() -> findings().accepted(request().put("line", "1")));
        rejected(() -> findings().accepted(request().put("text", " ")));
        rejected(() -> findings().accepted(request().put("text", "x".repeat(501))));
        var boundary = request().put("line", 1).put("text", "x".repeat(500)).put("path", "a".repeat(240));
        assertThat(findings().accepted(boundary).at("/citations/0/line").intValue()).isOne();
    }

    @Test void activeNotesUseReportMetadataAndOldEntriesAndDirectLinksRemainValid() {
        var group = new Group("original", Set.of("original"), List.of(new Citation(1, 0, "DEVOPS", "build.sh", 1)),
                pin.repository(), pin.revision());
        when(observations.groups(owner, product, review)).thenReturn(Map.of(new Position(1, 0, false), group));
        var data = obj("review", review, "step", 1, "index", 0, "text", "Build issue",
                "repository", "wrong/repo", "revision", "wrong");
        var note = findings().accepted(data);
        assertThat(note.get("repository").textValue()).isEqualTo(pin.repository());
        assertThat(note.get("revision").textValue()).isEqualTo(pin.revision());
        note.remove(List.of("repository", "revision"));
        var historical = append("finding", note);
        assertThat(findings().eligible(historical)).isTrue();
        note.remove("text");
        assertThat(findings().direct(data)).isEqualTo(note);
    }
}
