package com.produs.commerce;

import com.produs.entity.User;
import com.produs.notifications.NotificationService;
import com.produs.packages.PackageInstance;
import com.produs.product.ProductProfile;
import com.produs.talent.TalentPolicy;
import com.produs.teams.Team;
import com.produs.teams.TeamMember;
import com.produs.workspace.ProjectWorkspace;
import jakarta.persistence.EntityManager;
import org.hibernate.resource.jdbc.spi.StatementInspector;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.autoconfigure.orm.jpa.HibernatePropertiesCustomizer;
import org.springframework.boot.test.autoconfigure.orm.jpa.DataJpaTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.context.ApplicationContext;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.ActiveProfiles;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

import static com.produs.entity.User.UserRole.*;
import static org.assertj.core.api.Assertions.assertThat;

/** Characterize the list reads independently of any model, worker or network. */
@DataJpaTest(showSql = false, properties = {
        "spring.liquibase.enabled=false", "spring.jpa.hibernate.ddl-auto=create-drop",
        "produs.review.enabled=false", "produs.review.starts-enabled=false",
        "produs.review.worker-enabled=false", "produs.review.openai-enabled=false",
        "app.scanner.worker-enabled=false"
})
@ActiveProfiles("test")
@Import({CommerceController.class, ReviewTeamQueryLoadTest.Measurement.class})
class ReviewTeamQueryLoadTest {
    @TestConfiguration
    static class Measurement {
        @Bean Reads reads() { return new Reads(); }
        @Bean HibernatePropertiesCustomizer inspect(Reads reads) {
            return properties -> properties.put("hibernate.session_factory.statement_inspector", reads);
        }
    }

    // Count only list-table SELECTs, not loads of related entities or fixture setup.
    static class Reads implements StatementInspector {
        private final List<String> statements = new ArrayList<>();

        @Override public String inspect(String sql) {
            if (sql.startsWith("select ")) statements.add(sql);
            return sql;
        }

        void expect(String table, int count) {
            assertThat(statements.stream().filter(sql -> sql.contains(" from " + table + " ")))
                    .as("SELECTs from %s", table).hasSize(count);
        }
    }

    @Autowired EntityManager db;
    @Autowired CommerceController commerce;
    @Autowired Reads reads;
    @MockBean TalentPolicy talent;
    @MockBean NotificationService notifications;
    @MockBean SupportSlaService sla;
    private User owner;
    private User manager;
    private PackageInstance work;
    private ProjectWorkspace workspace;

    @BeforeEach
    void setUp(@Autowired ApplicationContext context) {
        assertThat(context.containsBean("pilotReviewWorker")).isFalse();
        owner = user(PRODUCT_OWNER);
        manager = user(TEAM_MANAGER);
        var product = new ProductProfile();
        product.setName("Bookings");
        product.setOwner(owner);
        db.persist(product);
        work = new PackageInstance();
        work.setName("Reporting");
        work.setProductProfile(product);
        work.setOwner(owner);
        db.persist(work);
        workspace = new ProjectWorkspace();
        workspace.setName("Reports");
        workspace.setOwner(owner);
        workspace.setPackageInstance(work);
        db.persist(workspace);
    }

    @ParameterizedTest(name = "{0}: {1} active memberships, {2} populated teams")
    @CsvSource({"SPECIALIST,0,0", "SPECIALIST,1,1", "SPECIALIST,8,8", "ADVISOR,1,1",
            "ADVISOR,8,8", "ADVISOR,32,1", "SPECIALIST,8,0"})
    void commerceAcrossTeams(User.UserRole role, int active, int populated) {
        var viewer = user(role);
        var expected = new ArrayList<String>();
        for (int i = 0; i < active; i++) {
            var team = membership(viewer, true);
            if (i < populated) {
                records(team, "old-" + i, i);
                records(team, "new-" + i, 100 + i);
            }
        }
        for (String prefix : List.of("new-", "old-"))
            for (int i = populated - 1; i >= 0; i--) expected.add(prefix + i);
        records(membership(viewer, false), "inactive", 201);
        records(membership(user(role), true), "other member", 202);

        reset();
        assertThat(commerce.proposals(viewer)).extracting(p -> p.title()).containsExactlyElementsOf(expected);
        expectList("quote_proposals", active);
        reset();
        assertThat(commerce.supportRequests(viewer)).extracting(r -> r.title()).containsExactlyElementsOf(expected);
        expectList("support_requests", active);
        reset();
        assertThat(commerce.disputes(viewer)).extracting(d -> d.title()).containsExactlyElementsOf(expected);
        expectList("dispute_cases", active);
    }

    @Test
    void workspaceFilteringAndManagerQueriesDoNotRepeatPerMembership() {
        var viewer = user(ADVISOR);
        for (int i = 0; i < 8; i++) records(membership(viewer, true), "visible-" + i, i);
        records(membership(viewer, false), "inactive", 10);
        reset();
        assertThat(commerce.workspaceSupportRequests(viewer, workspace.getId())).hasSize(8)
                .noneMatch(row -> row.title().equals("inactive"));
        expectList("support_requests", 1);
        reset();
        assertThat(commerce.workspaceDisputes(viewer, workspace.getId())).hasSize(8)
                .noneMatch(row -> row.title().equals("inactive"));
        expectList("dispute_cases", 1);
        reset();
        assertThat(commerce.proposals(manager)).hasSize(9);
        reads.expect("team_members", 0);
        reads.expect("quote_proposals", 1);
    }

    private void reset() {
        db.flush();
        db.clear();
        reads.statements.clear();
    }

    private void expectList(String table, int count) {
        reads.expect("team_members", 1);
        reads.expect(table, count);
    }

    private User user(User.UserRole role) {
        var user = User.builder().role(role).email(UUID.randomUUID() + "@example.invalid").build();
        db.persist(user);
        return user;
    }

    private Team membership(User viewer, boolean active) {
        var team = new Team();
        team.setName("Delivery");
        team.setManager(manager);
        db.persist(team);
        var member = new TeamMember();
        member.setTeam(team);
        member.setUser(viewer);
        member.setActive(active);
        db.persist(member);
        return team;
    }

    private void records(Team team, String title, int minute) {
        var proposal = new QuoteProposal();
        proposal.setPackageInstance(work);
        proposal.setSubmittedBy(manager);
        proposal.setTeam(team);
        proposal.setTitle(title);
        var request = new SupportRequest();
        request.setWorkspace(workspace);
        request.setOpenedBy(owner);
        request.setOwner(owner);
        request.setTeam(team);
        request.setTitle(title);
        var dispute = new DisputeCase();
        dispute.setWorkspace(workspace);
        dispute.setOpenedBy(owner);
        dispute.setTeam(team);
        dispute.setTitle(title);
        db.persist(proposal);
        db.persist(request);
        db.persist(dispute);
        // BaseEntity stamps createdAt on persist and disallows subsequent ORM edits.
        db.flush();
        for (String table : List.of("quote_proposals", "support_requests", "dispute_cases"))
            db.createNativeQuery("update " + table + " set created_at = :created where title = :title")
                    .setParameter("created", LocalDateTime.of(2026, 1, 1, 0, 0).plusMinutes(minute))
                    .setParameter("title", title).executeUpdate();
    }
}
