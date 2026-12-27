package com.produs.talent;

import com.produs.catalog.ServiceModuleRepository;
import com.produs.entity.User;
import com.produs.notifications.NotificationService;
import com.produs.notifications.PlatformNotification;
import com.produs.repository.UserRepository;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import lombok.RequiredArgsConstructor;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.time.*;
import java.util.*;
import static com.produs.talent.TalentPolicy.*;

/** An offer may use a consenting teammate without advertising that person's solo services. */
@RestController
@RequiredArgsConstructor
@RequestMapping("/api/talent/coverage")
public class TeamCoverage {
    private final TalentPolicy policy;
    private final ServiceModuleRepository catalog;
    private final NotificationService notifications;
    private final UserRepository users;

    public record Preference(boolean enabled,UUID consent,long profileRevision,long teamRevision,List<UUID> services){}
    public record Change(boolean enabled,UUID consent,long profileRevision,long teamRevision){}
    public record Option(UUID consent,String name){}
    public record Place(UUID service,String label,boolean lead,List<Option> members){}
    public record Part(@NotNull UUID service,@NotNull UUID consent,@NotBlank @Size(max=500) String terms){}
    public record Credit(String label,String name,String terms,boolean agreed,String evidence){}
    public record Job(UUID request,UUID service,String label,String team,String terms,LocalDate due,
                      LocalDate validUntil,String state,boolean agreed,boolean eligible,String evidence,long revision){}
    public record Reply(@NotBlank String action,long revision,@Size(max=1000) String evidence){}
    private record Roster(UUID profile,UUID membership,LocalDateTime updated,Preference preference){}
    private record Person(UUID consent,UUID user,String name,List<UUID> services){}

    private Roster roster(UUID user,UUID team){
        var rows=policy.db.query("""
            select a.id,m.id,m.updated_at,a.revision,t.revision,a.services,t.services,c.id,
              c.enabled and c.member_updated=m.updated_at and c.membership=m.id and
              c.profile_revision=a.revision and c.team_revision=t.revision
            from talent_applications a join talent_enrollment e on e.user_id=a.lead
            join team_members m on m.user_id=a.lead and m.active and m.roster_only
            join teams g on g.id=m.team_id and g.active and g.verification_status='VERIFIED'
            join talent_applications t on t.id=g.id and t.team and t.lead=g.manager_id and t.state='VERIFIED'
            left join team_coverage c on c.team_id=g.id and c.profile_id=a.id
            where a.state='VERIFIED' and not a.team and a.lead=? and g.id=? and g.manager_id<>a.lead
              and not exists(select 1 from peer_blocks b where (b.blocker=a.lead and b.blocked=t.lead)
                 or (b.blocker=t.lead and b.blocked=a.lead))
            """,(r,i)->{
                var common=new ArrayList<>(ids(r.getString(6)));
                common.retainAll(ids(r.getString(7)));
                return new Roster(r.getObject(1,UUID.class),r.getObject(2,UUID.class),r.getObject(3,LocalDateTime.class),
                    new Preference(r.getBoolean(9),r.getObject(8,UUID.class),r.getLong(4),r.getLong(5),common));
            },user,team);
        return rows.isEmpty()?null:rows.getFirst();
    }

    @GetMapping("/teams/{team}")
    public ResponseEntity<List<Preference>> settings(@AuthenticationPrincipal User actor,@PathVariable UUID team){
        var row=roster(actor.getId(),team);
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(row==null?List.of():List.of(row.preference));
    }

    @PostMapping("/teams/{team}")
    @Transactional
    public void change(@AuthenticationPrincipal User actor,@PathVariable UUID team,@RequestBody Change change){
        policy.lock();
        if(!change.enabled){
            current(policy.db.update("""
                update team_coverage set enabled=false where id=? and team_id=? and enabled
                and profile_id in (select id from talent_applications where lead=? and not team)
                """,change.consent,team,actor.getId())==1);
            return;
        }
        var row=roster(actor.getId(),team);
        require(row!=null);
        var pref=row.preference;
        current(!pref.enabled && !pref.services.isEmpty() && Objects.equals(change.consent,pref.consent)
              && change.profileRevision==pref.profileRevision && change.teamRevision==pref.teamRevision);
        policy.db.update("delete from team_coverage where team_id=? and profile_id=?",team,row.profile);
        policy.db.update("""
            insert into team_coverage(id,team_id,membership,member_updated,profile_id,profile_revision,team_revision,enabled)
            values (?,?,?,?,?,?,?,true)
            """,UUID.randomUUID(),team,row.membership,row.updated,row.profile,pref.profileRevision,pref.teamRevision);
    }

    private List<Person> people(Candidate team,UUID owner,LocalDate due){
        // A curated pilot still requires curated contributors, but not separate solo listings.
        var people=policy.rows("""
            join team_coverage c on c.profile_id=a.id and c.profile_revision=a.revision and c.enabled
            join team_members m on m.id=c.membership and m.user_id=a.lead and m.team_id=c.team_id
                 and m.active and m.roster_only and m.updated_at=c.member_updated
            where c.team_id=? and c.team_revision=? and a.state='VERIFIED' and not a.team
              and (a.curated or not (select curated_only from talent_policy where id=1))
              and p.active and p.availability in ('AVAILABLE','LIMITED')
              and a.starts<=? and a.until_date>=current_date and a.lead not in (?,?)
              and not exists(select 1 from peer_blocks b where (b.blocker=a.lead and b.blocked in (?,?))
                    or (b.blocked=a.lead and b.blocker in (?,?)))
            """,team.id(),team.revision(),due,team.lead(),owner,team.lead(),owner,team.lead(),owner);
        if(people.isEmpty())return List.of();
        Map<UUID,UUID> opted=new HashMap<>();
        policy.db.query("select profile_id,id from team_coverage where team_id=? and enabled",r->{
            opted.put(r.getObject(1,UUID.class),r.getObject(2,UUID.class));
        },team.id());
        return people.stream().filter(c->c.remaining()>0 && opted.containsKey(c.id()))
                .map(c->new Person(opted.get(c.id()),c.lead(),c.name(),c.services())).toList();
    }

    List<Place> places(Candidate team,UUID owner,List<UUID> services,LocalDate due){
        if(!team.team())return List.of();
        var lead=policy.rows(" where not a.team and a.lead=? and a.state='VERIFIED'",team.lead());
        var members=people(team,owner,due);
        return catalog.findAllById(services).stream().map(s->new Place(s.getId(),s.getName(),
                lead.stream().anyMatch(p->p.services().contains(s.getId())),
                members.stream().filter(m->m.services.contains(s.getId())).map(m->new Option(m.consent,m.name)).toList()))
                .toList();
    }

    static boolean covered(List<Place> places){
        return places.stream().allMatch(p->p.lead || !p.members.isEmpty());
    }

    @GetMapping("/teams/{team}/gaps")
    public ResponseEntity<List<String>> gaps(@AuthenticationPrincipal User actor,@PathVariable UUID team){
        var offer=policy.rows(" where a.team and a.id=? and a.lead=? and a.state='VERIFIED'",team,actor.getId());
        require(!offer.isEmpty());
        var c=offer.getFirst();
        var open=places(c,c.lead(),c.services(),c.until()).stream().filter(p->!p.lead && p.members.isEmpty())
                .map(Place::label).toList();
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(open);
    }

    private void notify(UUID user,String title,String path,UUID request) {
        notifications.notify(users.findById(user).orElseThrow(),null,PlatformNotification.NotificationType.SYSTEM,
                null,title,"Review your team work in ProdUS.",path,"TALENT_REQUEST",request,null);
    }

    List<Credit> credits(UUID id){
        return policy.db.query("""
            select s.name,r.contributor_name,r.terms,r.agreed,r.evidence from quote_roles r
            join service_modules s on s.id=r.service_id where r.request_id=? order by s.name
            """,(r,i)->new Credit(r.getString(1),r.getString(2),r.getString(3),r.getBoolean(4),r.getString(5)),id);
    }

    void propose(UUID request,Candidate team,UUID owner,List<UUID> services,LocalDate due,List<Part> parts){
        check(team.team() || parts.isEmpty());
        if(!team.team())return;
        var places=places(team,owner,services,due);
        var members=people(team,owner,due);
        var selected=new HashSet<UUID>();
        for(var part:parts){
            check(selected.add(part.service) && services.contains(part.service));
            var member=members.stream().filter(m->m.consent.equals(part.consent) && m.services.contains(part.service))
                    .findFirst().orElse(null);
            current(member!=null);
            policy.db.update("""
                 insert into quote_roles(request_id,service_id,contributor,contributor_name,consent_id,terms)
                 values(?,?,?,?,?,?)
                 """,request,part.service,member.user,member.name,member.consent,part.terms.strip());
            notify(member.user,"Team role to review","/experts?view=workspace",request);
        }
        current(places.size()==services.size() && places.stream().allMatch(p->p.lead || selected.contains(p.service)));
    }

    boolean intact(UUID id,List<Place> places){
        var roles=policy.db.query("select service_id,consent_id from quote_roles where request_id=?",
                (r,i)->Map.entry(r.getObject(1,UUID.class),r.getObject(2,UUID.class)),id);
        if(roles.size()>places.size())return false;
        return places.stream().allMatch(p->roles.stream().filter(pair->pair.getKey().equals(p.service))
                .findFirst().map(pair->p.members.stream().anyMatch(opt->opt.consent.equals(pair.getValue()))).orElse(p.lead));
    }

    private boolean stillAvailable(UUID request,UUID provider,long revision,UUID owner,List<UUID> services,LocalDate due){
        if(due.isBefore(LocalDate.now()))return false;
        return policy.pool("""
             and a.team and a.id=? and a.revision=? and not exists(select 1 from peer_blocks b
               where (b.blocker=? and b.blocked=a.lead) or (b.blocked=? and b.blocker=a.lead))
             """,provider,revision,owner,owner).stream().anyMatch(t->{
            var choices=places(t,owner,services,due);
            return !t.starts().isAfter(due) && t.services().containsAll(services)
                && choices.size()==services.size() && intact(request,choices);
        });
    }

    // Never project the original brief, customer, budget, workspace, other contributors or their evidence.
    @GetMapping("/mine")
    @Transactional(readOnly=true)
    public ResponseEntity<List<Job>> mine(@AuthenticationPrincipal User actor){
        var jobs=policy.db.query("""
            select r.request_id,r.service_id,s.name,w.provider_name,r.terms,w.due,w.valid_until,
              w.state,r.agreed,r.evidence,r.revision,w.candidate,w.provider_revision,w.owner_id,w.service_ids
            from quote_roles r join talent_requests w on w.id=r.request_id
            join product_profiles p on p.id=w.product_id and p.owner_id=w.owner_id
            join service_modules s on s.id=r.service_id
            where r.contributor=? and w.state in ('TEAM_REVIEW','QUOTED','ASSIGNED','DELIVERED','ACCEPTED')
            order by w.created desc,s.name
            """,(r,i)->{
            var id=r.getObject(1,UUID.class);
            var due=r.getObject(6,LocalDate.class);
            var until=r.getObject(7,LocalDate.class);
            String state=r.getString(8);
            boolean eligible=Set.of("TEAM_REVIEW","QUOTED").contains(state) && !until.isBefore(LocalDate.now())
                && stillAvailable(id,r.getObject(12,UUID.class),r.getLong(13),r.getObject(14,UUID.class),
                         ids(r.getString(15)),due);
            return new Job(id,r.getObject(2,UUID.class),r.getString(3),r.getString(4),r.getString(5),due,
                    until,state,r.getBoolean(9),eligible,r.getString(10),r.getLong(11));
        },actor.getId());
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(jobs);
    }

    @PostMapping("/{request}/{service}")
    @Transactional
    public void respond(@AuthenticationPrincipal User actor,@PathVariable UUID request,@PathVariable UUID service,
                        @RequestBody @Valid Reply response){
        policy.lock();
        var job=mine(actor).getBody().stream().filter(j->j.request.equals(request) && j.service.equals(service))
                .findFirst().orElse(null);
        require(job!=null);
        current(job.revision==response.revision);
        if(response.action.equals("PROOF")){
            current(job.agreed && job.state.equals("ASSIGNED") && job.evidence==null);
            check(response.evidence!=null && !response.evidence.isBlank());
            current(policy.db.update("""
                 update quote_roles set revision=revision+1,evidence=? where request_id=? and service_id=?
                 and contributor=? and revision=? and agreed and evidence is null
                 """,response.evidence.strip(),request,service,actor.getId(),response.revision)==1);
            notify(lead(request),"Team proof submitted","/experts?view=requests&request="+request,request);
            return;
        }
        current(Set.of("TEAM_REVIEW","QUOTED").contains(job.state));
        boolean accept=response.action.equals("AGREE");
        check(accept || response.action.equals("DECLINE"));
        if(accept){
            current(!job.agreed && job.eligible && job.state.equals("TEAM_REVIEW"));
            current(policy.db.update("""
                update quote_roles set agreed=true, agreed_at=current_timestamp,revision=revision+1
                where request_id=? and service_id=? and contributor=? and revision=? and not agreed
                """,request,service,actor.getId(),response.revision)==1);
            if(credits(request).stream().anyMatch(c->!c.agreed))return;
        }
        // Final consent publishes an immutable quote. Withdrawal ends it rather than replacing a person.
        current(policy.db.update("""
            update talent_requests set state=?,revision=revision+1 where id=? and state=?
            """,accept?"QUOTED":"DECLINED",request,job.state)==1);
        policy.db.update("""
            insert into talent_activity(request_id,revision,action,detail)
            select id,revision,?,case when ? then scope else null end from talent_requests where id=?
            """,accept?"QUOTE":"DECLINE",accept,request);
        var owner=policy.db.queryForObject("select owner_id from talent_requests where id=?",UUID.class,request);
        for(var recipient:List.of(lead(request),owner))
            notify(recipient,accept?"Team quote ready":"Team quote withdrawn","/experts?view=requests&request="+request,request);
    }

    private UUID lead(UUID request){
        return policy.db.queryForObject("select lead from talent_requests where id=?",UUID.class,request);
    }

    void assigned(UUID request){
        for(var user:policy.db.queryForList("select distinct contributor from quote_roles where request_id=?",UUID.class,request))
            notify(user,"Your team work has been assigned","/experts?view=workspace",request);
    }
}
