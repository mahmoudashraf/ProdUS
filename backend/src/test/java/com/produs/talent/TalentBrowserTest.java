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
        catalog.seedCoreCatalog();
        var run=new ProcessBuilder("node","scripts/persistent-journey.cjs",String.valueOf(port))
                .directory(new File("../frontend")).inheritIO();
        for(var role:List.of(User.UserRole.PRODUCT_OWNER,User.UserRole.SPECIALIST,User.UserRole.ADMIN)){
            String token=(String)login.quickLogin(role).get("token");
            var user=login.getAuthenticatedUser(token);
            run.environment().put(role.name(),json.writeValueAsString(Map.of("token",token,"id",user.getId(),"user",
                    Map.of("role",role,"email",user.getEmail(),"firstName","Local","lastName","Reviewer"))));
            if(role==User.UserRole.SPECIALIST)
                db.update("insert into talent_enrollment values(?,?,current_timestamp)",user.getId(),"local-only");
            if(role==User.UserRole.PRODUCT_OWNER){
                var product=new ProductProfile();
                product.setOwner(user);
                product.setName("Relay Reports");
                product.setTechStack("PostgreSQL, Spring");
                products.saveAndFlush(product);
                run.environment().put("TALENT_PRODUCT",product.getId().toString());
            }
        }
        var child=run.start();
        try{
            assertThat(child.waitFor(340,TimeUnit.SECONDS)).isTrue();
            assertThat(child.exitValue()).isZero();
            assertThat(db.queryForObject("select count(*) from talent_requests where state='ACCEPTED'",Integer.class)).isEqualTo(1);
            assertThat(db.queryForObject("select count(*) from workspace_participants where role<>'OWNER'",Integer.class)).isZero();
        }finally{if(child.isAlive())child.destroyForcibly();}
    }
}
