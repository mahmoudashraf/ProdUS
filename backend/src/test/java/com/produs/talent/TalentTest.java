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
        "/db/changelog/V063__talent_activity.sql","/db/changelog/V066__milestone_contributions.sql",
        "/db/changelog/V067__peer_teams.sql","/db/changelog/V068__milestone_handoffs.sql",
        "/db/changelog/V069__peer_knowledge.sql","/db/changelog/V070__release_opportunities.sql",
        "/db/changelog/V071__team_coverage.sql"},
        executionPhase=Sql.ExecutionPhase.BEFORE_TEST_CLASS)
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
    @Autowired jakarta.persistence.EntityManager em;
    @Autowired Contributions contributions;
    @Autowired MilestoneHandoffs handoffs;
    @Autowired PeerTeams peers;
    @Autowired Knowledge knowledge;
    @Autowired Opportunities opportunities;
    @Autowired TeamCoverage coverage;
    @Autowired com.produs.teams.TeamMemberRepository roster;
    @Autowired com.produs.teams.TeamController teams;
    @Autowired com.produs.workspace.WorkspaceController spaces;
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

    UUID milestone() {
        var workspace = spaces.create(owner,new com.produs.workspace.WorkspaceController.WorkspaceRequest(
                null,product,"Release",null));
        var milestone = spaces.createMilestone(owner,workspace.id(),new com.produs.workspace.WorkspaceController.MilestoneRequest(
                "Report release","Private context",today.plusDays(10),null));
        em.flush();
        return milestone.id();
    }

    UUID invite(UUID milestone,UUID profile) {
        var invitation = new Contributions.Invite(UUID.randomUUID(),profile,3,"Report release",
                "Time the report","Compare the same dataset");
        contributions.invite(owner,milestone,invitation);
        return invitation.id();
    }

    void act(User actor,UUID id,long revision,String action,String note) {
        contributions.decide(actor,id,new Contributions.Decision(revision,action,note));
    }

    UUID contributor() {
        var profile=approve(false);
        applications.decide(admin,profile,new Decision(2,"ADD",null));
        return profile;
    }

    @Test void contributionScopeAndDecisionHistory() throws Exception {
        UUID profile=contributor(), milestone=milestone(), id=invite(milestone,profile);
        var outsider=newUser(User.UserRole.PRODUCT_OWNER);
        assertThat(contributions.mine(outsider).getBody()).isEmpty();
        assertThatThrownBy(()->contributions.board(lead,milestone)).isInstanceOf(ResponseStatusException.class);
        assertThatThrownBy(()->invite(milestone,profile)).isInstanceOf(ResponseStatusException.class);
        assertThatThrownBy(()->act(outsider,id,1,"ACCEPT",null)).isInstanceOf(ResponseStatusException.class);
        assertThatThrownBy(()->act(lead,id,1,"SUBMIT","early")).isInstanceOf(ResponseStatusException.class);
        act(lead,id,1,"ACCEPT",null);
        assertThatThrownBy(()->act(lead,id,1,"ACCEPT",null)).isInstanceOf(ResponseStatusException.class);
        assertThatThrownBy(()->act(lead,id,2,"SUBMIT"," ")).isInstanceOf(ResponseStatusException.class);
        assertThatThrownBy(()->act(owner,id,2,"SUBMIT","forged")).isInstanceOf(ResponseStatusException.class);
        act(lead,id,2,"SUBMIT","first run");
        assertThatThrownBy(()->act(lead,id,3,"VERIFY","self")).isInstanceOf(ResponseStatusException.class);
        assertThatThrownBy(()->act(outsider,id,3,"VERIFY","other")).isInstanceOf(ResponseStatusException.class);
        act(owner,id,3,"REVISE","Add baseline");
        act(lead,id,4,"SUBMIT","second run");
        assertThatThrownBy(()->act(owner,id,3,"VERIFY","stale")).isInstanceOf(ResponseStatusException.class);
        act(owner,id,5,"VERIFY","Repeated both runs");
        assertThatThrownBy(()->act(owner,id,6,"REVISE","late")).isInstanceOf(ResponseStatusException.class);
        var item = contributions.board(owner,milestone).getBody().items().getFirst();
        assertThat(item.state()).isEqualTo("VERIFIED");
        assertThat(item.events()).extracting(Contributions.Event::note)
                .containsExactly(null,null,"first run","Add baseline","second run","Repeated both runs");
        assertThat(json.writeValueAsString(contributions.mine(lead).getBody()))
                .doesNotContain("Private context",owner.getEmail(),product.toString(),milestone.toString());
        assertThat(policy.eligible(profile)).isTrue();
    }

    @Test void sharedCapacityAndRevocation() {
        UUID profile=contributor(), first=invite(milestone(),profile), second=invite(milestone(),profile);
        act(lead,first,1,"ACCEPT",null);
        assertThat(policy.eligible(profile)).isFalse();
        assertThatThrownBy(()->act(lead,second,1,"ACCEPT",null)).isInstanceOf(ResponseStatusException.class);
        act(owner,first,2,"REMOVE",null);
        assertThat(contributions.mine(lead).getBody()).extracting(Contributions.Item::id).containsExactly(second);
        assertThatThrownBy(()->act(lead,first,3,"SUBMIT","late")).isInstanceOf(ResponseStatusException.class);
        act(lead,second,1,"ACCEPT",null);
        act(lead,second,2,"WITHDRAW",null);
        assertThat(policy.eligible(profile)).isTrue();
        assertThat(contributions.mine(lead).getBody()).isEmpty();
    }

    @Test void invitationDoesNotOverrideVettingOrConsent() {
        UUID profile=contributor(), milestone=milestone(), id=invite(milestone,profile);
        applications.decide(admin,profile,new Decision(3,"PAUSE","Pause invitations"));
        assertThatThrownBy(()->act(lead,id,1,"ACCEPT",null)).isInstanceOf(ResponseStatusException.class);
        act(lead,id,1,"DECLINE",null);
        assertThat(contributions.board(owner,milestone).getBody().experts()).isEmpty();
        assertThatThrownBy(()->invite(milestone,profile)).isInstanceOf(ResponseStatusException.class);
    }

    private record Joint(UUID milestone,UUID id,UUID first,UUID second,User reviewer) {}

    Joint joint() {
        UUID milestone=milestone(), first=invite(milestone,contributor());
        var person=newUser(User.UserRole.PRODUCT_OWNER);
        policy.db.update("insert into talent_enrollment values(?,?,current_timestamp)",person.getId(),UUID.randomUUID().toString());
        var profile=applications.save(person,application(false,0));
        applications.decide(admin,profile.id(),new Decision(1,"VERIFY","Approved"));
        applications.decide(admin,profile.id(),new Decision(2,"ADD",null));
        UUID second=invite(milestone,profile.id()), id=UUID.randomUUID();
        var draft=new MilestoneHandoffs.Plan(id,first,second,"Repeat the comparison");
        act(lead,first,1,"ACCEPT",null);
        assertThatThrownBy(()->handoffs.propose(owner,milestone,draft)).isInstanceOf(ResponseStatusException.class);
        act(person,second,1,"ACCEPT",null);
        assertThatThrownBy(()->handoffs.propose(lead,milestone,draft)).isInstanceOf(ResponseStatusException.class);
        handoffs.propose(owner,milestone,draft);
        assertThatThrownBy(()->handoffs.propose(owner,milestone,draft)).isInstanceOf(ResponseStatusException.class);
        return new Joint(milestone,id,first,second,person);
    }

    void reply(User actor,Joint pair,long revision,String action,String note) {
        handoffs.update(actor,pair.id,new MilestoneHandoffs.Change(revision,action,note));
    }

    @Test void twoConsentsSeparateEvidenceAndSingleDelivery() throws Exception {
        var pair=joint();
        var other=pair.reviewer;
        reply(lead,pair,1,"JOIN",null);
        assertThat(handoffs.forTask(lead,pair.first).getBody().getFirst().reviewer()).isNull();
        assertThat(handoffs.forTask(other,pair.first).getBody()).isEmpty();
        assertThatThrownBy(()->reply(lead,pair,2,"MESSAGE","early")).isInstanceOf(ResponseStatusException.class);
        assertThatThrownBy(()->reply(admin,pair,2,"JOIN",null)).isInstanceOf(ResponseStatusException.class);
        reply(other,pair,2,"JOIN",null);
        reply(owner,pair,3,"MESSAGE","Use a synthetic sample");
        assertThatThrownBy(()->reply(other,pair,4,"PASS","wrong")).isInstanceOf(ResponseStatusException.class);
        reply(lead,pair,4,"PASS","Compare three runs");
        reply(other,pair,5,"REVISE","Use five runs");
        reply(lead,pair,6,"PASS","Five runs");
        reply(other,pair,7,"CHECK","Checked all five");
        assertThatThrownBy(()->reply(lead,pair,8,"DELIVER","early")).isInstanceOf(ResponseStatusException.class);
        act(other,pair.second,2,"SUBMIT","Private data");
        act(lead,pair.first,2,"SUBMIT","Personal timing");
        assertThatThrownBy(()->act(owner,pair.first,3,"VERIFY","early")).isInstanceOf(ResponseStatusException.class);
        assertThatThrownBy(()->reply(other,pair,8,"DELIVER","wrong")).isInstanceOf(ResponseStatusException.class);
        reply(lead,pair,8,"DELIVER","Joint summary");
        assertThat(json.writeValueAsString(handoffs.forTask(lead,pair.first).getBody()))
                .contains("Joint summary").doesNotContain("Private data",pair.second.toString(),other.getEmail(),product.toString());
        act(owner,pair.second,3,"REVISE","Private feedback");
        act(other,pair.second,4,"SUBMIT","Revised data");
        assertThatThrownBy(()->reply(owner,pair,9,"ACCEPT",null)).isInstanceOf(ResponseStatusException.class);
        reply(lead,pair,10,"PASS","Updated");
        reply(other,pair,11,"CHECK","Agreed");
        reply(lead,pair,12,"DELIVER","Updated results");
        reply(owner,pair,13,"ACCEPT",null);
        assertThatThrownBy(()->reply(owner,pair,13,"ACCEPT",null)).isInstanceOf(ResponseStatusException.class);
        assertThat(handoffs.history(owner,pair.milestone).getBody().getFirst().events()).hasSize(14);
        assertThat(handoffs.forTask(lead,pair.first).getBody()).isEmpty();
        act(owner,pair.first,3,"VERIFY","Verified");
        act(owner,pair.second,5,"VERIFY","Retested");
    }

    @Test void withdrawingClosesThePrivateThreadWithoutLosingHistory() {
        var pair=joint();
        reply(lead,pair,1,"JOIN",null);
        reply(pair.reviewer,pair,2,"JOIN",null);
        reply(lead,pair,3,"PASS","Sample");
        act(pair.reviewer,pair.second,2,"WITHDRAW",null);
        assertThat(handoffs.forTask(lead,pair.first).getBody()).isEmpty();
        assertThat(handoffs.forTask(pair.reviewer,pair.second).getBody()).isEmpty();
        assertThatThrownBy(()->reply(lead,pair,5,"MESSAGE","late")).isInstanceOf(ResponseStatusException.class);
        assertThat(handoffs.history(owner,pair.milestone).getBody().getFirst().state()).isEqualTo("CLOSED");
        act(lead,pair.first,2,"SUBMIT","Independent evidence");
        act(owner,pair.first,3,"VERIFY","OK");
    }

    Knowledge.Text sample(String title) {
        return new Knowledge.Text(title,"A sample export is short","Compare row filters","Exclude refunds",
                "Count all rows\nFilter paid rows");
    }

    @Test void exampleApprovalIsForOneVersionAndOneAudienceOnly() throws Exception {
        var pair=joint();
        var other=pair.reviewer;
        var reader=teammate();
        for(var person:List.of(lead,other,reader))
            peers.preferences(person,new PeerTeams.Preference(true,false,0,3));
        var id=UUID.randomUUID();
        var draft=new Knowledge.Draft(id,0,services.getFirst(),"EXAMPLE","PEERS",sample("Sample lesson"),null,null,pair.id);
        assertThatThrownBy(()->knowledge.save(owner,draft)).isInstanceOf(ResponseStatusException.class);
        reply(lead,pair,1,"JOIN",null);
        reply(other,pair,2,"JOIN",null);
        reply(lead,pair,3,"PASS","Internal handoff");
        reply(other,pair,4,"CHECK","Private peer result");
        act(lead,pair.first,2,"SUBMIT","Personal timing");
        act(other,pair.second,2,"SUBMIT","Private rows");
        reply(lead,pair,5,"DELIVER","Secret summary");
        reply(owner,pair,6,"ACCEPT",null);
        act(owner,pair.first,3,"VERIFY","Owner tested");
        act(owner,pair.second,3,"VERIFY","Owner checked");
        assertThatThrownBy(()->knowledge.save(reader,draft)).isInstanceOf(ResponseStatusException.class);
        knowledge.save(owner,draft);
        assertThat(knowledge.library(lead).getBody().posts()).isEmpty();
        knowledge.decide(owner,id,new Knowledge.Decision(1,"SUBMIT",null));
        assertThat(knowledge.library(reader).getBody().posts()).isEmpty();
        assertThatThrownBy(()->knowledge.decide(reader,id,new Knowledge.Decision(2,"APPROVE",null))).isInstanceOf(ResponseStatusException.class);
        knowledge.decide(lead,id,new Knowledge.Decision(2,"APPROVE",null));
        assertThatThrownBy(()->knowledge.moderate(admin,id,new Knowledge.Decision(3,"PUBLISH",null))).isInstanceOf(ResponseStatusException.class);
        knowledge.decide(other,id,new Knowledge.Decision(3,"DECLINE",null));
        assertThatThrownBy(()->knowledge.decide(owner,id,new Knowledge.Decision(4,"APPEAL","Ignore consent"))).isInstanceOf(ResponseStatusException.class);
        knowledge.save(owner,new Knowledge.Draft(id,4,services.getFirst(),"EXAMPLE","PEERS",sample("Revised lesson"),null,null,pair.id));
        knowledge.decide(owner,id,new Knowledge.Decision(5,"SUBMIT",null));
        assertThat(knowledge.library(lead).getBody().posts().getFirst().approved()).isFalse();
        assertThatThrownBy(()->knowledge.decide(lead,id,new Knowledge.Decision(2,"APPROVE",null))).isInstanceOf(ResponseStatusException.class);
        knowledge.decide(lead,id,new Knowledge.Decision(6,"APPROVE",null));
        knowledge.decide(other,id,new Knowledge.Decision(7,"APPROVE",null));
        assertThat(knowledge.moderation(admin).getBody()).hasSize(1);
        knowledge.moderate(admin,id,new Knowledge.Decision(8,"PUBLISH",null));
        var view=knowledge.library(reader).getBody();
        assertThat(view.posts()).singleElement().matches(p->p.visible() && p.credits().size()==2 && p.delivery()==null);
        assertThat(json.writeValueAsString(view)).contains("Revised lesson").doesNotContain(
                "Internal handoff","Secret summary","Private rows","Personal timing",product.toString(),
                pair.id.toString(),lead.getId().toString(),pair.milestone.toString(),owner.getEmail());
        knowledge.decide(other,id,new Knowledge.Decision(9,"REMOVE",null));
        assertThat(knowledge.library(reader).getBody().posts()).isEmpty();
        assertThat(handoffs.history(owner,pair.milestone).getBody().getFirst().state()).isEqualTo("ACCEPTED");
    }

    @Test void moderationAppealAndPrivateChecklistRespectSourceAndOwnership(){
        approve(false);
        peers.preferences(lead,new PeerTeams.Preference(true,true,0,2));
        policy.db.update("insert into talent_enrollment values(?,?,current_timestamp)",owner.getId(),UUID.randomUUID().toString());
        var id=UUID.randomUUID();
        var milestone=milestone();
        var draft=new Knowledge.Draft(id,0,services.getFirst(),"EXAMPLE","ENROLLED",sample("Export test"),null,null,null);
        assertThatThrownBy(()->knowledge.save(owner,draft)).isInstanceOf(ResponseStatusException.class);
        knowledge.save(lead,draft);
        knowledge.decide(lead,id,new Knowledge.Decision(1,"SUBMIT",null));
        assertThatThrownBy(()->knowledge.moderate(owner,id,new Knowledge.Decision(2,"PUBLISH",null))).isInstanceOf(ResponseStatusException.class);
        knowledge.moderate(admin,id,new Knowledge.Decision(2,"RETURN","Check audience"));
        knowledge.decide(lead,id,new Knowledge.Decision(3,"APPEAL","Sample data only"));
        assertThat(knowledge.moderation(admin).getBody()).isEmpty();
        knowledge.moderate(newUser(User.UserRole.ADMIN),id,new Knowledge.Decision(4,"PUBLISH",null));
        assertThat(knowledge.library(owner).getBody().posts()).hasSize(1);
        var copy=new Knowledge.Copy(milestone,5);
        assertThatThrownBy(()->knowledge.copy(lead,id,copy)).isInstanceOf(ResponseStatusException.class);
        knowledge.copy(owner,id,copy);
        assertThatThrownBy(()->knowledge.copy(owner,id,copy)).isInstanceOf(ResponseStatusException.class);
        var item=knowledge.saved(owner,milestone).getBody().getFirst();
        assertThat(item.credit()).containsExactly("Analyst");
        var edit=new Knowledge.Edit(1,"Exact totals\nPrivate extra check",List.of(0));
        assertThatThrownBy(()->knowledge.edit(lead,milestone,item.id(),edit)).isInstanceOf(ResponseStatusException.class);
        knowledge.edit(owner,milestone,item.id(),edit);
        assertThat(knowledge.saved(owner,milestone).getBody().getFirst().checked()).containsExactly(0);
        assertThatThrownBy(()->knowledge.edit(owner,milestone,item.id(),edit)).isInstanceOf(ResponseStatusException.class);
        knowledge.decide(owner,id,new Knowledge.Decision(5,"REPORT","Potential client details"));
        assertThat(knowledge.saved(owner,milestone).getBody().getFirst().steps()).isEmpty();
        knowledge.moderate(admin,id,new Knowledge.Decision(6,"PUBLISH",null));
        assertThat(knowledge.saved(owner,milestone).getBody().getFirst().steps()).contains("Private extra check");
        knowledge.decide(lead,id,new Knowledge.Decision(7,"REMOVE",null));
        assertThat(knowledge.saved(owner,milestone).getBody().getFirst().source()).isNull();
    }

    @Test void answersCannotOutliveTheQuestionOrBeUsedToBypassBlocking(){
        approve(false);
        var other=teammate();
        peers.preferences(lead,new PeerTeams.Preference(true,true,0,2));
        peers.preferences(other,new PeerTeams.Preference(true,true,0,3));
        var q=UUID.randomUUID();
        var answer=UUID.randomUUID();
        knowledge.save(lead,new Knowledge.Draft(q,0,services.getFirst(),"QUESTION","PEERS",sample("How do I compare rows?"),null,null,null));
        knowledge.decide(lead,q,new Knowledge.Decision(1,"SUBMIT",null));
        knowledge.moderate(admin,q,new Knowledge.Decision(2,"PUBLISH",null));
        assertThatThrownBy(()->knowledge.save(other,new Knowledge.Draft(answer,0,services.getFirst(),"ANSWER",
                "ENROLLED",sample("Count rows"),q,1L,null))).isInstanceOf(ResponseStatusException.class);
        knowledge.save(other,new Knowledge.Draft(answer,0,services.getFirst(),"ANSWER","PEERS",sample("Count rows"),q,1L,null));
        knowledge.decide(other,answer,new Knowledge.Decision(1,"SUBMIT",null));
        knowledge.moderate(admin,answer,new Knowledge.Decision(2,"PUBLISH",null));
        var reader=teammate();
        assertThat(knowledge.library(reader).getBody().posts()).isEmpty();
        peers.preferences(reader,new PeerTeams.Preference(true,false,0,3));
        assertThat(knowledge.library(reader).getBody().posts()).hasSize(2);
        assertThat(knowledge.invitations(reader,answer).getBody()).isEmpty();
        var team=peers.create(reader,new PeerTeams.TeamDraft("Fieldwork","Release checks"));
        var opening=peers.publish(reader,new PeerTeams.Opening(team,"Reviewer","Compare two reports",
                "PostgreSQL","Java","Weekly pairing","Show a test plan",today.plusDays(6)));
        assertThat(knowledge.invitations(reader,answer).getBody()).singleElement()
                .matches(invite->invite.id().equals(opening) && invite.revision()==3);
        knowledge.decide(reader,q,new Knowledge.Decision(3,"BLOCK",null));
        assertThat(knowledge.library(reader).getBody().posts()).isEmpty();
        assertThatThrownBy(()->knowledge.invitations(reader,answer)).isInstanceOf(ResponseStatusException.class);
        knowledge.save(lead,new Knowledge.Draft(q,3,services.getFirst(),"QUESTION","PEERS",sample("New text"),null,null,null));
        assertThat(knowledge.library(lead).getBody().posts()).extracting(Knowledge.Post::id).containsExactly(q);
        assertThat(knowledge.library(other).getBody().posts()).singleElement().matches(p->!p.visible());
    }

    User teammate() {
        var person=newUser(User.UserRole.PRODUCT_OWNER);
        policy.db.update("insert into talent_enrollment values(?,?,current_timestamp)",person.getId(),UUID.randomUUID().toString());
        var candidate=applications.save(person,application(false,0));
        applications.decide(admin,candidate.id(),new Decision(1,"VERIFY","Checked work"));
        applications.visibility(person,candidate.id(),new Toggle(false,2));
        return person;
    }

    UUID[] openRole() {
        approve(false);
        peers.preferences(lead,new PeerTeams.Preference(true,true,0,2));
        var team=peers.create(lead,new PeerTeams.TeamDraft("Fieldwork","Launch support"));
        var role=peers.publish(lead,new PeerTeams.Opening(team,"Query specialist","Time an example report",
                "PostgreSQL","Java","Weekly pairing","Show a test plan",today.plusDays(6)));
        return new UUID[]{team,role};
    }

    @Test void voluntaryTeamRoleNeedsBothPeopleAndDoesNotGrantCommercialAccess() throws Exception {
        var fixture=openRole();
        var person=teammate();
        var prefs=new PeerTeams.Preference(true,false,0,3);
        assertThatThrownBy(()->peers.board(person)).isInstanceOf(ResponseStatusException.class);
        peers.preferences(person,prefs);
        assertThatThrownBy(()->peers.preferences(person,prefs)).isInstanceOf(ResponseStatusException.class);
        assertThat(peers.board(lead).getBody().getFirst().suggestions()).isEmpty();
        assertThat(policy.individual(person.getId())).isFalse();
        assertThat(json.writeValueAsString(peers.board(person).getBody())).doesNotContain(lead.getEmail(),"portfolio","experience");
        var interest=new PeerTeams.Interest(null,null,"I can check a sample export");
        peers.respond(person,fixture[1],interest);
        assertThatThrownBy(()->peers.respond(person,fixture[1],interest)).isInstanceOf(ResponseStatusException.class);
        var id=peers.board(lead).getBody().getFirst().applications().getFirst().id();
        var accept=new PeerTeams.Decision("ACCEPT",1,null);
        assertThatThrownBy(()->peers.decide(person,id,accept)).isInstanceOf(ResponseStatusException.class);
        assertThatThrownBy(()->peers.decide(owner,id,accept)).isInstanceOf(ResponseStatusException.class);
        peers.decide(lead,id,new PeerTeams.Decision("MESSAGE",1,"Can we pair on Fridays?"));
        applications.visibility(person,peers.settings(person).getBody().preview().id(),new Toggle(true,3));
        applications.visibility(lead,peers.settings(lead).getBody().preview().id(),new Toggle(false,2));
        assertThatThrownBy(()->peers.decide(lead,id,accept)).isInstanceOf(ResponseStatusException.class);
        assertThat(peers.board(person).getBody().getFirst().applications().getFirst().messages()).hasSize(1);
        peers.decide(lead,id,new PeerTeams.Decision("ACCEPT",2,null));
        assertThat(roster.existsByTeamIdAndUserIdAndActiveTrue(fixture[0],person.getId())).isTrue();
        assertThat(roster.existsByTeamIdAndUserIdAndActiveTrueAndRosterOnlyFalse(fixture[0],person.getId())).isFalse();
        assertThat(roster.findByUserIdAndActiveTrueAndRosterOnlyFalseOrderByCreatedAtDesc(person.getId())).isEmpty();
        assertThat(peers.board(person).getBody()).isEmpty();
        assertThat(peers.membership(person,fixture[1]).getBody()).extracting(PeerTeams.Membership::team)
                .containsExactly(fixture[0]);
        assertThat(peers.membership(owner,fixture[1]).getBody()).isEmpty();
        assertThat(peers.board(lead).getBody().getFirst().state()).isEqualTo("FILLED");
        assertThat(teams.members(person,fixture[0])).hasSize(2).allMatch(m->m.user().email()==null);
        assertThat(teams.members(person,fixture[0])).extracting(m->m.responsibility()).contains("Query specialist");
        assertThat(policy.listedIds()).isEmpty();
    }

    @Test void volunteerNeedsRealMembershipCurrentConsentAndCapacityNotAPaidListing() {
        var customer=owner;
        var originalProduct=product;
        var opening=openRole();
        var person=teammate();
        var profile=peers.settings(person).getBody().preview();
        peers.preferences(person,new PeerTeams.Preference(true,false,0,3,true));
        owner=lead;
        var project=new ProductProfile();
        project.setOwner(owner);
        project.setName("Team reports");
        product=products.saveAndFlush(project).getId();
        var milestone=milestone();
        assertThat(contributions.board(owner,milestone).getBody().experts()).isEmpty();
        peers.respond(person,opening[1],new PeerTeams.Interest(null,null,"Happy to help"));
        var id=peers.board(owner).getBody().getFirst().applications().getFirst().id();
        peers.decide(owner,id,new PeerTeams.Decision("ACCEPT",1,null));
        var member=roster.findByTeamIdAndUserId(opening[0],person.getId()).orElseThrow();
        member.setRosterOnly(false);
        roster.saveAndFlush(member);
        assertThat(contributions.board(owner,milestone).getBody().experts()).isEmpty();
        member.setRosterOnly(true);
        roster.saveAndFlush(member);
        assertThat(contributions.board(owner,milestone).getBody().experts())
                .singleElement().matches(e->e.teammate() && e.id().equals(profile.id()));
        assertThat(policy.eligible(profile.id())).isFalse();
        var invitation=invite(milestone,profile.id());
        peers.preferences(person,new PeerTeams.Preference(true,false,1,3,false));
        assertThatThrownBy(()->act(person,invitation,1,"ACCEPT",null)).isInstanceOf(ResponseStatusException.class);
        peers.preferences(person,new PeerTeams.Preference(true,false,2,3,true));
        var other=milestone();
        var concurrent=invite(other,profile.id());
        act(person,invitation,1,"ACCEPT",null);
        assertThatThrownBy(()->act(person,concurrent,1,"ACCEPT",null)).isInstanceOf(ResponseStatusException.class);
        owner=customer;
        product=originalProduct;
        assertThat(contributions.board(owner,milestone()).getBody().experts()).isEmpty();
    }

    @Test void practiceNeedsMutualAgreementAndNeverFillsTheRole() {
        var role=openRole();
        var person=teammate();
        peers.preferences(person,new PeerTeams.Preference(true,false,0,3));
        peers.respond(person,role[1],new PeerTeams.Interest(null,null,"Could we try a sample?"));
        var id=peers.board(lead).getBody().getFirst().applications().getFirst().id();
        peers.decide(person,id,new PeerTeams.Decision("OFFER_PRACTICE",1,null));
        var start=new PeerTeams.Decision("START_PRACTICE",2,null);
        assertThatThrownBy(()->peers.decide(person,id,start)).isInstanceOf(ResponseStatusException.class);
        assertThatThrownBy(()->peers.decide(owner,id,start)).isInstanceOf(ResponseStatusException.class);
        peers.decide(lead,id,start);
        assertThatThrownBy(()->peers.decide(lead,id,new PeerTeams.Decision("ACCEPT",3,null))).isInstanceOf(ResponseStatusException.class);
        assertThat(peers.board(person).getBody().getFirst().applications().getFirst().practice()).isEqualTo("ACTIVE");
        policy.db.update("update peer_applications set practice_until=? where id=?",today.minusDays(1).atStartOfDay(),id);
        assertThat(peers.board(person).getBody().getFirst().applications().getFirst().practice()).isEqualTo("ENDED");
        assertThatThrownBy(()->peers.decide(lead,id,new PeerTeams.Decision("FINISH_PRACTICE",3,null))).isInstanceOf(ResponseStatusException.class);
        assertThat(peers.membership(person,role[1]).getBody()).isEmpty();
        assertThat(roster.existsByTeamIdAndUserIdAndActiveTrue(role[0],person.getId())).isFalse();
    }

    @Test void invitationRespectsContactWithdrawalsAndProfileChanges() {
        var fixture=openRole();
        var person=teammate();
        peers.preferences(person,new PeerTeams.Preference(true,true,0,3));
        var profile=peers.settings(person).getBody().preview();
        var invitation=new PeerTeams.Interest(profile.id(),3L,"Would you pair with us?");
        assertThat(peers.board(lead).getBody().getFirst().suggestions()).containsExactly(profile);
        peers.respond(lead,fixture[1],invitation);
        var id=peers.board(person).getBody().getFirst().applications().getFirst().id();
        var accept=new PeerTeams.Decision("ACCEPT",1,null);
        assertThatThrownBy(()->peers.decide(lead,id,accept)).isInstanceOf(ResponseStatusException.class);
        peers.preferences(person,new PeerTeams.Preference(true,false,1,3));
        assertThatThrownBy(()->peers.decide(person,id,accept)).isInstanceOf(ResponseStatusException.class);
        assertThat(peers.board(lead).getBody().getFirst().suggestions()).isEmpty();
        applications.decide(admin,profile.id(),new Decision(3,"PAUSE","Pause"));
        assertThatThrownBy(()->peers.board(person)).isInstanceOf(ResponseStatusException.class);
        assertThatThrownBy(()->peers.respond(lead,fixture[1],invitation)).isInstanceOf(ResponseStatusException.class);
    }

    @Test void reportEndsContactAndNonParticipantCanModerate() {
        var fixture=openRole();
        var person=teammate();
        peers.preferences(person,new PeerTeams.Preference(true,true,0,3));
        peers.mute(person,new PeerTeams.Report(fixture[1],null,"This role asks for customer work"));
        assertThat(peers.board(person).getBody()).isEmpty();
        assertThat(peers.board(lead).getBody().getFirst().suggestions()).isEmpty();
        var report=peers.reports(admin).getBody().getFirst();
        assertThatThrownBy(()->peers.review(lead,report.id(),"resolve")).isInstanceOf(ResponseStatusException.class);
        peers.review(admin,report.id(),"close");
        assertThat(peers.board(lead).getBody().getFirst().state()).isEqualTo("CLOSED");
        assertThat(peers.reports(admin).getBody()).isEmpty();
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

    @Test void discoveryNeverReturnsPrivateNeedAndSelectionStillNeedsAQuote() throws Exception {
        var solo=approve(false);
        var team=approve(true);
        var id=UUID.randomUUID();
        var post=new Opportunities.Publish(id,need(),null,"speed","TEAM");
        opportunities.publish(owner,post);
        assertThat(opportunities.board(lead).getBody()).isEmpty();
        applications.pool(admin,new Toggle(false,0));
        var card=opportunities.board(lead).getBody().getFirst();
        assertThat(card.listings()).extracting(Opportunities.Option::provider).containsExactly(team);
        assertThat(json.writeValueAsString(card)).doesNotContain(owner.getId().toString(),owner.getEmail(),
                product.toString(),need().outcome(),need().proof(),need().stack(),"private_need");
        assertThat(opportunities.mine(lead).getBody()).isEmpty();
        assertThatThrownBy(()->opportunities.signal(lead,id,new Opportunities.Signal(solo,2)))
                .isInstanceOf(ResponseStatusException.class);
        var reply=opportunities.signal(lead,id,new Opportunities.Signal(team,2));
        assertThat(requests.list(lead)).isEmpty();
        var pick=new Opportunities.Pick(reply,UUID.randomUUID());
        assertThatThrownBy(()->opportunities.choose(lead,id,pick)).isInstanceOf(ResponseStatusException.class);
        assertThatThrownBy(()->opportunities.withdraw(owner,id,reply)).isInstanceOf(ResponseStatusException.class);
        assertThat(opportunities.mine(owner).getBody()).singleElement().matches(
                m->m.brief().equals(need()) && m.replies().size()==1);
        opportunities.choose(owner,id,pick);
        assertThatThrownBy(()->opportunities.choose(owner,id,pick)).isInstanceOf(ResponseStatusException.class);
        assertThat(requests.list(lead)).singleElement().matches(w->w.state().equals("SENT") && w.team()
                && w.outcome().equals(need().outcome()) && w.product()==null && w.workspace()==null);
        assertThat(opportunities.mine(owner).getBody()).isEmpty();
        assertThat(opportunities.board(lead).getBody()).isEmpty();
    }

    @Test void withdrawnOrPausedRepliesCannotBecomeRequests(){
        var solo=approve(false);
        applications.pool(admin,new Toggle(false,0));
        var id=UUID.randomUUID();
        opportunities.publish(owner,new Opportunities.Publish(id,need(),null,"journey","EITHER"));
        var signal=new Opportunities.Signal(solo,2);
        var first=opportunities.signal(lead,id,signal);
        assertThatThrownBy(()->opportunities.signal(lead,id,signal)).isInstanceOf(ResponseStatusException.class);
        opportunities.withdraw(lead,id,first);
        var fresh=opportunities.signal(lead,id,signal);
        assertThatThrownBy(()->opportunities.choose(owner,id,new Opportunities.Pick(first,UUID.randomUUID())))
                .isInstanceOf(ResponseStatusException.class);
        applications.decide(admin,solo,new Decision(2,"PAUSE","No longer available"));
        assertThat(opportunities.mine(owner).getBody().getFirst().replies()).isEmpty();
        assertThat(opportunities.board(lead).getBody()).isEmpty();
        assertThatThrownBy(()->opportunities.choose(owner,id,new Opportunities.Pick(fresh,UUID.randomUUID())))
                .isInstanceOf(ResponseStatusException.class);
        assertThatThrownBy(()->opportunities.close(lead,id)).isInstanceOf(ResponseStatusException.class);
        opportunities.close(owner,id);
        assertThat(requests.list(lead)).isEmpty();
    }

    private void joinOffer(UUID team,User person) {
        var member=new com.produs.teams.TeamMember();
        member.setUser(person);
        member.setTeam(em.getReference(com.produs.teams.Team.class,team));
        member.setRosterOnly(true);
        roster.saveAndFlush(member);
        var pref=coverage.settings(person,team).getBody().getFirst();
        assertThat(pref.enabled()).isFalse();
        coverage.change(person,team,new TeamCoverage.Change(true,pref.consent(),pref.profileRevision(),pref.teamRevision()));
    }

    private UUID requestPart(UUID team,User member) {
        var id=requests.send(owner,new Contact(UUID.randomUUID(),team,2,need()));
        var choice=requests.list(lead).stream().filter(w->w.id().equals(id)).findFirst().orElseThrow();
        assertThat(choice.choices()).hasSize(2);
        var consent=coverage.settings(member,team).getBody().getFirst().consent();
        var part=new TeamCoverage.Part(services.getFirst(),consent,"Check timings on a sample export. GBP 50.");
        requests.act(lead,id,new Action("QUOTE",1,"Team report and checks",24000,today.plusDays(2),
                null,null,null,null,List.of(part)));
        return id;
    }

    private void answer(User actor,UUID request,String action,long revision,String proof){
        coverage.respond(actor,request,services.getFirst(),new TeamCoverage.Reply(action,revision,proof));
    }

    private Action assignTeam(){
        return new Action("ASSIGN",3,null,null,null,null,"Reporting",null,null);
    }

    @Test void namedTeamProofHasPersonalConsentAndNoProductAccess() throws Exception {
        approve(false);
        var team=approve(true);
        applications.pool(admin,new Toggle(false,0));
        var person=teammate();
        joinOffer(team,person);
        var id=requestPart(team,person);
        assertThat(requests.list(person)).isEmpty();
        assertThat(requests.list(owner)).singleElement().matches(w->w.state().equals("TEAM_REVIEW")
                && w.scope()==null && w.roles().isEmpty() && w.choices().isEmpty() && w.total()==null);
        assertThat(json.writeValueAsString(coverage.mine(person).getBody()))
                .doesNotContain(need().outcome(),need().proof(),product.toString(),owner.getEmail(),"Team report and checks");
        assertThat(coverage.mine(admin).getBody()).isEmpty();
        assertThatThrownBy(()->answer(lead,id,"AGREE",1,null)).isInstanceOf(ResponseStatusException.class);
        assertThatThrownBy(()->requests.act(owner,id,assignTeam())).isInstanceOf(ResponseStatusException.class);
        answer(person,id,"AGREE",1,null);
        assertThatThrownBy(()->answer(person,id,"AGREE",1,null)).isInstanceOf(ResponseStatusException.class);
        assertThat(requests.list(owner).getFirst().roles()).singleElement().matches(TeamCoverage.Credit::agreed);
        requests.act(owner,id,assignTeam());
        assertThat(applications.me(person).getBody().applications().getFirst().remaining()).isZero();
        var delivery=new Action("DELIVER",4,null,null,null,null,null,"The plans",null);
        assertThatThrownBy(()->requests.act(lead,id,delivery)).isInstanceOf(ResponseStatusException.class);
        answer(person,id,"PROOF",2,"Sample export: results agree");
        assertThatThrownBy(()->answer(person,id,"PROOF",2,"Changed")).isInstanceOf(ResponseStatusException.class);
        requests.act(lead,id,delivery);
        requests.act(owner,id,new Action("ACCEPT",5,null,null,null,null,null,null,"Verified totals"));
        assertThat(requests.list(owner).getFirst().roles().getFirst().evidence()).contains("results agree");
        assertThat(applications.me(person).getBody().applications().getFirst().remaining()).isOne();
    }

    @Test void slotsAreSharedAcrossTeamsWithDifferentLeads(){
        approve(false);
        var first=approve(true);
        var firstLead=lead;
        lead=newUser(User.UserRole.PRODUCT_OWNER);
        policy.db.update("insert into talent_enrollment values(?,?,current_timestamp)",lead.getId(),UUID.randomUUID().toString());
        approve(false);
        var second=approve(true);
        applications.pool(admin,new Toggle(false,0));
        var person=teammate();
        joinOffer(first,person);
        joinOffer(second,person);
        var two=requestPart(second,person);
        var secondLead=lead;
        lead=firstLead;
        var one=requestPart(first,person);
        answer(person,one,"AGREE",1,null);
        answer(person,two,"AGREE",1,null);
        requests.act(owner,one,assignTeam());
        assertThatThrownBy(()->requests.act(owner,two,assignTeam())).isInstanceOf(ResponseStatusException.class);
        assertThat(requests.list(owner)).filteredOn(w->w.id().equals(two)).singleElement()
            .matches(w->!w.available() && w.roles().isEmpty());
        answer(person,two,"DECLINE",2,null);
        assertThat(policy.eligible(second)).isTrue();
        assertThat(requests.list(secondLead)).singleElement().matches(w->w.state().equals("DECLINED"));
    }

    @Test void coverageNeedsIndividualServicesAndCurrentTeamConsent(){
        var leadProfile=approve(false);
        var team=approve(true);
        applications.pool(admin,new Toggle(false,0));
        policy.db.update("update talent_applications set services=? where id=?",services.getLast().toString(),leadProfile);
        assertThat(matching.match(owner,need())).isEmpty();
        var person=teammate();
        joinOffer(team,person);
        assertThat(matching.match(owner,need())).singleElement()
            .matches(m->m.coverage().stream().anyMatch(p->!p.lead()));
        var id=requestPart(team,person);
        answer(person,id,"AGREE",1,null);
        var pref=coverage.settings(person,team).getBody().getFirst();
        coverage.change(person,team,new TeamCoverage.Change(false,pref.consent(),3,2));
        assertThat(matching.match(owner,need())).isEmpty();
        coverage.change(person,team,new TeamCoverage.Change(true,pref.consent(),3,2));
        assertThatThrownBy(()->requests.act(owner,id,assignTeam())).isInstanceOf(ResponseStatusException.class);
        assertThat(requests.list(owner).getFirst().available()).isFalse();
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
