package com.produs.review;

import org.junit.jupiter.api.*;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.embedded.*;
import org.springframework.jdbc.datasource.init.ResourceDatabasePopulator;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;

import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.attribute.PosixFilePermissions;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.*;

import static com.produs.review.ReviewJson.*;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;

class ReviewGitHubLinksTest {
    @TempDir Path root;
    private final UUID owner = UUID.randomUUID();
    private final UUID product = UUID.randomUUID();
    private final UUID second = UUID.randomUUID();
    private final EmbeddedDatabase database = new EmbeddedDatabaseBuilder().generateUniqueName(true)
            .setType(EmbeddedDatabaseType.H2).build();
    private final JdbcTemplate db = new JdbcTemplate(database);
    private final ReviewGitHubClient github = mock(ReviewGitHubClient.class);
    private final ReviewProperties config = new ReviewProperties();
    private final ReviewGitHubApp app = new ReviewGitHubApp(Map.of("appId",1,"slug","review","clientId","client",
            "clientSecret","test","privateKey","unusable","callback","https://example.test/github/callback",
            "encryptionKey", Base64.getEncoder().encodeToString(new byte[32])));
    private final ReviewGitHubLinks links = new ReviewGitHubLinks(db,
            new TransactionTemplate(new DataSourceTransactionManager(database)),config,app,github);
    private static final String VERIFIER = "a".repeat(43);
    private static final String CHALLENGE = Base64.getUrlEncoder().withoutPadding().encodeToString(HexFormat.of().parseHex(hash(VERIFIER)));
    private static final String CODE = "approved-code";
    private static final String REPO = "org/demo";

    @BeforeEach void setup() {
        db.execute("create table users(id uuid primary key)");
        db.execute("create table product_profiles(id uuid primary key, owner_id uuid not null)");
        db.execute("create table connected_review_repositories(source_id uuid,owner_id uuid,product_id uuid,repository_name varchar)");
        new ResourceDatabasePopulator(new ClassPathResource("db/changelog/V046__review_github_links.sql")).execute(database);
        db.update("insert into users values(?)",owner);
        db.update("insert into product_profiles values(?,?),(?,?)",product,owner,second,owner);
        config.setGithubGrantDirectory(root);
        config.setConnectedRepositories(true);
        when(github.authorize(CODE, VERIFIER)).thenReturn(tokens("first",3600));
        when(github.identity("first")).thenReturn(new ReviewGitHubClient.Identity(123,"test"));
        when(github.repositories(anyString())).thenReturn(List.of(REPO));
    }

    @AfterEach void shutdown() { database.shutdown(); }

    String tokens(String token, int remaining) {
        long now = Instant.now().getEpochSecond();
        return json(Map.of("access",token,"refresh","refresh-test","expires",now+remaining,"until",now+10000));
    }

    void link() {
        links.finish(owner,product,CODE,links.start(owner,product,CHALLENGE).state(),VERIFIER);
    }

    @Test void privateSetupBindsTheNewProductAndStillRenews() {
        new ResourceDatabasePopulator(new ClassPathResource("db/changelog/V051__product_repository_setup.sql")).execute(database);
        config.setOwnerEnabled(true);config.setEnabled(true);
        var resolver=mock(ConnectedGitHub.class);
        var pins=mock(ConnectedRepositories.class);
        var setup=new ProductRepositorySetup(db,resolver,links,pins,config);
        UUID id=setup.begin(owner).id();
        var auth=setup.start(owner,id,CHALLENGE);
        assertThatThrownBy(()->setup.finish(owner,id,CODE,auth.state(),"b".repeat(43)))
                .isInstanceOf(ResponseStatusException.class);
        setup.finish(owner,id,CODE,auth.state(),VERIFIER);
        assertThatThrownBy(()->setup.finish(owner,id,CODE,auth.state(),VERIFIER))
                .isInstanceOf(ResponseStatusException.class);
        assertThat(setup.status(owner,id).repositories()).containsExactly(REPO);
        var head=new ConnectedGitHub.Head(REPO,"main","a".repeat(40));
        when(resolver.details(any(),any())).thenReturn(new ConnectedGitHub.Details(head,"Studio","Java",""));
        var grant=new ReviewGitHubClient.Grant("ghs_"+"1".repeat(30),27,Instant.now().plusSeconds(3000));
        when(github.issue("first",REPO,null)).thenReturn(grant);
        String url="https://github.com/"+REPO;
        var checked=setup.verify(owner,id,url,null,true,true);
        verify(github).revokeGrant(grant.token);
        assertThat(config.githubAccess(owner,product).names()).isEmpty();
        var pin=new ConnectedRepositories.Repository(UUID.randomUUID(),"GITHUB",REPO,"main",head.revision(),1,27L);
        when(pins.insert(eq(owner),eq(product),eq(head),anyLong(),eq(27L))).thenReturn(pin);
        var profile=new com.produs.product.ProductProfile();
        var user=new com.produs.entity.User();
        user.setId(owner);
        profile.setId(product);profile.setOwner(user);profile.setRepositoryUrl(url);
        assertThat(setup.attach(profile,checked.verification())).isEqualTo(pin.id());
        assertThatThrownBy(()->setup.status(owner,id)).isInstanceOf(ResponseStatusException.class);
        assertThat(links.status(owner,product).login()).isEqualTo("test");
        assertThat(links.status(owner,second).login()).isNull();
        var renewed=new ReviewGitHubClient.Grant("ghs_"+"2".repeat(30),27,Instant.now().plusSeconds(3000));
        when(github.issue("first",REPO,27L)).thenReturn(renewed);
        links.renew(owner,product,REPO,27L);
        assertThat(config.githubAccess(owner,product).require(REPO,27L).token).isEqualTo(renewed.token);
    }

    @Test void callbackBindsOwnerProductAndProofAndRunsOnce() {
        var flow = links.start(owner,product,CHALLENGE);
        assertThat(flow.url()).contains("code_challenge_method=S256","scope=offline_access",CHALLENGE).doesNotContain(VERIFIER);
        assertThatThrownBy(()->links.finish(owner,second,CODE,flow.state(),VERIFIER)).isInstanceOf(ResponseStatusException.class);
        assertThatThrownBy(()->links.finish(owner,product,CODE,flow.state(),"b".repeat(43))).isInstanceOf(ResponseStatusException.class);
        assertThatThrownBy(()->links.status(UUID.randomUUID(),product)).isInstanceOf(ResponseStatusException.class);
        verifyNoInteractions(github);
        links.finish(owner,product,CODE,flow.state(),VERIFIER);
        assertThatThrownBy(()->links.finish(owner,product,CODE,flow.state(),VERIFIER)).isInstanceOf(ResponseStatusException.class);
        assertThat(links.status(owner,product).repositories()).containsExactly(REPO);
        assertThat(links.status(owner,second).login()).isNull();
        var sealed = db.queryForObject("select sealed_tokens from review_github_links",String.class);
        assertThat(sealed).doesNotContain("first","refresh-test");
        UUID key = db.queryForObject("select link_id from review_github_links",UUID.class);
        assertThatThrownBy(()->app.open(sealed,owner,second,key)).isInstanceOf(ResponseStatusException.class);
        verify(github).authorize(CODE,VERIFIER);
    }

    @Test void expiredAndCancelledAttemptsNeverLink() {
        var start = links.start(owner,product,CHALLENGE);
        db.update("update review_github_attempts set expires_at=0");
        assertThatThrownBy(()->links.finish(owner,product,CODE,start.state(),VERIFIER)).isInstanceOf(ResponseStatusException.class);
        var cancelled = links.start(owner,product,CHALLENGE);
        when(github.identity("first")).thenAnswer(call -> {
            links.disconnect(owner,product);
            return new ReviewGitHubClient.Identity(123,"test");
        });
        assertThatThrownBy(()->links.finish(owner,product,CODE,cancelled.state(),VERIFIER)).isInstanceOf(ResponseStatusException.class);
        assertThat(links.status(owner,product).login()).isNull();
        verify(github).revokeUser("first");
    }

    @Test void concurrentExpiryRotatesUserTokenOnlyOnce() throws Exception {
        when(github.authorize(CODE,VERIFIER)).thenReturn(tokens("first",-10));
        when(github.refresh("refresh-test")).thenReturn(tokens("second",3600));
        link();
        try (var pool = Executors.newFixedThreadPool(2)) {
            var first = pool.submit(()->links.status(owner,product));
            var next = pool.submit(()->links.status(owner,product));
            assertThat(first.get(5,TimeUnit.SECONDS)).isEqualTo(next.get(5,TimeUnit.SECONDS));
        }
        verify(github).refresh("refresh-test");
        verify(github,times(2)).repositories("second");
    }

    @Test void privateChatCannotRenewAgainstAReplacementLink() {
        link();
        var pin = new ReviewRepository(UUID.randomUUID(),"GITHUB",REPO,"main","a".repeat(40),27L);
        var key = links.requireLink(owner,product);
        assertThatThrownBy(()->links.preparePrivate(owner,product,pin,UUID.randomUUID())).isInstanceOf(ResponseStatusException.class);
        verify(github,never()).issue(any(),any(),any());
        when(github.issue("first",REPO,27L)).thenReturn(new ReviewGitHubClient.Grant("ghs_"+"1".repeat(30),27,
                Instant.now().plusSeconds(3000)));
        links.preparePrivate(owner,product,pin,key);
        assertThat(config.githubAccess(owner,product).require(REPO,27L).repositoryId).isEqualTo(27L);
    }

    @Test void renewRotateAndDisconnectAreScopedToOneProduct() throws Exception {
        link();
        String one = "ghs_"+"1".repeat(30);
        String two = "ghs_"+"2".repeat(30);
        var expires = Instant.now().plusSeconds(3000);
        when(github.issue("first",REPO,27L)).thenReturn(new ReviewGitHubClient.Grant(one,27,expires),
                new ReviewGitHubClient.Grant(two,27,expires));
        var files = config.githubAccess(owner,product);
        assertThatThrownBy(()->links.renew(owner,second,REPO,27L)).isInstanceOf(ResponseStatusException.class);
        links.renew(owner,product,REPO,27L);
        assertThat(files.require(REPO,27L).token).isEqualTo(one);
        var path = root.resolve(files.filename(REPO));
        assertThat(Files.getPosixFilePermissions(path)).isEqualTo(PosixFilePermissions.fromString("rw-r-----"));
        assertThat(Files.readString(path)).doesNotContain("first","refresh-test");
        links.renew(owner,product,REPO,27L);
        verify(github).revokeGrant(one);
        assertThat(files.require(REPO,27L).token).isEqualTo(two);
        when(github.revokeUser("first")).thenReturn(true);
        assertThat(links.disconnect(owner,product)).isTrue();
        assertThat(path).doesNotExist();
        verify(github).revokeGrant(two);
        verify(github).revokeUser("first");
        assertThatThrownBy(()->links.renew(owner,product,REPO,27L)).isInstanceOf(ResponseStatusException.class);
        assertThat(links.status(owner,product).login()).isNull();
    }

    @Test void explicitCommitRefreshRotatesUserAndWorkerAccess() {
        link();
        db.update("insert into connected_review_repositories values(?,?,?,?)",UUID.randomUUID(),owner,product,REPO);
        when(github.refresh("refresh-test")).thenReturn(tokens("second",3600));
        var grant = new ReviewGitHubClient.Grant("ghs_"+"3".repeat(30),27,Instant.now().plusSeconds(3000));
        when(github.issue("second",REPO,null)).thenReturn(grant);
        links.renew(owner,product,REPO,null);
        assertThat(config.githubAccess(owner,product).require(REPO,27L).token).isEqualTo(grant.token);
        links.status(owner,product);
        verify(github).repositories("second");
    }

    @Test void lostPermissionRemovesWorkerAccess() {
        link();
        var grant = new ReviewGitHubClient.Grant("ghs_"+"3".repeat(30),27,Instant.now().plusSeconds(3000));
        when(github.issue("first",REPO,27L)).thenReturn(grant).thenThrow(denied());
        links.renew(owner,product,REPO,27L);
        assertThatThrownBy(()->links.renew(owner,product,REPO,27L)).isInstanceOf(ResponseStatusException.class);
        verify(github).revokeGrant(grant.token);
        assertThat(config.githubAccess(owner,product).names()).isEmpty();
    }
}
