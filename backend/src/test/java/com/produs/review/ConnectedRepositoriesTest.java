package com.produs.review;

import com.produs.entity.User;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.ClassPathResource;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.embedded.EmbeddedDatabase;
import org.springframework.jdbc.datasource.embedded.EmbeddedDatabaseBuilder;
import org.springframework.jdbc.datasource.embedded.EmbeddedDatabaseType;
import org.springframework.jdbc.datasource.init.ResourceDatabasePopulator;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.method.annotation.AuthenticationPrincipalArgumentResolver;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import static com.produs.review.ReviewJson.*;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

class ConnectedRepositoriesTest {
    private static final String PATH = "/api/scanner/reviews/repositories";
    private static final String URL = "https://github.com/org/repo";
    private static final String BRANCH = "release/produs-review-01082-0875";
    private static final String SHA = "a".repeat(40);
    private static final ConnectedGitHub.Head HEAD = new ConnectedGitHub.Head("org/repo", BRANCH, SHA);
    private final UUID owner = UUID.randomUUID();
    private final UUID product = UUID.randomUUID();
    private final ReviewProperties config = new ReviewProperties();
    private final ConnectedGitHub github = mock(ConnectedGitHub.class);
    private final EmbeddedDatabase database = new EmbeddedDatabaseBuilder().generateUniqueName(true)
            .setType(EmbeddedDatabaseType.H2).build();
    private final JdbcTemplate db = new JdbcTemplate(database);
    private final ConnectedRepositories service = new ConnectedRepositories(db,
            new TransactionTemplate(new DataSourceTransactionManager(database)), config, github);

    @BeforeEach
    void setup() {
        db.execute("create table users(id uuid primary key)");
        db.execute("create table product_profiles(id uuid primary key, owner_id uuid not null)");
        db.execute("""
                create table scan_sources(id uuid primary key, owner_id uuid not null, product_profile_id uuid not null,
                    provider_type varchar(50) not null, display_name varchar(255) not null, external_reference varchar(1000),
                    external_installation_id varchar(255), external_repository_full_name varchar(255), default_branch varchar(255),
                    authorization_status varchar(50) not null, scope_note text, created_by uuid not null, created_at timestamp not null,
                    updated_at timestamp)
                """);
        new ResourceDatabasePopulator(new ClassPathResource("db/changelog/V041__connected_review_repositories.sql"))
                .execute(database);
        db.update("insert into users values(?)", owner);
        db.update("insert into product_profiles values(?,?)", product, owner);
        config.setConnectedRepositories(true);
        when(github.resolve(any())).thenReturn(HEAD);
    }

    @AfterEach
    void teardown() {
        SecurityContextHolder.clearContext();
        database.shutdown();
    }

    @Test
    void signedInOwnerGetsOnlyThePublicContract() throws Exception {
        var mvc = MockMvcBuilders.standaloneSetup(new ConnectedRepositoryController(service, mock(ReviewGitHubLinks.class)))
                .setCustomArgumentResolvers(new AuthenticationPrincipalArgumentResolver()).build();
        mvc.perform(get(PATH).param("productId", product.toString())).andExpect(status().isForbidden());
        var user = User.builder().id(owner).role(User.UserRole.PRODUCT_OWNER).build();
        SecurityContextHolder.getContext().setAuthentication(UsernamePasswordAuthenticationToken.authenticated(user, null, List.of()));
        mvc.perform(post(PATH).contentType("application/json")
                .content(json(Map.of("productId", product, "url", URL, "authorized", "true"))))
                .andExpect(status().isForbidden());
        var response = mvc.perform(post(PATH).contentType("application/json")
                .content(json(Map.of("productId", product, "url", URL, "branch", BRANCH, "authorized", true))))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsByteArray();
        var item = object(response);
        var id = UUID.fromString((String) item.get("id"));
        assertThat(item.get("updatedAt")).isInstanceOf(Long.class);
        assertThat(item).containsExactlyInAnyOrderEntriesOf(Map.of("id", id.toString(), "provider", "GITHUB",
                "name", "org/repo", "branch", BRANCH, "revision", SHA, "updatedAt", item.get("updatedAt")));
        mvc.perform(get(PATH).param("productId", product.toString())).andExpect(status().isOk())
                .andExpect(content().json(json(Map.of("enabled", true, "repositories", List.of(item))), true));
        verify(github).resolve(new ConnectedGitHub.Target("org/repo", BRANCH));
    }

    @Test
    void disabledOrNonOwnerRequestsDoNotResolveAnything() {
        assertThatThrownBy(() -> service.list(UUID.randomUUID(), product)).isInstanceOf(ResponseStatusException.class);
        assertThatThrownBy(() -> service.connect(UUID.randomUUID(), product, URL, BRANCH, true))
                .isInstanceOf(ResponseStatusException.class);
        assertThatThrownBy(() -> service.connect(owner, product, URL, BRANCH, false)).isInstanceOf(ResponseStatusException.class);
        config.setConnectedRepositories(false);
        assertThat(service.list(owner, product)).isEqualTo(new ConnectedRepositories.Listing(false, List.of()));
        assertThatThrownBy(this::connect).isInstanceOf(ResponseStatusException.class);
        verifyNoInteractions(github);
    }

    @Test
    void unrelatedScannerConnectorIsNeverReusedAndBothLookupKeysAreDistinct() {
        UUID unrelated = UUID.randomUUID();
        db.update("""
                insert into scan_sources(id,owner_id,product_profile_id,provider_type,display_name,external_repository_full_name,
                    default_branch,authorization_status,created_by,created_at)
                values(?,?,?,'GITHUB','other','org/repo',?,'AUTHORIZED',?,current_timestamp)
                """, unrelated, owner, product, BRANCH, owner);
        var item = connect();
        assertThat(item.id()).isNotEqualTo(unrelated);
        assertThat(service.list(owner, product).repositories()).containsExactly(item);
        assertThatThrownBy(() -> service.require(owner, product, unrelated)).isInstanceOf(ResponseStatusException.class);

        var pin = service.require(owner, product, item.id());
        var evidence = pin.source().repositoryId();
        assertThat(ConnectedRepositories.require(db, owner, product, item.id())).isEqualTo(pin);
        assertThat(ConnectedRepositories.requireEvidence(db, owner, product, evidence)).isEqualTo(pin);
        assertThatThrownBy(() -> ConnectedRepositories.requireEvidence(db, owner, product, item.id()))
                .isInstanceOf(ResponseStatusException.class);
        assertThatThrownBy(() -> service.require(owner, product, evidence)).isInstanceOf(ResponseStatusException.class);
        assertThatThrownBy(() -> service.require(UUID.randomUUID(), product, item.id())).isInstanceOf(ResponseStatusException.class);
        assertThatThrownBy(() -> service.require(owner, UUID.randomUUID(), item.id())).isInstanceOf(ResponseStatusException.class);
        verify(github).resolve(any());
    }

    @Test
    void unchangedRefreshKeepsBothIdsButHeadAndBranchChangesNeverRetargetOldGrants() {
        var first = connect();
        var pin = service.require(owner, product, first.id());
        assertThat(connect().id()).isEqualTo(first.id());
        assertThat(ConnectedRepositories.requireEvidence(db, owner, product, pin.source().repositoryId())).isEqualTo(pin);

        var next = "b".repeat(40);
        when(github.resolve(any())).thenReturn(new ConnectedGitHub.Head("org/repo", BRANCH, next));
        var refreshed = connect();
        assertThat(refreshed.id()).isNotEqualTo(first.id());
        assertThat(refreshed.revision()).isEqualTo(next);
        assertUnavailable(pin);
        assertThat(db.queryForObject("select authorization_status from scan_sources where id=?", String.class, first.id()))
                .isEqualTo("REVOKED");
        var second = service.require(owner, product, refreshed.id());
        when(github.resolve(any())).thenReturn(new ConnectedGitHub.Head("org/repo", "main", next));
        var switched = service.connect(owner, product, URL, null, true);
        assertUnavailable(second);
        assertThat(service.list(owner, product).repositories()).containsExactly(switched);
    }

    @Test
    void slowerRefreshCannotReplaceANewerPin() {
        var first = connect();
        var newer = new ConnectedGitHub.Head("org/repo", BRANCH, "b".repeat(40));
        when(github.resolve(any())).thenAnswer(call -> {
            assertThat(connect().revision()).isEqualTo(newer.revision());
            return HEAD;
        }).thenReturn(newer);

        assertThatThrownBy(this::connect).isInstanceOf(ResponseStatusException.class);
        var current = service.list(owner, product).repositories();
        assertThat(current).singleElement().satisfies(item -> {
            assertThat(item.id()).isNotEqualTo(first.id());
            assertThat(item.revision()).isEqualTo(newer.revision());
        });
    }

    @Test
    void failureToPersistReplacementRollsBackTheRevocationAndNewSource() {
        var first = connect();
        var pin = service.require(owner, product, first.id());
        db.execute("alter table connected_review_repositories add constraint reject_new_pin check (branch <> 'other')");
        when(github.resolve(any())).thenReturn(new ConnectedGitHub.Head("org/repo", "other", SHA));

        assertThatThrownBy(() -> service.connect(owner, product, URL, "other", true))
                .isInstanceOf(DataIntegrityViolationException.class);
        assertThat(db.queryForObject("select count(*) from scan_sources", Integer.class)).isOne();
        assertThat(service.list(owner, product).repositories()).containsExactly(first);
        assertThat(ConnectedRepositories.requireEvidence(db, owner, product, pin.source().repositoryId())).isEqualTo(pin);
    }

    @Test
    void revocationWhileAwaitingGitHubWinsAndLaterExplicitReconnectUsesNewIds() {
        var first = connect();
        var pin = service.require(owner, product, first.id());
        when(github.resolve(any())).thenAnswer(call -> {
            assertThat(TransactionSynchronizationManager.isActualTransactionActive()).isFalse();
            db.update("update scan_sources set authorization_status='REVOKED' where id=?", first.id());
            return HEAD;
        }).thenReturn(HEAD);
        assertThatThrownBy(this::connect).isInstanceOf(ResponseStatusException.class);
        assertUnavailable(pin);
        assertThat(service.list(owner, product).repositories()).isEmpty();
        assertThat(connect().id()).isNotEqualTo(first.id());
        assertUnavailable(pin);
    }

    @Test
    void ownerOrSourceMetadataChangesInvalidateAccess() {
        var pin = service.require(owner, product, connect().id());
        db.update("update product_profiles set owner_id=?", UUID.randomUUID());
        assertUnavailable(pin);
        db.update("update product_profiles set owner_id=?", owner);
        db.update("update scan_sources set default_branch='different'");
        assertUnavailable(pin);
        assertThat(service.list(owner, product).repositories()).isEmpty();
        assertThatThrownBy(this::connect).isInstanceOf(ResponseStatusException.class);
        db.update("update scan_sources set default_branch=?,external_reference='other'", BRANCH);
        assertUnavailable(pin);
    }

    @Test
    void evidenceLookupRecomputesThePinEvenIfTheStoredKeyMatchesTheRequest() {
        var pin = service.require(owner, product, connect().id());
        var wrongId = UUID.randomUUID();
        db.update("update connected_review_repositories set evidence_id=?", wrongId);
        assertUnavailable(pin);
        assertThatThrownBy(() -> ConnectedRepositories.requireEvidence(db, owner, product, wrongId))
                .isInstanceOf(ResponseStatusException.class);
        assertThat(service.list(owner, product).repositories()).isEmpty();
    }

    @Test
    void privateConnectionKeepsItsIdentityButCannotReuseAnExpiredGrant(@org.junit.jupiter.api.io.TempDir java.nio.file.Path root)
            throws Exception {
        config.setGithubGrantDirectory(root);
        var access = config.githubAccess(owner, product);
        var file = root.resolve(access.filename("org/repo"));
        assertThatThrownBy(() -> service.connect(owner, product, URL, BRANCH, true, true)).hasMessageContaining("403");
        verifyNoInteractions(github);
        java.nio.file.Files.writeString(file, json(Map.of("owner",owner,"product",product,"repository","org/repo",
                "repositoryId","27","token","ghs_" + "x".repeat(32),
                "expiresAt",java.time.Instant.now().plusSeconds(500).toString())));
        when(github.resolve(any(),any())).thenReturn(HEAD);
        var linked = service.connect(owner, product, URL, BRANCH, true, true);
        var pin = service.require(owner,product,linked.id());
        assertThat(pin.privateRepositoryId()).isEqualTo(27);
        assertThat(pin.access(config,owner,product)).isNotNull();
        assertThatThrownBy(() -> pin.access(config,UUID.randomUUID(),product)).hasMessageContaining("403");
        assertThatThrownBy(() -> new RepositoryCheckout(pin,root,null,null)).hasMessageContaining("403");
        assertThat(json(service.list(owner,product))).doesNotContain("ghs_").contains("privateRepositories");
        assertThat(db.queryForObject("select external_reference from scan_sources where id=?",String.class,pin.sourceId()))
                .isEqualTo("produs-review-private-v1:27:" + SHA);
        java.nio.file.Files.delete(file);
        assertThat(service.list(owner,product).repositories()).containsExactly(linked);
        assertThat(service.list(owner,product).privateRepositories()).isEmpty();
        assertThatThrownBy(() -> pin.access(config,owner,product)).hasMessageContaining("403");
    }

    private ConnectedRepositories.Repository connect() {
        return service.connect(owner, product, URL, BRANCH, true);
    }

    private void assertUnavailable(ReviewRepository pin) {
        assertThatThrownBy(() -> ConnectedRepositories.require(db, owner, product, pin.sourceId()))
                .isInstanceOf(ResponseStatusException.class);
        assertThatThrownBy(() -> ConnectedRepositories.requireEvidence(db, owner, product, pin.source().repositoryId()))
                .isInstanceOf(ResponseStatusException.class);
    }
}
