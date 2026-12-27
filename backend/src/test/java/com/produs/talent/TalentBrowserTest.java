package com.produs.talent;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.produs.catalog.CatalogCoreSeedService;
import com.produs.entity.User;
import com.produs.product.*;
import com.produs.service.*;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfSystemProperty;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import java.io.File;
import java.util.*;
import java.util.concurrent.TimeUnit;
import static org.assertj.core.api.Assertions.*;

@EnabledIfSystemProperty(named="produs.local.talent",matches="true")
@SpringBootTest(webEnvironment=SpringBootTest.WebEnvironment.RANDOM_PORT, properties={
    "server.address=127.0.0.1","app.mock-auth.allowed-profiles=test","app.scanner.worker-enabled=false",
    "spring.datasource.url=jdbc:postgresql://127.0.0.1:${produs.test.port:55643}/${produs.test.db}",
    "spring.datasource.username=produs_local","spring.datasource.driver-class-name=org.postgresql.Driver",
    "spring.jpa.hibernate.ddl-auto=validate","spring.jpa.properties.hibernate.dialect=org.hibernate.dialect.PostgreSQLDialect",
    "spring.liquibase.enabled=true","spring.liquibase.change-log=classpath:db/changelog/db.changelog-master.yaml"})
@ActiveProfiles("test")
class TalentBrowserTest {
    @LocalServerPort int port;
    @Autowired MockUserService login;
    @Autowired JdbcTemplate db;
    @Autowired ObjectMapper json;
    @Autowired ProductProfileRepository products;
    @Autowired CatalogCoreSeedService catalog;
    @MockBean S3Service storage;

    @Test void flow() throws Exception {
        boolean shared = Boolean.getBoolean("produs.local.contributions");
        boolean roles = Boolean.getBoolean("produs.local.teams");
        boolean commercial = Boolean.getBoolean("produs.local.coverage");
        boolean knowledge = Boolean.getBoolean("produs.local.knowledge");
        if(knowledge)assertThat(shared).isTrue();
        catalog.seedCoreCatalog();
        var run=new ProcessBuilder("node","scripts/persistent-journey.cjs",String.valueOf(port))
                .directory(new File("../frontend")).inheritIO();
        for(var role:List.of(User.UserRole.PRODUCT_OWNER,User.UserRole.SPECIALIST,User.UserRole.ADMIN,User.UserRole.ADVISOR)){
            String token=(String)login.quickLogin(role).get("token");
            var user=login.getAuthenticatedUser(token);
            run.environment().put(role.name(),json.writeValueAsString(Map.of("token",token,"id",user.getId(),"user",
                    Map.of("role",role,"email",user.getEmail(),"firstName","Local","lastName","Reviewer"))));
            if(role==User.UserRole.SPECIALIST || ((roles || shared || commercial) && role==User.UserRole.ADVISOR)
                    || (knowledge && role==User.UserRole.PRODUCT_OWNER))
                db.update("insert into talent_enrollment values(?,?,current_timestamp)",user.getId(),"local-only-"+role);
            if(role==User.UserRole.PRODUCT_OWNER){
                var product=new ProductProfile();
                product.setOwner(user);
                product.setName("Relay Reports");
                product.setTechStack("PostgreSQL, Spring");
                if(knowledge)run.environment().put("LOCAL_KNOWLEDGE","true");
                if(commercial)run.environment().put("LOCAL_COVERAGE","true");
                products.saveAndFlush(product);
                run.environment().put(roles ? "PEER_TEAMS_PRODUCT" : shared ? "SHARED_MILESTONE_PRODUCT" : "TALENT_PRODUCT",product.getId().toString());
            }
        }
        var child=run.start();
        try{
            assertThat(child.waitFor(knowledge?520:340,TimeUnit.SECONDS)).isTrue();
            assertThat(child.exitValue()).isZero();
            if(commercial) {
                assertThat(db.queryForObject("select count(*) from talent_requests where state='ACCEPTED'",Integer.class)).isOne();
                assertThat(db.queryForObject("select count(*) from quote_roles where agreed and evidence is not null",Integer.class)).isOne();
                assertThat(db.queryForObject("select count(*) from talent_activity where action='ASSIGN'",Integer.class)).isOne();
            } else if(roles) {
                assertThat(db.queryForObject("select count(*) from peer_openings where state='FILLED'",Integer.class)).isEqualTo(1);
                assertThat(db.queryForObject("select count(*) from team_members where active and roster_only",Integer.class)).isEqualTo(1);
                assertThat(db.queryForObject("select count(*) from peer_messages",Integer.class)).isEqualTo(3);
                assertThat(db.queryForObject("select count(*) from peer_applications where practice='COMPLETED' and state='JOINED'",Integer.class)).isEqualTo(1);
            } else if(shared) {
                if(knowledge){
                    assertThat(db.queryForObject("select count(*) from knowledge_posts where state='PUBLISHED'",Integer.class)).isEqualTo(3);
                    assertThat(db.queryForObject("select count(*) from knowledge_credits where approved",Integer.class)).isEqualTo(4);
                    assertThat(db.queryForObject("select count(*) from milestone_checklists where revision=3",Integer.class)).isEqualTo(1);
                    assertThat(db.queryForObject("select count(*) from peer_openings where state='FILLED'",Integer.class)).isEqualTo(1);
                }
                assertThat(db.queryForObject("select count(*) from milestone_handoffs where state='ACCEPTED'",Integer.class)).isEqualTo(1);
                assertThat(db.queryForObject("select count(*) from handoff_events where action='ACCEPT'",Integer.class)).isEqualTo(1);
                assertThat(db.queryForObject("select count(distinct expert_id) from milestone_contributions where state='VERIFIED'",Integer.class)).isEqualTo(2);
                assertThat(db.queryForObject("select count(distinct milestone_id) from milestone_contributions",Integer.class)).isEqualTo(1);
                assertThat(db.queryForObject("select count(*) from contribution_events where action='SUBMIT'",Integer.class)).isEqualTo(3);
            } else {
                assertThat(db.queryForObject("select count(*) from talent_requests where state='ACCEPTED'",Integer.class)).isEqualTo(1);
                assertThat(db.queryForObject("""
                        select count(*) from release_opportunities o join talent_requests r on o.request_id=r.id
                        where o.state='SENT' and r.state='SENT' and r.workspace_id is null
                        """,Integer.class)).isEqualTo(1);
            }
            assertThat(db.queryForObject("select count(*) from workspace_participants where role<>'OWNER'",Integer.class)).isZero();
        }finally{if(child.isAlive())child.destroyForcibly();}
    }
}
