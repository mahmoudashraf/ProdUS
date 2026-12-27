package com.produs.talent;

import com.produs.entity.User;
import com.produs.notifications.NotificationService;
import com.produs.notifications.PlatformNotification;
import com.produs.repository.UserRepository;
import com.produs.teams.*;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import lombok.RequiredArgsConstructor;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.time.*;
import java.util.*;

import static com.produs.talent.TalentPolicy.*;

/** A role is a voluntary team place, never a service listing or an assignment. */
@RestController
@RequestMapping("/api/talent/peers")
@RequiredArgsConstructor
public class PeerTeams {
    private final TalentPolicy policy;
    private final TeamRepository teams;
    private final TeamMemberRepository members;
    private final UserRepository users;
    private final NotificationService notifications;

    public record Preference(boolean teaming, boolean contact, long revision, long profileRevision,
                             boolean teammateRequests) {
        public Preference(boolean teaming,boolean contact,long revision,long profileRevision) {
            this(teaming,contact,revision,profileRevision,false);
        }
    }
    public record Profile(UUID id, String name, String headline, String skills, LocalDate starts,
                          LocalDate until, long revision) {}
    public record Settings(Profile preview, boolean eligible, Preference preference) {}
    public record TeamDraft(@NotBlank @Size(max=100) String name, @NotBlank @Size(max=160) String purpose) {}
    public record Opening(@NotNull UUID team, @NotBlank @Size(max=90) String title,
                          @NotBlank @Size(max=500) String outcome, @NotBlank @Size(max=180) String required,
                          @NotNull @Size(max=180) String helpful, @NotBlank @Size(max=100) String overlap,
                          @NotBlank @Size(max=250) String demonstrate, @NotNull @FutureOrPresent LocalDate closes) {}
    public record Interest(UUID profile, Long revision, @NotBlank @Size(max=600) String message) {}
    public record Decision(@NotBlank String action, long revision, @Size(max=600) String message) {}
    public record Message(boolean fromLead,String body,LocalDateTime sent) {}
    public record Response(UUID id, Profile person, String state, String message, long revision,
                           List<Message> messages, boolean actionable, String practice,
                           boolean proposedByLead, Instant practiceUntil) {}
    public record Membership(UUID team, String name, String role) {}
    public record Role(UUID id, String teamName, Profile lead, boolean mine, Opening opening, String state,
                       List<Response> applications, List<Profile> suggestions) {}
    public record Report(@NotNull UUID opening, UUID application, @Size(max=500) String detail) {}
    public record Case(UUID id, String detail, String role, String team, String message, boolean againstLead) {}
    private record Peer(UUID owner, Profile profile, boolean verified, boolean available, Preference pref) {}
    private record Post(UUID id,UUID lead,long version,String name,Opening data,String state,boolean active) {}
    private record Request(UUID id,UUID opening,UUID applicant,UUID profile,long version,String state,
                           String message,long revision,String practice,boolean proposedByLead,LocalDateTime practiceUntil) {}
    private static final Set<String> PENDING = Set.of("APPLIED","INVITED");

    private static <T> ResponseEntity<T> privateResult(T body) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(body);
    }

    // Peer consent is separate from commercial opt-in and expires with the reviewed profile.
    private Map<UUID,Peer> peers(UUID user) {
        var preferences = policy.db.query("""
            select profile_id,teaming,contact,revision,profile_revision,teammate_requests from peer_preferences
            """ + (user == null ? "" : " where profile_id in (select id from talent_applications where lead=?)"),
            r->{
                var map=new HashMap<UUID,Preference>();
                while(r.next()) map.put(r.getObject(1,UUID.class),new Preference(r.getBoolean(2),r.getBoolean(3),
                        r.getLong(4),r.getLong(5),r.getBoolean(6)));
                return map;
            },user==null ? new Object[]{} : new Object[]{user});
        var rows = user==null ? policy.rows(" where not a.team and p.active and a.state='VERIFIED'") :
                policy.rows(" where not a.team and p.active and a.lead=?",user);
        Map<UUID,Peer> result=new LinkedHashMap<>();
        for(var c:rows) {
            var pref=preferences.get(c.id());
            if(pref==null || pref.profileRevision()!=c.revision())
                pref=new Preference(false,false,pref==null ? 0 : pref.revision(),c.revision());
            var p=new Profile(c.id(),c.name(),c.headline(),c.skills(),c.starts(),c.until(),c.revision());
            boolean vetted=c.state().equals("VERIFIED") && !c.until().isBefore(LocalDate.now());
            result.put(c.lead(),new Peer(c.lead(),p,vetted,vetted && c.remaining()>0,pref));
        }
        return result;
    }

    private Peer allowed(User actor) {
        var peer=peers(actor.getId()).get(actor.getId());
        require(peer!=null && peer.verified && peer.pref.teaming());
        return peer;
    }

    @GetMapping("/me")
    public ResponseEntity<Settings> settings(@AuthenticationPrincipal User actor) {
        var me=peers(actor.getId()).get(actor.getId());
        return privateResult(me==null ? new Settings(null,false,null) :
                new Settings(me.profile,me.verified,me.pref));
    }

    @PostMapping("/me")
    @Transactional
    public void preferences(@AuthenticationPrincipal User actor,@RequestBody Preference next) {
        policy.lock();
        var me=peers(actor.getId()).get(actor.getId());
        require(me!=null && (!next.teaming || me.verified));
        check(!(next.contact || next.teammateRequests) || next.teaming);
        current(me.pref.revision==next.revision && me.profile.revision==next.profileRevision);
        if(next.revision==0) {
            policy.db.update("""
                insert into peer_preferences(profile_id,teaming,contact,teammate_requests,revision,profile_revision)
                values(?,?,?,?,?,?)
                """,me.profile.id,next.teaming,next.contact,next.teammateRequests,1,next.profileRevision);
        } else {
            policy.db.update("""
                update peer_preferences set teaming=?,contact=?,teammate_requests=?,revision=revision+1,profile_revision=?
                where profile_id=?
                """,next.teaming,next.contact,next.teammateRequests,next.profileRevision,me.profile.id);
        }
        if(!next.teaming) {
            policy.db.update("update peer_openings set state='CLOSED' where manager_id=? and state='OPEN'",actor.getId());
            policy.db.update("""
                update peer_applications set state='CLOSED',revision=revision+1 where state in ('INVITED','APPLIED')
                and (applicant_id=? or opening_id in (select id from peer_openings where manager_id=?))
                """,actor.getId(),actor.getId());
        } else if(!next.contact) {
            policy.db.update("""
                update peer_applications set state='DECLINED',revision=revision+1 where state='INVITED' and applicant_id=?
                """,actor.getId());
        }
    }

    @PostMapping("/teams")
    @Transactional
    public UUID create(@AuthenticationPrincipal User actor,@Valid @RequestBody TeamDraft draft) {
        policy.lock();
        var me=peers(actor.getId()).get(actor.getId());
        require(me!=null && me.verified);
        current(teams.findByManagerIdOrderByCreatedAtDesc(actor.getId()).stream()
                .noneMatch(t->t.getName().equalsIgnoreCase(draft.name.strip())));
        var team=new Team();
        team.setManager(actor);
        team.setName(draft.name.strip());
        team.setHeadline(draft.purpose.strip());
        teams.saveAndFlush(team);
        var member=new TeamMember();
        member.setTeam(team);
        member.setRole(TeamMember.MemberRole.LEAD);
        member.setUser(actor);
        members.save(member);
        return team.getId();
    }

    @PostMapping("/roles")
    @Transactional
    public UUID publish(@AuthenticationPrincipal User actor,@Valid @RequestBody Opening draft) {
        policy.lock();
        var lead=allowed(actor);
        var team=teams.findByIdAndActiveTrue(draft.team).orElse(null);
        require(team!=null && team.getManager().getId().equals(actor.getId())
                && team.getVerificationStatus()!=Team.VerificationStatus.SUSPENDED);
        check(!draft.closes.isAfter(LocalDate.now().plusDays(60)) && !draft.closes.isAfter(lead.profile.until)
                && !draft.closes.isBefore(lead.profile.starts) && team.getName().length()<=100);
        current(policy.db.queryForObject("""
            select count(*) from peer_openings where team_id=? and lower(title)=lower(?)
            and state='OPEN' and closes>=current_date
            """,Integer.class,team.getId(),draft.title.strip())==0);
        var id=UUID.randomUUID();
        policy.db.update("""
            insert into peer_openings(id,team_id,manager_id,lead_revision,team_name,title,outcome,required_skills,helpful_skills,
            overlap_hours,demonstrate,closes,state) values(?,?,?,?,?,?,?,?,?,?,?,?,'OPEN')
            """,id,draft.team,actor.getId(),lead.profile.revision,team.getName(),draft.title.strip(),draft.outcome.strip(),
                draft.required.strip(),draft.helpful.strip(),draft.overlap.strip(),draft.demonstrate.strip(),draft.closes);
        return id;
    }

    private List<Post> posts(UUID id) {
        return policy.db.query("""
            select o.*,t.active,t.verification_status,t.manager_id as current_lead,t.name as current_name
            from peer_openings o join teams t on t.id=o.team_id
            """+(id==null ? " where o.state='OPEN' or o.created>=? " : " where o.id=? ")+" order by o.created desc",
            (r,i)->{
                var lead=r.getObject("manager_id",UUID.class);
                var name=r.getString("team_name");
                return new Post(r.getObject("id",UUID.class),lead,r.getLong("lead_revision"),name,
                        new Opening(r.getObject("team_id",UUID.class),r.getString("title"),r.getString("outcome"),
                        r.getString("required_skills"),r.getString("helpful_skills"),r.getString("overlap_hours"),
                        r.getString("demonstrate"),r.getObject("closes",LocalDate.class)),r.getString("state"),
                        r.getBoolean("active") && !"SUSPENDED".equals(r.getString("verification_status"))
                        && lead.equals(r.getObject("current_lead",UUID.class)) && name.equals(r.getString("current_name")));
            },id==null ? LocalDate.now().minusDays(90) : id);
    }

    private Post post(UUID id) {
        var rows=posts(id);
        require(rows.size()==1);
        return rows.getFirst();
    }

    private static boolean live(Post post,Peer lead) {
        return post.active && post.state.equals("OPEN") && !post.data.closes.isBefore(LocalDate.now())
                && lead!=null && lead.verified && lead.pref.teaming && lead.profile.revision==post.version;
    }

    private static boolean candidate(Peer p,Post post,Set<UUID> roster) {
        return p!=null && p.available && p.pref.teaming && !p.profile.starts.isAfter(post.data.closes)
                && !p.owner.equals(post.lead) && !roster.contains(p.owner);
    }

    private Set<UUID> roster(UUID team) {
        return new HashSet<>(policy.db.queryForList(
                "select user_id from team_members where team_id=? and active",UUID.class,team));
    }

    Set<UUID> blocked(UUID actor) {
        return new HashSet<>(policy.db.queryForList("""
            select case when blocker=? then blocked else blocker end from peer_blocks where blocker=? or blocked=?
            """,UUID.class,actor,actor,actor));
    }

    private List<Request> requests(String where,UUID... ids) {
        return policy.db.query("""
            select a.* from peer_applications a join peer_openings o on o.id=a.opening_id
            """+where+" order by a.updated desc",(r,i)->new Request(r.getObject("id",UUID.class),
                r.getObject("opening_id",UUID.class),r.getObject("applicant_id",UUID.class),
                r.getObject("applicant_profile",UUID.class),r.getLong("applicant_revision"),
                r.getString("state"),r.getString("message"),r.getLong("revision"),r.getString("practice"),
                r.getBoolean("proposed_by_lead"),r.getObject("practice_until",LocalDateTime.class)),(Object[])ids);
    }

    private static boolean original(Peer p,Request req) {
        return p!=null && req.profile.equals(p.profile.id) && req.version==p.profile.revision && p.pref.teaming;
    }

    @GetMapping("/roles")
    @Transactional(readOnly=true)
    public ResponseEntity<List<Role>> board(@AuthenticationPrincipal User actor) {
        var self=actor.getId();
        var people=peers(null);
        var me=people.get(self);
        require(me!=null && me.verified && me.pref.teaming);
        var hidden=blocked(self);
        var interests=requests(" where a.applicant_id=? or o.manager_id=?",self,self);
        var messages=policy.db.query("""
            select m.* from peer_messages m join peer_applications a on a.id=m.application_id
            join peer_openings o on o.id=a.opening_id where a.applicant_id=? or o.manager_id=? order by m.revision
            """,r->{
                Map<UUID,List<Message>> rows=new HashMap<>();
                while(r.next()) rows.computeIfAbsent(r.getObject("application_id",UUID.class),k->new ArrayList<>())
                    .add(new Message(r.getBoolean("from_lead"),r.getString("body"),r.getTimestamp("created").toLocalDateTime()));
                return rows;
            },self,self);
        Map<UUID,Set<UUID>> rosters=new HashMap<>();
        List<Role> roles=new ArrayList<>();
        for(var post:posts(null)) {
            var lead=people.get(post.lead);
            boolean mine=self.equals(post.lead);
            boolean open=live(post,lead);
            if(!mine && (!open || hidden.contains(post.lead)))continue;
            var roster=rosters.computeIfAbsent(post.data.team,this::roster);
            var relevant=interests.stream().filter(a->a.opening.equals(post.id)).toList();
            if(!mine && !candidate(me,post,roster) && relevant.isEmpty())continue;
            List<Response> applications=new ArrayList<>();
            for(var req:relevant) {
                var person=people.get(req.applicant);
                if(hidden.contains(req.applicant) || !original(person,req) || !person.verified
                        || (mine && !PENDING.contains(req.state))) continue;
                boolean active=open && PENDING.contains(req.state) && candidate(person,post,roster);
                boolean pending=PENDING.contains(req.state) && open;
                applications.add(new Response(req.id,person.profile,req.state,pending?req.message:null,req.revision,
                        pending?messages.getOrDefault(req.id,List.of()):List.of(),active,
                        pending?practice(req):null,req.proposedByLead,
                        pending && req.practiceUntil!=null?req.practiceUntil.toInstant(ZoneOffset.UTC):null));
            }
            if(!mine && !relevant.isEmpty() && applications.isEmpty())continue;
            var suggestions = mine && open ? people.values().stream()
                    .filter(p->p.pref.contact && candidate(p,post,roster) && !hidden.contains(p.owner))
                    .filter(p->relevant.stream().noneMatch(a->a.applicant.equals(p.owner)))
                    .map(Peer::profile).toList() : List.<Profile>of();
            roles.add(new Role(post.id,post.name,lead.profile,mine,post.data,
                    open?"OPEN":post.state.equals("OPEN")?"EXPIRED":post.state,applications,suggestions));
        }
        return privateResult(roles);
    }

    @GetMapping("/roles/{id}/membership")
    public ResponseEntity<List<Membership>> membership(@AuthenticationPrincipal User actor,@PathVariable UUID id) {
        return privateResult(policy.db.query("""
            select t.id,t.name,m.responsibility from peer_applications a
            join peer_openings o on o.id=a.opening_id and o.state='FILLED'
            join teams t on t.id=o.team_id and t.active
            join team_members m on m.team_id=t.id and m.user_id=a.applicant_id and m.active
            where a.opening_id=? and a.applicant_id=? and a.state='JOINED' and m.responsibility=o.title
            """,(r,i)->new Membership(r.getObject(1,UUID.class),r.getString(2),r.getString(3)),id,actor.getId()));
    }

    private void notify(UUID user, UUID opening, String title) {
        notifications.notify(users.findById(user).orElseThrow(),null,PlatformNotification.NotificationType.SYSTEM,null,
                title,"Open Teams for details.","/experts?view=teams&tab=roles&role="+opening,"PEER_ROLE",opening,null);
    }

    @PostMapping("/roles/{id}/respond")
    @Transactional
    public void respond(@AuthenticationPrincipal User actor,@PathVariable UUID id,@Valid @RequestBody Interest data) {
        policy.lock();
        var post=post(id);
        var self=actor.getId();
        var lead=peers(post.lead).get(post.lead);
        current(live(post,lead));
        boolean invite=self.equals(post.lead);
        var person=invite ? peers(null).values().stream().filter(p->p.profile.id.equals(data.profile))
                .findFirst().orElse(null) : allowed(actor);
        require(person!=null && !blocked(self).contains(invite ? person.owner : post.lead));
        if(invite)current(person.pref.contact && Objects.equals(data.revision,person.profile.revision));
        else check(data.profile==null && data.revision==null);
        current(candidate(person,post,roster(post.data.team)));
        current(policy.db.queryForObject("select count(*) from peer_applications where opening_id=? and applicant_id=?",
                Integer.class,id,person.owner)==0);
        policy.db.update("""
            insert into peer_applications(id,opening_id,applicant_id,applicant_profile,applicant_revision,state,message,revision)
            values(?,?,?,?,?,?,?,1)
            """,UUID.randomUUID(),id,person.owner,person.profile.id,person.profile.revision,
                invite?"INVITED":"APPLIED",data.message.strip());
        notify(invite?person.owner:post.lead,id,invite?"Team role invitation":"New application to your team");
    }

    @PostMapping("/roles/{id}/close")
    @Transactional
    public void close(@AuthenticationPrincipal User actor,@PathVariable UUID id) {
        policy.lock();
        require(post(id).lead.equals(actor.getId()));
        finish(id,"CLOSED");
    }

    private void finish(UUID id,String state) {
        current(policy.db.update("update peer_openings set state=? where id=? and state='OPEN'",state,id)==1);
        policy.db.update("""
            update peer_applications set state='CLOSED',revision=revision+1
            where opening_id=? and state in ('INVITED','APPLIED')
            """,id);
    }

    private static String practice(Request req) {
        return "ACTIVE".equals(req.practice) && !req.practiceUntil.isAfter(LocalDateTime.now(ZoneOffset.UTC)) ? "ENDED" : req.practice;
    }

    // One optional, fixed exercise per introduction. It never creates a delivery or a credential.
    private void practice(Request req,boolean lead,String action) {
        String state=practice(req);
        String next=switch(action) {
            case "OFFER_PRACTICE" -> { current(state==null); yield "PROPOSED"; }
            case "START_PRACTICE" -> {
                require(lead!=req.proposedByLead);
                current("PROPOSED".equals(state));
                yield "ACTIVE";
            }
            case "END_PRACTICE" -> {
                current("PROPOSED".equals(state)||"ACTIVE".equals(state));
                yield "ENDED";
            }
            case "FINISH_PRACTICE" -> { current("ACTIVE".equals(state)); yield "COMPLETED"; }
            default -> throw new IllegalArgumentException("Unknown exercise action");
        };
        policy.db.update("update peer_applications set practice=?,proposed_by_lead=?,practice_until=? where id=?",
                next,state==null?lead:req.proposedByLead,
                next.equals("ACTIVE")?LocalDateTime.now(ZoneOffset.UTC).plusMinutes(15):req.practiceUntil,req.id);
    }

    @PostMapping("/applications/{id}")
    @Transactional
    public void decide(@AuthenticationPrincipal User actor,@PathVariable UUID id,@Valid @RequestBody Decision data) {
        policy.lock();
        var rows=requests(" where a.id=?",id);
        require(rows.size()==1);
        var req=rows.getFirst();
        var post=post(req.opening);
        boolean lead=post.lead.equals(actor.getId());
        require(lead || req.applicant.equals(actor.getId()));
        current(PENDING.contains(req.state) && data.revision==req.revision);
        boolean recipient=lead==req.state.equals("APPLIED");
        UUID target=lead ? req.applicant : post.lead;
        String state=req.state;
        if(data.action.equals("WITHDRAW")) {
            require(!recipient);
            state="WITHDRAWN";
        } else if(data.action.equals("DECLINE")) {
            require(recipient);
            state="DECLINED";
        } else {
            var person=peers(req.applicant).get(req.applicant);
            current(original(person,req) && live(post,peers(post.lead).get(post.lead))
                    && candidate(person,post,roster(post.data.team)) && !blocked(actor.getId()).contains(target));
            if(data.action.endsWith("_PRACTICE")) {
                check(data.message==null);
                practice(req,lead,data.action);
            } else if(data.action.equals("MESSAGE")) {
                check(data.message!=null && !data.message.isBlank() && req.revision<31);
                policy.db.update("insert into peer_messages(application_id,revision,from_lead,body) values(?,?,?,?)",
                        id,req.revision+1,lead,data.message.strip());
            } else {
                check(data.action.equals("ACCEPT"));
                require(recipient);
                current(!"ACTIVE".equals(practice(req)));
                var member=members.findByTeamIdAndUserId(post.data.team,person.owner).orElseGet(TeamMember::new);
                member.setTeam(teams.findById(post.data.team).orElseThrow());
                member.setUser(users.findById(person.owner).orElseThrow());
                member.setRole(TeamMember.MemberRole.SPECIALIST);
                member.setRosterOnly(true);
                member.setResponsibility(post.data.title);
                member.setActive(true);
                members.saveAndFlush(member);
                state="JOINED";
            }
        }
        current(policy.db.update("""
            update peer_applications set state=?,revision=revision+1,updated=current_timestamp where id=? and revision=?
            """,state,id,data.revision)==1);
        if(state.equals("JOINED"))finish(post.id,"FILLED");
        notify(target,post.id,state.equals("JOINED")?"Team role filled":"Team application updated");
    }

    @PostMapping("/mute")
    @Transactional
    public void mute(@AuthenticationPrincipal User actor,@Valid @RequestBody Report report) {
        policy.lock();
        var me=allowed(actor);
        var post=post(report.opening);
        var self=actor.getId();
        UUID other=post.lead;
        if(report.application!=null) {
            var rows=requests(" where a.id=? and a.opening_id=?",report.application,post.id);
            require(rows.size()==1);
            var request=rows.getFirst();
            if(self.equals(post.lead)) other=request.applicant;
            else require(self.equals(request.applicant));
        } else {
            require(live(post,peers(post.lead).get(post.lead)) && candidate(me,post,roster(post.data.team)));
        }
        block(self,other);
        if(report.detail!=null && !report.detail.isBlank())
            policy.db.update("""
                insert into peer_reports(id,reporter,opening_id,application_id,detail) values(?,?,?,?,?)
                """,UUID.randomUUID(),self,post.id,report.application,report.detail.strip());
    }

    void block(UUID self,UUID other) {
        current(!other.equals(self) && !blocked(self).contains(other));
        policy.db.update("insert into peer_blocks values(?,?)",self,other);
        policy.db.update("""
            update peer_applications set state='CLOSED',revision=revision+1 where state in ('APPLIED','INVITED')
            and ((applicant_id=? and opening_id in (select id from peer_openings where manager_id=?))
            or (applicant_id=? and opening_id in (select id from peer_openings where manager_id=?)))
            """,self,other,other,self);
    }

    @GetMapping("/reports")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<List<Case>> reports(@AuthenticationPrincipal User reviewer) {
        return privateResult(policy.db.query("""
            select r.id,r.detail,o.title,o.team_name,a.message,r.reporter<>o.manager_id from peer_reports r
            join peer_openings o on r.opening_id=o.id left join peer_applications a on a.id=r.application_id
            where not r.resolved and r.reporter<>? and o.manager_id<>?
              and (a.applicant_id is null or a.applicant_id<>?) order by r.created
            """,(r,i)->new Case(r.getObject(1,UUID.class),r.getString(2),r.getString(3),r.getString(4),
                    r.getString(5),r.getBoolean(6)),reviewer.getId(),reviewer.getId(),reviewer.getId()));
    }

    @PostMapping("/reports/{id}/{action}")
    @PreAuthorize("hasRole('ADMIN')")
    @Transactional
    public void review(@AuthenticationPrincipal User reviewer,@PathVariable UUID id,@PathVariable String action) {
        policy.lock();
        var item=reports(reviewer).getBody().stream().filter(r->r.id.equals(id)).findFirst().orElse(null);
        require(item!=null);
        if(action.equals("close") && item.againstLead) {
            UUID opening=policy.db.queryForObject("select opening_id from peer_reports where id=?",UUID.class,id);
            if(post(opening).state.equals("OPEN"))finish(opening,"CLOSED");
        } else check(action.equals("resolve"));
        current(policy.db.update("update peer_reports set resolved=true where id=? and not resolved",id)==1);
    }
}
