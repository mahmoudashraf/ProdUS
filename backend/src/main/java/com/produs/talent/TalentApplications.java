package com.produs.talent;

import com.produs.catalog.ServiceModuleRepository;
import com.produs.entity.User;
import com.produs.experts.*;
import com.produs.repository.UserRepository;
import com.produs.teams.*;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import lombok.RequiredArgsConstructor;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.bind.annotation.*;

import java.net.URI;
import java.time.LocalDate;
import java.util.*;

import static com.produs.talent.TalentPolicy.*;

@RestController
@RequestMapping("/api/talent")
@RequiredArgsConstructor
public class TalentApplications {
    private final TalentPolicy policy;
    private final com.produs.notifications.NotificationService notifications;
    private final LinkedInEnrollment login;
    private final UserRepository users;
    private final ExpertProfileRepository experts;
    private final TeamRepository teams;
    private final TeamMemberRepository members;
    private final ServiceModuleRepository services;
    private final TransactionTemplate tx;

    record Login(@NotBlank @Size(max=4096) String providerToken) {
        @Override public String toString() {return "LinkedIn enrollment";}
    }

    @PostMapping("/enroll")
    void enroll(@AuthenticationPrincipal User user, @RequestBody Login body, HttpServletRequest request) {
        String sub=login.verify(user,request,body.providerToken());
        tx.executeWithoutResult(status->{
            policy.lock();
            if(policy.enrolled(user))return;
            current(policy.db.queryForObject("select count(*) from talent_enrollment where linkedin_subject=?",Integer.class,sub)==0);
            policy.db.update("insert into talent_enrollment values(?,?,current_timestamp)",user.getId(),sub);
        });
    }

    record Label(UUID id,String name) {}
    record Me(boolean enrolled,boolean invited,List<Candidate> applications,List<Label> teams,List<Label> services,
              String displayName,String headline,boolean curatedOnly) {}

    @GetMapping("/me")
    ResponseEntity<Me> me(@AuthenticationPrincipal User user){
        var id=user.getId();
        var person=experts.findByUserId(id).orElse(new ExpertProfile());
        var options=services.findByActiveTrueAndVisibleTrueOrderBySortOrderAscNameAsc().stream()
                .map(s->new Label(s.getId(),s.getName())).toList();
        boolean invited=policy.db.queryForObject("select count(*) from talent_invitations where user_id=?",Integer.class,id)>0;
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(new Me(policy.enrolled(user),invited,
                policy.rows(" where a.lead=?",id),teams.findByManagerIdOrderByCreatedAtDesc(id).stream()
                .map(t->new Label(t.getId(),t.getName())).toList(),options,person.getDisplayName(),person.getHeadline(),
                policy.setting(false).curatedOnly()));
    }

    public record Application(UUID teamId,boolean team,@NotBlank @Size(max=100) String name,
            @NotBlank @Size(max=180) String headline,@NotBlank @Size(max=500) String skills,
            @Size(max=255) @NotBlank String portfolio,@NotBlank @Size(max=1000) String experience,
            @Min(1) @Max(20) int capacity,@NotNull LocalDate starts,@FutureOrPresent @NotNull LocalDate until,
            @NotNull @Pattern(regexp="USD|EUR|GBP") String currency,@Min(1) @Max(100000000) Integer fee,
            @Size(min=1,max=12) @NotNull List<@NotNull UUID> services,boolean optedIn,long revision,boolean submit,
            @Size(max=600) String photo) {
        public Application(UUID teamId,boolean team,String name,String headline,String skills,String portfolio,
                           String experience,int capacity,LocalDate starts,LocalDate until,String currency,
                           Integer fee,List<UUID> services,boolean optedIn,long revision,boolean submit) {
            this(teamId,team,name,headline,skills,portfolio,experience,capacity,starts,until,currency,
                    fee,services,optedIn,revision,submit,null);
        }
    }

    private static String photo(String value) {
        if (value.isBlank()) return null;
        var uri=URI.create(value.strip());
        check("https".equals(uri.getScheme()) && uri.getHost()!=null && uri.getUserInfo()==null);
        return uri.toASCIIString();
    }

    @PostMapping("/applications")
    @Transactional
    public Candidate save(@AuthenticationPrincipal User user,@Valid @RequestBody Application data) {
        require(policy.enrolled(user));
        policy.lock();
        var portfolio=URI.create(data.portfolio());
        check("https".equals(portfolio.getScheme()) && portfolio.getHost()!=null && portfolio.getUserInfo()==null);
        check(!data.starts().isAfter(data.until()) && data.until().isBefore(LocalDate.now().plusYears(2))
                && new HashSet<>(data.services()).size()==data.services().size());
        var modules=services.findAllById(data.services());
        check(modules.size()==data.services().size() && modules.stream().allMatch(m->m.isVisible() && m.isActive()));
        UUID id;
        if(data.team()){
            current(policy.rows(" where a.lead=? and not a.team and a.state='VERIFIED'",user.getId()).size()==1);
            var team=data.teamId()==null?new Team():teams.findById(data.teamId()).orElseThrow();
            if(team.getId()==null)team.setManager(user);
            require(team.getManager().getId().equals(user.getId()) && team.getVerificationStatus()!=Team.VerificationStatus.SUSPENDED);
            team.setName(data.name().strip());
            if(data.photo()!=null)team.setProfilePhotoUrl(photo(data.photo()));
            team.setHeadline(data.headline().strip());
            team.setCapabilitiesSummary(data.skills());
            team.setVerificationStatus(Team.VerificationStatus.APPLIED);
            id=teams.saveAndFlush(team).getId();
            if(data.teamId()==null){
                var member=new TeamMember();
                member.setTeam(team);
                member.setUser(user);
                member.setRole(TeamMember.MemberRole.LEAD);
                members.save(member);
            }
        }else{
            check(data.teamId()==null);
            var p=experts.findByUserId(user.getId()).orElseGet(ExpertProfile::new);
            p.setUser(user);
            p.setDisplayName(data.name().strip());
            if(data.photo()!=null)p.setProfilePhotoUrl(photo(data.photo()));
            p.setHeadline(data.headline().strip());
            p.setSkills(data.skills());
            p.setPortfolioUrl(data.portfolio());
            if(p.getId()==null)p.setActive(true);
            id=experts.saveAndFlush(p).getId();
        }
        var prior=policy.rows(" where a.id=?",id);
        if(prior.isEmpty())current(data.revision()==0);
        else{
            var old=prior.getFirst();
            require(old.lead().equals(user.getId()) && old.team()==data.team());
            current(old.revision()==data.revision() && !Set.of("PAUSED","REVOKED").contains(old.state()));
        }
        String insert="""
              insert into talent_applications (lead,team,state,opted_in,capacity,starts,until_date,currency,
               fee,portfolio,experience,skills,services,revision,id,curated,updated)
              values(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,false,current_timestamp)
              """;
        String update="""
              update talent_applications set lead=?,team=?,state=?,opted_in=?,capacity=?,starts=?,until_date=?,currency=?,
               fee=?,portfolio=?,experience=?,skills=?,services=?,revision=?,curated=false,note=null,updated=current_timestamp
              where id=?
              """;
        policy.db.update(prior.isEmpty()?insert:update,user.getId(),data.team(),data.submit()?"SUBMITTED":"DRAFT",data.optedIn(),data.capacity(),
                data.starts(),data.until(),data.currency(),data.fee(),data.portfolio(),data.experience(),data.skills(),
                String.join(",",data.services().stream().map(UUID::toString).toList()),data.revision()+1,id);
        audit(user,id,data.submit()?"SUBMIT":"SAVE",null);
        return policy.rows(" where a.id=?",id).getFirst();
    }

    record Toggle(boolean enabled,long revision) {}
    @PostMapping("/applications/{id}/visibility")
    @Transactional
    void visibility(@AuthenticationPrincipal User user,@PathVariable UUID id,@RequestBody Toggle toggle){
        policy.lock();
        current(policy.db.update("""
                update talent_applications set opted_in=?,revision=revision+1,updated=current_timestamp
                where id=? and lead=? and revision=? and state='VERIFIED'
                """,toggle.enabled(),id,user.getId(),toggle.revision())==1);
        audit(user,id,toggle.enabled()?"OPT_IN":"OPT_OUT",null);
        keepPeerConsent(id,toggle.revision());
    }

    // A commercial visibility decision changes no shared profile fields or team terms.
    private void keepPeerConsent(UUID id,long revision){
        policy.db.update("""
            update peer_preferences set profile_revision=profile_revision+1 where profile_id=? and profile_revision=?
            """,id,revision);
        policy.db.update("""
            update peer_applications set applicant_revision=applicant_revision+1
            where applicant_profile=? and applicant_revision=? and state in ('INVITED','APPLIED')
            """,id,revision);
        policy.db.update("""
            update peer_openings set lead_revision=lead_revision+1 where lead_revision=? and state='OPEN'
            and manager_id in (select lead from talent_applications where id=? and not team)
            """,revision,id);
    }

    record Audit(UUID subject,String action,String note,String at) {}
    record Panel(Setting settings,List<Candidate> applications,List<Audit> recent) {}
    @GetMapping("/admin")
    @PreAuthorize("hasRole('ADMIN')")
    ResponseEntity<Panel> panel(){
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(new Panel(policy.setting(false),
                policy.rows(" where a.state<>'DRAFT'"),policy.db.query("""
                    select subject_id,action,note,recorded from talent_decisions where action<>'SAVE'
                    order by recorded desc limit 30
                    """,(r,i)->new Audit(r.getObject(1,UUID.class),r.getString(2),r.getString(3),r.getString(4)))));
    }

    @PostMapping("/admin/pool")
    @PreAuthorize("hasRole('ADMIN')")
    @Transactional
    void pool(@AuthenticationPrincipal User user,@RequestBody Toggle toggle){
        current(policy.setting(true).revision()==toggle.revision());
        policy.db.update("update talent_policy set curated_only=?,revision=revision+1 where id=1",toggle.enabled());
        audit(user,null,toggle.enabled()?"CURATED_ONLY":"ALL_ELIGIBLE",null);
    }

    record Invite(@Email @NotBlank String email){}
    @PostMapping("/admin/invite")
    @PreAuthorize("hasRole('ADMIN')")
    @Transactional
    void invite(@AuthenticationPrincipal User user,@Valid @RequestBody Invite payload){
        policy.lock();
        var partner=users.findByEmail(payload.email().strip().toLowerCase(Locale.ROOT))
                .orElseThrow(()->new IllegalArgumentException("Partner needs a ProdUS account"));
        require(!partner.getId().equals(user.getId()));
        if(policy.db.queryForObject("select count(*) from talent_invitations where user_id=?",Integer.class,partner.getId())>0)return;
        policy.db.update("insert into talent_invitations values(?,?,current_timestamp)",partner.getId(),user.getId());
        notifyProvider(partner,user,"Launch partner invitation",partner.getId());
        audit(user,partner.getId(),"INVITE",null);
    }

    public record Decision(long revision,@NotBlank String action,@Size(max=500) String note) {}
    @PostMapping("/admin/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    @Transactional
    public void decide(@AuthenticationPrincipal User user,@PathVariable UUID id,@Valid @RequestBody Decision d){
        policy.lock();
        var app=policy.rows(" where a.id=?",id).stream().findFirst().orElseThrow();
        require(!app.lead().equals(user.getId()));
        current(app.revision()==d.revision());
        boolean curated=app.curated();
        boolean verified=app.state().equals("VERIFIED");
        String state=switch(d.action()){
            case "VERIFY" -> {
                current(app.state().equals("SUBMITTED") && !app.until().isBefore(LocalDate.now()));
                if(app.team())current(app.ready());
                yield "VERIFIED";
            }
            case "CHANGES" -> {current(app.state().equals("SUBMITTED")||verified);yield "CHANGES";}
            case "PAUSE" -> {current(verified);yield "PAUSED";}
            case "RESUME" -> {current(app.state().equals("PAUSED"));yield "VERIFIED";}
            case "REVOKE" -> {current(!app.state().equals("REVOKED"));yield "REVOKED";}
            case "REOPEN" -> {current(app.state().equals("REVOKED"));yield "CHANGES";}
            case "ADD","REMOVE" -> {current(verified);curated=d.action().equals("ADD");yield app.state();}
            default -> throw new IllegalArgumentException("Unknown decision");
        };
        if(!Set.of("ADD","REMOVE").contains(d.action()))check(d.note()!=null&&!d.note().isBlank());
        policy.db.update("""
                update talent_applications set state=?,curated=?,note=?,revision=revision+1,updated=current_timestamp
                where id=?
                """,state,curated&&"VERIFIED".equals(state),d.note(),id);
        if(app.team()){
            var team=teams.findById(id).orElseThrow();
            team.setVerificationStatus("VERIFIED".equals(state)?Team.VerificationStatus.VERIFIED:Team.VerificationStatus.APPLIED);
        }
        audit(user,id,d.action(),d.note());
        if(!app.team() && Set.of("ADD","REMOVE").contains(d.action()))keepPeerConsent(id,d.revision());
        notifyProvider(users.findById(app.lead()).orElseThrow(),user,"Provider status updated",id);
    }

    private void notifyProvider(User partner,User actor,String title,UUID id) {
        notifications.notify(partner,actor,com.produs.notifications.PlatformNotification.NotificationType.NETWORK_PROFILE_UPDATED,
                null,title,"Open Expert applications for details.","/experts?view=apply","TALENT",id,null);
    }

    private void audit(User user,UUID id,String action,String note){
        policy.db.update("insert into talent_decisions values(?,?,?,?,?,current_timestamp)",
                UUID.randomUUID(),user.getId(),id,action,note);
    }
}
