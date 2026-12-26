package com.produs.talent;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.produs.ai.LoomAIIntegrationService;
import com.produs.catalog.*;
import com.produs.entity.User;
import com.produs.product.*;
import com.produs.repository.UserRepository;
import com.produs.service.S3Service;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.jdbc.Sql;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.*;
import java.util.*;
import static com.produs.talent.TalentApplications.*;
import static com.produs.talent.TalentMatching.*;
import static com.produs.talent.TalentRequests.*;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;

@SpringBootTest(properties={"spring.datasource.url=jdbc:h2:mem:talent;DB_CLOSE_DELAY=-1;DB_CLOSE_ON_EXIT=FALSE",
        "produs.talent.assistance=true"})
@ActiveProfiles("test")
@Sql(scripts={"/db/changelog/V061__expert_network.sql","/db/changelog/V062__talent_finding_fix.sql",
        "/db/changelog/V063__talent_activity.sql"},executionPhase=Sql.ExecutionPhase.BEFORE_TEST_CLASS)
@WithMockUser(roles="ADMIN")
@Transactional
class TalentTest {
    @MockBean S3Service storage;
    @MockBean LoomAIIntegrationService ai;
    @Autowired ObjectMapper json;
    @Autowired TalentPolicy policy;
    @Autowired TalentApplications applications;
    @Autowired TalentMatching matching;
    @Autowired TalentRequests requests;
    @Autowired UserRepository users;
    @Autowired ProductProfileRepository products;
    @Autowired CatalogCoreSeedService seed;
    @Autowired ServiceModuleRepository modules;

    User admin, owner, lead;
    UUID product;
    List<UUID> services;
    final LocalDate today=LocalDate.now();

    User newUser(User.UserRole role) {
        return users.saveAndFlush(User.builder().email(UUID.randomUUID()+"@example.invalid").role(role)
                .firstName("Local").lastName("Reviewer").supabaseId(UUID.randomUUID().toString()).build());
    }

    @BeforeEach void setup(){
        seed.seedCoreCatalog();
        services=modules.findByActiveTrueAndVisibleTrueOrderBySortOrderAscNameAsc()
                .stream().limit(2).map(ServiceModule::getId).toList();
        owner=newUser(User.UserRole.PRODUCT_OWNER);
        lead=newUser(User.UserRole.PRODUCT_OWNER);
        admin=newUser(User.UserRole.ADMIN);
        var p=new ProductProfile();
        p.setOwner(owner);
        p.setName("Reports");
        product=products.saveAndFlush(p).getId();
        policy.db.update("insert into talent_enrollment values(?,?,current_timestamp)",lead.getId(),UUID.randomUUID().toString());
    }

    Application application(boolean team,long revision){
        return new Application(null,team,team?"Data team":"Analyst","Fast reports","PostgreSQL, Spring",
                "https://example.org/portfolio","Delivered reports",1,today,today.plusMonths(1),"GBP",20000,
                services,true,revision,true);
    }
    Need need(){
        return new Need(product,services,"Faster reports","Measure time","PostgreSQL, Java",
                today.plusWeeks(2),30000,"GBP",null);
    }
    UUID approve(boolean team){
        var app=applications.save(lead,application(team,0));
        applications.decide(admin,app.id(),new Decision(1,"VERIFY","References checked"));
        return app.id();
    }

    @Test void signInRequiresRecentOauthAndTheSameLinkedInSubject() {
        var time=Instant.now();
        var proof=json.createObjectNode().put("sub","example");
        var auth=json.createObjectNode().put("id",lead.getSupabaseId()).put("last_sign_in_at",time.toString());
        var identities=auth.putArray("identities");
        identities.addObject().put("provider","linkedin_oidc").put("last_sign_in_at",time.toString()).set("identity_data",proof);
        var methods=json.createArrayNode();
        var method=methods.addObject().put("method","oauth").put("timestamp",time.getEpochSecond());
        assertThat(LinkedInEnrollment.subject(lead,methods,auth,proof,time)).isEqualTo("example");
        assertThatThrownBy(()->LinkedInEnrollment.subject(lead,methods,auth,proof,time.plusSeconds(601)))
                .isInstanceOf(ResponseStatusException.class);
        assertThatThrownBy(()->LinkedInEnrollment.subject(lead,methods,auth,json.createObjectNode().put("sub","other"),time))
                .isInstanceOf(ResponseStatusException.class);
        method.put("method","password");
        assertThatThrownBy(()->LinkedInEnrollment.subject(lead,methods,auth,proof,time)).isInstanceOf(ResponseStatusException.class);
        method.put("method","oauth");
        identities.addObject().put("provider","github").put("last_sign_in_at",time.toString());
        assertThatThrownBy(()->LinkedInEnrollment.subject(lead,methods,auth,proof,time)).isInstanceOf(ResponseStatusException.class);
    }

    @Test void invitationIsNotEnrollmentOrApproval(){
        applications.invite(admin,new Invite(owner.getEmail()));
        assertThat(applications.me(owner).getBody().invited()).isTrue();
        assertThatThrownBy(()->applications.save(owner,application(false,0))).isInstanceOf(ResponseStatusException.class);
    }

    @Test void cannotApproveOneself(){
        var candidate=applications.save(lead,application(false,0));
        assertThatThrownBy(()->applications.decide(lead,candidate.id(),new Decision(1,"VERIFY","Trust me")))
                .isInstanceOf(ResponseStatusException.class);
    }

    @Test void changesAndResubmissionNeverImplyApproval(){
        var candidate=applications.save(lead,application(false,0));
        applications.decide(admin,candidate.id(),new Decision(1,"CHANGES","Clarify your scope"));
        assertThat(applications.save(lead,application(false,2)).state()).isEqualTo("SUBMITTED");
        applications.pool(admin,new Toggle(false,0));
        assertThat(matching.match(owner,need())).isEmpty();
    }

    @Test void poolAndLeadControlsApplyToBothKindsOfProvider(){
        var solo=approve(false);
        var team=approve(true);
        assertThat(matching.match(owner,need())).isEmpty();
        applications.pool(admin,new Toggle(false,0));
        var matches=matching.match(owner,need());
        assertThat(matches).extracting(Match::id).containsExactly(team,solo);
        assertThat(matches.getFirst().gaps()).anyMatch(g->g.contains("java"));
        applications.decide(admin,team,new Decision(2,"ADD",null));
        applications.pool(admin,new Toggle(true,1));
        assertThat(matching.match(owner,need())).extracting(Match::id).containsExactly(team);
        applications.decide(admin,solo,new Decision(2,"PAUSE","Unavailable"));
        assertThat(matching.match(owner,need())).isEmpty();
        assertThat(lead.getRole()).isEqualTo(User.UserRole.PRODUCT_OWNER);
    }

    UUID quote(){
        var solo=approve(false);
        applications.decide(admin,solo,new Decision(2,"ADD",null));
        var request=requests.send(owner,new Contact(UUID.randomUUID(),solo,3,need()));
        assertThat(requests.list(admin)).isEmpty();
        assertThat(requests.list(lead).getFirst().product()).isNull();
        requests.act(lead,request,new Action("QUOTE",1,"Tune reports",24000,today.plusDays(2),null,null,null,null));
        return request;
    }

    @Test void revokedQuoteCannotBeAssigned(){
        var request=quote();
        var id=policy.listedIds().iterator().next();
        applications.decide(admin,id,new Decision(3,"REVOKE","Withdrawn"));
        assertThat(requests.list(owner).getFirst().available()).isFalse();
        assertThatThrownBy(()->requests.act(owner,request,new Action("ASSIGN",2,null,null,null,null,"Test",null,null)))
                .isInstanceOf(ResponseStatusException.class);
    }

    @Test void otherOwnerCannotAccept(){
        var request=quote();
        assertThatThrownBy(()->requests.act(newUser(User.UserRole.PRODUCT_OWNER),request,
                new Action("ASSIGN",2,null,null,null,null,"Private",null,null))).isInstanceOf(ResponseStatusException.class);
    }

    @Test void acceptedWorkSurvivesOptOutAndRevisions(){
        var request=quote();
        var id=policy.listedIds().iterator().next();
        requests.act(owner,request,new Action("ASSIGN",2,null,null,null,null,"Reports",null,null));
        assertThat(policy.eligible(id)).isFalse();
        applications.visibility(lead,id,new Toggle(false,3));
        requests.act(lead,request,new Action("DELIVER",3,null,null,null,null,null,"Plan",null));
        requests.act(owner,request,new Action("REVISE",4,null,null,null,null,null,null,"Add timing"));
        requests.act(lead,request,new Action("DELIVER",5,null,null,null,null,null,"Before and after timing",null));
        requests.act(owner,request,new Action("ACCEPT",6,null,null,null,null,null,null,"Checked timings"));
        assertThat(requests.list(lead).getFirst().state()).isEqualTo("ACCEPTED");
        var log=requests.activity(lead,request);
        assertThat(log).extracting(TalentRequests.Activity::action)
                .containsExactly("ACCEPT","DELIVER","REVISE","DELIVER","ASSIGN","QUOTE","SEND");
        assertThat(log.get(3).detail()).isEqualTo("Plan");
        assertThat(requests.activity(owner,request)).isEqualTo(log);
        assertThatThrownBy(()->requests.activity(admin,request)).isInstanceOf(ResponseStatusException.class);
        assertThat(applications.me(lead).getBody().applications().getFirst().completed()).isOne();
        assertThat(policy.listedIds()).isEmpty();
    }

    @Test void modelCanSelectOnlyBuiltInQuestions(){
        var r=mock(LoomAIIntegrationService.AssistantQueryResponse.class);
        when(ai.queryOnce(eq(owner),any())).thenReturn(r);
        when(r.success()).thenReturn(true);
        when(r.answer()).thenReturn("[\"unapproved name\"]");
        assertThat(matching.advice(owner,need()).assisted()).isFalse();
        when(r.answer()).thenReturn("[\"budget\",\"proof\"]");
        var advice=matching.advice(owner,need());
        assertThat(advice.assisted()).isTrue();
        assertThat(advice.questions()).containsExactly(QUESTIONS.get("budget"),QUESTIONS.get("proof"));
        assertThat(policy.listedIds()).isEmpty();
    }
}
