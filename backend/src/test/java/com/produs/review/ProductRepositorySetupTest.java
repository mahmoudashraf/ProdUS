package com.produs.review;

import com.produs.entity.User;
import com.produs.product.ProductProfileController;
import com.produs.product.ProductProfileController.ProductProfileRequest;
import com.produs.product.ProductProfileRepository;
import com.produs.repository.UserRepository;
import com.produs.service.S3Service;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.jdbc.Sql;
import org.springframework.web.server.ResponseStatusException;

import java.util.UUID;

import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;

@SpringBootTest(properties={"spring.datasource.url=jdbc:h2:mem:setup;DB_CLOSE_DELAY=-1;DB_CLOSE_ON_EXIT=FALSE",
        "produs.journey.enabled=true","produs.journey.drafts=true","logging.level.com.produs=WARN"})
@ActiveProfiles("test")
@Sql(scripts={"/db/changelog/V041__connected_review_repositories.sql","/db/changelog/V046__review_github_links.sql",
        "/db/changelog/V048__owner_journey.sql","/db/changelog/V051__product_repository_setup.sql"},
        executionPhase=Sql.ExecutionPhase.BEFORE_TEST_CLASS)
class ProductRepositorySetupTest {
    @Autowired ProductRepositorySetup setup;
    @Autowired ProductProfileController api;
    @Autowired UserRepository users;
    @Autowired ProductProfileRepository products;
    @Autowired ReviewProperties config;
    @Autowired ConnectedRepositories repos;
    @Autowired JdbcTemplate db;
    @MockBean ConnectedGitHub github;
    @MockBean S3Service storage;
    private User owner;
    private static final String URL="https://github.com/team/studio";
    private User user(){
        return users.save(User.builder().email(UUID.randomUUID()+"@example.invalid").role(User.UserRole.PRODUCT_OWNER)
                .firstName("Test").lastName("Owner").supabaseId(UUID.randomUUID().toString()).build());
    }
    @BeforeEach void open() {
        config.setEnabled(true);
        config.setOwnerEnabled(true);
        config.setConnectedRepositories(true);
        owner=user();
        when(github.details(any(),isNull())).thenReturn(new ConnectedGitHub.Details(
                new ConnectedGitHub.Head("team/studio","release","a".repeat(40)),"Bookings","Java",""));
    }
    private ProductProfileRequest request(UUID verification, String url, UUID idea, Integer version) {
        return new ProductProfileRequest("Studio","My studio",null,null,null,url,null,verification,idea,version);
    }

    @Test void cannotSkipChangeReplayOrStealVerification(){
        UUID id=setup.begin(owner.getId()).id();
        assertThatThrownBy(()->setup.verify(owner.getId(),id,URL,null,false,false)).isInstanceOf(ResponseStatusException.class);
        verifyNoInteractions(github);
        var check=setup.verify(owner.getId(),id,URL,null,false,true);
        assertThat(check.description()).isEqualTo("Bookings");
        var request=request(check.verification(),URL,null,null);
        assertThatThrownBy(()->api.create(owner,request(null,URL,null,null))).isInstanceOf(ResponseStatusException.class);
        assertThatThrownBy(()->api.create(owner,request(check.verification(),URL+"2",null,null))).isInstanceOf(ResponseStatusException.class);
        assertThatThrownBy(()->api.create(user(),request)).isInstanceOf(ResponseStatusException.class);
        assertThat(api.list(owner)).isEmpty();
        var product=api.create(owner,request);
        assertThat(repos.list(owner.getId(),product.id()).repositories()).singleElement()
                .satisfies(r->assertThat(r.revision()).isEqualTo(check.revision()));
        assertThatThrownBy(()->api.create(owner,request)).isInstanceOf(ResponseStatusException.class);
        assertThat(api.list(owner)).hasSize(1);
    }

    @Test void setupExpiresAndSupersedesPriorSelection() {
        UUID id=setup.begin(owner.getId()).id();
        var old=setup.verify(owner.getId(),id,URL,null,false,true);
        var next=setup.verify(owner.getId(),id,URL,null,false,true);
        assertThatThrownBy(()->api.create(owner,request(old.verification(),URL,null,null))).isInstanceOf(ResponseStatusException.class);
        db.update("update product_repository_setup set expires_at=0 where id=?",id);
        assertThatThrownBy(()->api.create(owner,request(next.verification(),URL,null,null))).isInstanceOf(ResponseStatusException.class);
        assertThat(api.list(owner)).isEmpty();
        setup.clearExpired();
        assertThat(db.queryForObject("select count(*) from product_repository_setup where id=?",Integer.class,id)).isZero();
    }

    @Test void promotionIsAtomicWithJournalAndKeepsEntries() {
        UUID idea=UUID.randomUUID();
        db.update("insert into owner_journeys values(?,?,null,'idea',1,0)",idea,owner.getId());
        db.update("insert into journey_entries values(?,1,?,'test',?,'goal',?,0)",idea,UUID.randomUUID(),owner.getId(),
                "{\"goal\":\"Which studios would pay?\"}");
        var check=setup.verify(owner.getId(),setup.begin(owner.getId()).id(),URL,null,false,true);
        assertThatThrownBy(()->api.create(owner,request(check.verification(),URL,idea,0))).isInstanceOf(ResponseStatusException.class);
        assertThat(products.findByOwnerIdOrderByCreatedAtDesc(owner.getId())).isEmpty();
        assertThat(db.queryForObject("select count(*) from scan_sources where owner_id=?",Integer.class,owner.getId())).isZero();
        var product=api.create(owner,request(check.verification(),URL,idea,1));
        assertThat(db.queryForObject("select product_id from owner_journeys where id=?",UUID.class,idea)).isEqualTo(product.id());
        assertThat(db.queryForList("select kind from journey_entries where journey_id=? order by revision",String.class,idea))
                .containsExactly("goal","product");
    }
}
