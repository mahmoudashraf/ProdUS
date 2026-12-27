package com.produs.talent;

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

import java.time.LocalDateTime;
import java.util.*;

import static com.produs.talent.TalentPolicy.*;

/** An invitation shares a frozen task, not a workspace membership or a commercial request. */
@RestController
@RequestMapping("/api/talent/contributions")
@RequiredArgsConstructor
public class Contributions {
    private final TalentPolicy policy;
    private final UserRepository users;
    private final NotificationService notifications;

    public record Invite(@NotNull UUID id, @NotNull UUID profile, long profileRevision,
                         @NotBlank String title, @NotBlank @Size(max=180) String task,
                         @NotBlank @Size(max=500) String proof) {}
    public record Decision(long revision, @NotBlank String action, @Size(max=1600) String note) {}
    public record Expert(UUID id, long revision, String name, String headline, String skills, boolean teammate) {}
    public record Event(long revision, String action, String note, LocalDateTime recorded) {}
    public record Item(UUID id, String title, String expert, String task, String proof, String state,
                       long revision, boolean open, List<Event> events, int participants, int verified) {}
    public record Board(boolean open, List<Expert> experts, List<Item> items) {}

    record Scope(UUID owner, UUID workspace, UUID product, String title, boolean open) {}
    private record Entry(UUID id, UUID milestone, UUID owner, UUID expert, UUID profile, long profileRevision,
                         String state, long revision) {}
    private static final Set<String> ENDED = Set.of("DECLINED","REMOVED","WITHDRAWN");
    private static final Set<String> PARTICIPATING = Set.of("ACTIVE","SUBMITTED","CHANGES","VERIFIED");

    // Do not expose a changed milestone title, product, workspace, or other contributors' evidence.
    private static final String SELECT = """
        select c.*, m.status as milestone_status, w.status as workspace_status, p.status as package_status,
               e.revision as event_revision, e.action, e.note, e.recorded, progress.participants, progress.verified
        from milestone_contributions c join milestones m on m.id=c.milestone_id
        join project_workspaces w on w.id=m.workspace_id and w.owner_id=c.owner_id
        join package_instances p on p.id=w.package_instance_id and p.owner_id=c.owner_id
        join product_profiles product on product.id=p.product_profile_id and product.owner_id=c.owner_id
        join contribution_events e on e.contribution_id=c.id
        left join (
            select milestone_id, owner_id, count(*) participants,
                   count(case when state='VERIFIED' then 1 end) verified
            from milestone_contributions where state in ('ACTIVE','SUBMITTED','CHANGES','VERIFIED')
            group by milestone_id,owner_id
        ) progress on progress.milestone_id=c.milestone_id and progress.owner_id=c.owner_id
            and c.state in ('ACTIVE','SUBMITTED','CHANGES','VERIFIED')
        """;
    Scope scope(UUID milestone, boolean lock) {
        var result = policy.db.query("""
            select w.owner_id, w.id, p.product_profile_id, m.title, m.status, w.status, p.status
            from milestones m join project_workspaces w on w.id=m.workspace_id
            join package_instances p on p.id=w.package_instance_id and p.owner_id=w.owner_id
            join product_profiles product on product.id=p.product_profile_id and product.owner_id=w.owner_id
            where m.id=?
            """ + (lock ? " for update" : ""), (r,i) ->
            new Scope(r.getObject(1,UUID.class),r.getObject(2,UUID.class),r.getObject(3,UUID.class),
                r.getString(4), open(r.getString(5),r.getString(6),r.getString(7))), milestone);
        require(result.size()==1);
        return result.getFirst();
    }
    private static boolean open(String milestone, String workspace, String plan) {
        return !"ACCEPTED".equals(milestone) && !"CLOSED".equals(workspace) && !"CLOSED".equals(plan);
    }

    private List<Candidate> teammates(UUID owner) {
        return policy.rows("""
            join peer_preferences pref on pref.profile_id=a.id and pref.profile_revision=a.revision
            where not a.team and a.lead<>? and a.id=p.id and a.state='VERIFIED' and p.active
            and pref.teaming and pref.teammate_requests and a.starts<=current_date and a.until_date>=current_date
            and p.availability in ('AVAILABLE','LIMITED')
            and exists(select 1 from team_members them
              join teams team on team.id=them.team_id and team.active and team.verification_status<>'SUSPENDED'
              join team_members me on me.team_id=team.id and me.active and me.user_id=?
              where them.active and them.user_id=a.lead
                and (them.roster_only or them.user_id=team.manager_id)
                and (me.roster_only or me.user_id=team.manager_id))
            and not exists(select 1 from peer_blocks b where (b.blocker=? and b.blocked=a.lead)
              or (b.blocked=? and b.blocker=a.lead))
            """,owner,owner,owner,owner).stream().filter(c->c.remaining()>0).toList();
    }

    // Roster contacts are not market recommendations. Do not export their rates, team list or portfolio.
    private Map<UUID,Expert> available(UUID owner) {
        var available=new LinkedHashMap<UUID,Expert>();
        for(var c:teammates(owner))
            available.put(c.lead(),new Expert(c.id(),c.revision(),c.name(),c.headline(),c.skills(),true));
        for(var c:policy.pool("""
                and not a.team and a.lead<>? and a.starts<=current_date
                and not exists(select 1 from peer_blocks b where (b.blocker=? and b.blocked=a.lead)
                  or (b.blocked=? and b.blocker=a.lead))
                """,owner,owner,owner))
            available.putIfAbsent(c.lead(),new Expert(c.id(),c.revision(),c.name(),c.headline(),c.skills(),false));
        return available;
    }

    private List<Item> items(String filter, Object... params) {
        return policy.db.query(SELECT + filter + " order by c.updated desc,c.id,e.revision", r -> {
            var items = new ArrayList<Item>();
            while (r.next()) {
                UUID id = r.getObject("id", UUID.class);
                if (items.isEmpty() || !id.equals(items.getLast().id)) {
                    boolean open = open(r.getString("milestone_status"),r.getString("workspace_status"),
                            r.getString("package_status"));
                    items.add(new Item(id,r.getString("shared_title"),r.getString("expert_name"),
                            r.getString("task"),r.getString("proof"),r.getString("state"),r.getLong("revision"),
                            open,new ArrayList<>(),r.getInt("participants"),r.getInt("verified")));
                }
                items.getLast().events.add(new Event(r.getLong("event_revision"),r.getString("action"),
                        r.getString("note"),r.getTimestamp("recorded").toLocalDateTime()));
            }
            return items;
        },params);
    }

    @GetMapping("/mine")
    @Transactional(readOnly=true)
    public ResponseEntity<List<Item>> mine(@AuthenticationPrincipal User user) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(items("""
            where c.expert_id=? and c.state not in ('DECLINED','REMOVED','WITHDRAWN')
            and (c.state='VERIFIED' or (m.status<>'ACCEPTED' and w.status<>'CLOSED' and p.status<>'CLOSED'))
            """,user.getId()));
    }

    @GetMapping("/milestones/{milestone}")
    @Transactional(readOnly=true)
    public ResponseEntity<Board> board(@AuthenticationPrincipal User user,@PathVariable UUID milestone) {
        var context = scope(milestone,false);
        require(context.owner.equals(user.getId()));
        var rows = items(" where c.milestone_id=? and c.owner_id=?",milestone,user.getId());
        var taken = policy.db.queryForList("""
            select expert_id from milestone_contributions where milestone_id=? and owner_id=?
            and state not in ('DECLINED','REMOVED','WITHDRAWN')
            """,UUID.class,milestone,user.getId());
        var experts = context.open ? available(user.getId()).entrySet().stream()
                .filter(c -> !taken.contains(c.getKey())).map(Map.Entry::getValue).toList()
                : List.<Expert>of();
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(new Board(context.open,experts,rows));
    }

    @PostMapping("/milestones/{milestone}")
    @Transactional
    public void invite(@AuthenticationPrincipal User user,@PathVariable UUID milestone,
                       @Valid @RequestBody Invite request) {
        policy.lock();
        var context = scope(milestone,true);
        require(context.owner.equals(user.getId()));
        current(context.open && context.title.equals(request.title));
        var entry = available(user.getId()).entrySet().stream()
                .filter(c -> c.getValue().id.equals(request.profile) && c.getValue().revision==request.profileRevision)
                .findFirst().orElse(null);
        current(entry!=null);
        var expert=entry.getValue();
        UUID participant=entry.getKey();
        current(policy.db.queryForObject("""
            select count(*) from milestone_contributions where id=? or
            (milestone_id=? and expert_id=? and state not in ('DECLINED','REMOVED','WITHDRAWN'))
            """,Integer.class,request.id,milestone,participant)==0);
        policy.db.update("""
            insert into milestone_contributions (id,milestone_id,owner_id,expert_id,profile_id,profile_revision,
              expert_name,shared_title,task,proof,state,revision,updated)
            values (?,?,?,?,?,?,?,?,?,?,'INVITED',1,current_timestamp)
            """,request.id,milestone,user.getId(),participant,expert.id(),expert.revision(),
                expert.name(),context.title,request.task.strip(),request.proof.strip());
        recordEvent(request.id,1,user.getId(),"INVITE",null,participant,null,milestone);
    }

    @PostMapping("/{id}")
    @Transactional
    public void decide(@AuthenticationPrincipal User user,@PathVariable UUID id,@Valid @RequestBody Decision d) {
        policy.lock();
        var entries = policy.db.query("""
            select * from milestone_contributions where id=? and (owner_id=? or expert_id=?)
            """,(r,i)->new Entry(id,r.getObject("milestone_id",UUID.class),r.getObject("owner_id",UUID.class),
                r.getObject("expert_id",UUID.class),r.getObject("profile_id",UUID.class),r.getLong("profile_revision"),
                r.getString("state"),r.getLong("revision")),id,user.getId(),user.getId());
        require(entries.size()==1);
        var item = entries.getFirst();
        var context = scope(item.milestone,true);
        require(context.owner.equals(item.owner));
        boolean owner = item.owner.equals(user.getId());
        current(item.revision==d.revision && !ENDED.contains(item.state) && !"VERIFIED".equals(item.state));
        current(context.open || "REMOVE".equals(d.action));
        String note = d.note==null ? "" : d.note.strip();
        String next = switch(d.action) {
            case "ACCEPT","DECLINE" -> {
                require(!owner);
                current("INVITED".equals(item.state));
                if("DECLINE".equals(d.action)) yield "DECLINED";
                var expert=available(item.owner).get(item.expert);
                current(expert!=null && expert.id.equals(item.profile) && expert.revision==item.profileRevision);
                yield "ACTIVE";
            }
            case "SUBMIT" -> {
                require(!owner);
                current("ACTIVE".equals(item.state) || "CHANGES".equals(item.state));
                check(!note.isBlank());
                yield "SUBMITTED";
            }
            case "VERIFY","REVISE" -> {
                require(owner);
                current("SUBMITTED".equals(item.state));
                check(!note.isBlank());
                yield "VERIFY".equals(d.action) ? "VERIFIED" : "CHANGES";
            }
            case "WITHDRAW" -> {
                require(!owner);
                current(PARTICIPATING.contains(item.state));
                yield "WITHDRAWN";
            }
            case "REMOVE" -> {
                require(owner);
                yield "REMOVED";
            }
            default -> throw new IllegalArgumentException("Unknown contribution action");
        };
        if (Set.of("REMOVED","WITHDRAWN","VERIFIED","CHANGES").contains(next))
            MilestoneHandoffs.reconcile(policy,id,owner,next);
        current(policy.db.update("""
            update milestone_contributions set state=?, revision=revision+1, updated=current_timestamp
            where id=? and revision=?
            """,next,id,d.revision)==1);
        recordEvent(id,d.revision+1,user.getId(),d.action,
                Set.of("SUBMIT","VERIFY","REVISE").contains(d.action) ? note : null,
                owner ? item.expert : item.owner, owner ? null : context, item.milestone);
    }

    private void recordEvent(UUID id,long revision,UUID actor,String action,String note,
                             UUID recipient,Scope ownerView,UUID milestone) {
        policy.db.update("""
            insert into contribution_events (contribution_id,revision,actor_id,action,note,recorded)
            values(?,?,?,?,?,current_timestamp)
            """,id,revision,actor,action,note);
        notifyParticipant(recipient,ownerView,milestone,id,
                "INVITE".equals(action) ? "New milestone invitation" : "Milestone contribution updated");
    }

    void notifyParticipant(UUID recipient,Scope ownerView,UUID milestone,UUID id,String title) {
        String url = ownerView==null ? "/experts?view=workspace&contribution="+id
                : "/products/"+ownerView.product+"?tab=workspaces&workspace="+ownerView.workspace
                +"&workspaceView=proof&workspaceProofView=steps&milestone="+milestone;
        notifications.notify(users.findById(recipient).orElseThrow(),null,
                PlatformNotification.NotificationType.SYSTEM,null,
                title,
                "Open your work for details.",url,"CONTRIBUTION",id,null);
    }
}
