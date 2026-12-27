package com.produs.talent;

import com.produs.entity.User;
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

/** Voluntary handoffs. A shared note is always authored separately from private task evidence. */
@RestController
@RequiredArgsConstructor
@RequestMapping("/api/talent/contributions")
public class MilestoneHandoffs {
    private final TalentPolicy policy;
    private final Contributions contributions;

    public record Plan(@NotNull UUID id, @NotNull UUID lead, @NotNull UUID reviewer,
                       @NotBlank @Size(max=420) String goal) {}
    public record Change(long revision, @NotBlank String action, @Size(max=900) String note) {}
    public record Event(long revision, String role, String action, String note, LocalDateTime recorded) {}
    public record View(UUID id, long revision, String role, String state, String goal,
                       UUID leadTask, UUID reviewTask, String lead, String reviewer,
                       boolean leadAccepted, boolean reviewAccepted, boolean canDeliver, List<Event> events) {}
    private record Task(UUID id, UUID expert, String name, String state) {
        boolean active() { return Set.of("ACTIVE","SUBMITTED","CHANGES").contains(state); }
        boolean submitted() { return "SUBMITTED".equals(state); }
    }
    private record Pair(UUID id,UUID milestone,UUID owner,Task lead,Task reviewer,String state,
                        long revision,String goal,boolean leadAccepted,boolean reviewAccepted) {
        String role(UUID user) {
            if(owner.equals(user)) return "OWNER";
            if(lead.expert.equals(user)) return "LEAD";
            if(reviewer.expert.equals(user)) return "REVIEWER";
            throw new IllegalStateException("Missing handoff participant");
        }
        boolean ready() { return lead.submitted() && reviewer.submitted(); }
        boolean finished() { return "CLOSED".equals(state) || "ACCEPTED".equals(state); }
    }

    private List<Pair> pairs(String filter,Object... args) {
        return policy.db.query("""
            select h.*, a.expert_id first_expert,a.expert_name first_name,a.state first_state,
                   b.expert_id second_expert,b.expert_name second_name,b.state second_state
            from milestone_handoffs h
            join milestone_contributions a on a.id=h.lead_task and a.owner_id=h.owner_id and a.milestone_id=h.milestone_id
            join milestone_contributions b on b.id=h.review_task and b.owner_id=h.owner_id and b.milestone_id=h.milestone_id
            where
            """ + filter + " order by h.updated desc,h.id", (r,i) -> new Pair(
                r.getObject("id",UUID.class),r.getObject("milestone_id",UUID.class),r.getObject("owner_id",UUID.class),
                new Task(r.getObject("lead_task",UUID.class),r.getObject("first_expert",UUID.class),
                         r.getString("first_name"),r.getString("first_state")),
                new Task(r.getObject("review_task",UUID.class),r.getObject("second_expert",UUID.class),
                         r.getString("second_name"),r.getString("second_state")),
                r.getString("state"),r.getLong("revision"),r.getString("goal"),
                r.getBoolean("lead_accepted"),r.getBoolean("review_accepted")),args);
    }

    private ResponseEntity<List<View>> views(List<Pair> rows, UUID actor) {
        if(rows.isEmpty()) return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(List.of());
        Map<UUID,List<Event>> events=new HashMap<>();
        var ids=rows.stream().map(Pair::id).toList();
        policy.db.query("select * from handoff_events where handoff_id in ("+
            String.join(",", Collections.nCopies(ids.size(),"?"))+") order by revision", r -> {
            events.computeIfAbsent(r.getObject("handoff_id",UUID.class),k->new ArrayList<>()).add(
                    new Event(r.getLong("revision"),r.getString("actor_role"),r.getString("action"),
                            r.getString("note"),r.getTimestamp("recorded").toLocalDateTime()));
        },ids.toArray());
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(rows.stream().map(h -> {
            boolean owner=h.owner.equals(actor);
            boolean visible=owner || (h.leadAccepted && h.reviewAccepted);
            return new View(h.id,h.revision,h.role(actor),h.state,h.goal,
                    owner?h.lead.id:null,owner?h.reviewer.id:null,
                    visible?h.lead.name:null,visible?h.reviewer.name:null,
                    h.leadAccepted,h.reviewAccepted,visible && h.ready(),events.getOrDefault(h.id,List.of())
                            .stream().filter(e -> e.revision<=h.revision).toList());
        }).toList());
    }

    @GetMapping("/milestones/{milestone}/handoffs")
    @Transactional(readOnly=true)
    public ResponseEntity<List<View>> history(@AuthenticationPrincipal User user,@PathVariable UUID milestone) {
        require(contributions.scope(milestone,false).owner().equals(user.getId()));
        return views(pairs("h.milestone_id=? and h.owner_id=?",milestone,user.getId()),user.getId());
    }

    @GetMapping("/{task}/handoffs")
    @Transactional(readOnly=true)
    public ResponseEntity<List<View>> forTask(@AuthenticationPrincipal User user,@PathVariable UUID task) {
        var rows=pairs("""
            h.state not in ('CLOSED','ACCEPTED') and
            ((a.id=? and a.expert_id=?) or (b.id=? and b.expert_id=?))
            """,task,user.getId(),task,user.getId());
        return views(rows.stream().filter(h -> {
            var scope=contributions.scope(h.milestone,false);
            return scope.open() && scope.owner().equals(h.owner) && h.lead.active() && h.reviewer.active();
        }).toList(),user.getId());
    }

    @PostMapping("/milestones/{milestone}/handoffs")
    @Transactional
    public void propose(@AuthenticationPrincipal User user,@PathVariable UUID milestone,@Valid @RequestBody Plan plan) {
        policy.lock();
        var context=contributions.scope(milestone,true);
        require(context.owner().equals(user.getId()));
        current(context.open());
        check(!plan.lead.equals(plan.reviewer) && !plan.goal.isBlank());
        var people=policy.db.queryForList("""
            select distinct expert_id from milestone_contributions
            where milestone_id=? and owner_id=? and id in (?,?) and state in ('ACTIVE','CHANGES','SUBMITTED')
            """,UUID.class,milestone,user.getId(),plan.lead,plan.reviewer);
        current(people.size()==2);
        current(policy.db.queryForObject("""
            select count(*) from milestone_handoffs where id=? or
            (state<>'CLOSED' and (lead_task in (?,?) or review_task in (?,?)))
            """,Integer.class,plan.id,plan.lead,plan.reviewer,plan.lead,plan.reviewer)==0);
        policy.db.update("""
            insert into milestone_handoffs(id,milestone_id,owner_id,lead_task,review_task,goal,state,revision,updated)
            values(?,?,?,?,?,?,'PROPOSED',1,current_timestamp)
            """,plan.id,milestone,user.getId(),plan.lead,plan.reviewer,plan.goal.strip());
        append(policy,plan.id,1,"OWNER","PROPOSE",null);
        notifyOthers(pairs("h.id=?",plan.id).getFirst(),context,user.getId());
    }

    @PostMapping("/handoffs/{id}")
    @Transactional
    public void update(@AuthenticationPrincipal User user,@PathVariable UUID id,@Valid @RequestBody Change change) {
        policy.lock();
        var actor=user.getId();
        var rows=pairs("h.id=? and (h.owner_id=? or a.expert_id=? or b.expert_id=?)",id,actor,actor,actor);
        require(rows.size()==1);
        var h=rows.getFirst();
        var context=contributions.scope(h.milestone,true);
        require(context.owner().equals(h.owner));
        String role=h.role(actor);
        boolean owner="OWNER".equals(role),lead="LEAD".equals(role);
        current(context.open() && !h.finished() && h.revision==change.revision && h.lead.active() && h.reviewer.active());
        boolean join="JOIN".equals(change.action);
        String note=change.note==null ? "" : change.note.strip();
        if(Set.of("JOIN","CLOSE","ACCEPT").contains(change.action)) check(note.isEmpty());
        else check(!note.isEmpty());
        String next=switch(change.action) {
            case "JOIN" -> {
                require(!owner);
                current("PROPOSED".equals(h.state) && !(lead?h.leadAccepted:h.reviewAccepted));
                yield (lead?h.reviewAccepted:h.leadAccepted)?"WORKING":"PROPOSED";
            }
            case "CLOSE" -> "CLOSED";
            case "MESSAGE" -> {
                current(!"PROPOSED".equals(h.state));
                yield h.state;
            }
            case "PASS" -> {
                require(lead);
                current("WORKING".equals(h.state));
                yield "REVIEW";
            }
            case "CHECK" -> {
                require("REVIEWER".equals(role));
                current("REVIEW".equals(h.state));
                yield "READY";
            }
            case "REVISE" -> {
                require(owner || "REVIEWER".equals(role));
                current(owner?"DELIVERED".equals(h.state):"REVIEW".equals(h.state));
                yield "WORKING";
            }
            case "DELIVER" -> {
                require(lead);
                current("READY".equals(h.state) && h.ready());
                yield "DELIVERED";
            }
            case "ACCEPT" -> {
                require(owner);
                current("DELIVERED".equals(h.state) && h.ready());
                yield "ACCEPTED";
            }
            default -> throw new IllegalArgumentException("Unknown handoff action");
        };
        current(policy.db.update("""
            update milestone_handoffs set state=?,lead_accepted=?,review_accepted=?,revision=revision+1,updated=current_timestamp
            where id=? and revision=?
            """,next,h.leadAccepted || (lead && join),h.reviewAccepted || (!lead && join),id,h.revision)==1);
        append(policy,id,h.revision+1,role,change.action,note.isEmpty()?null:note);
        notifyOthers(h,context,actor);
    }

    private void notifyOthers(Pair h,Contributions.Scope context,UUID actor) {
        if(!h.owner.equals(actor))
            contributions.notifyParticipant(h.owner,context,h.milestone,h.lead.id,"Milestone handoff updated");
        for(Task t:List.of(h.lead,h.reviewer)) if(!t.expert.equals(actor))
            contributions.notifyParticipant(t.expert,null,h.milestone,t.id,"Milestone handoff updated");
    }

    // Runs inside the same policy and milestone locks as the independent evidence decision.
    static void reconcile(TalentPolicy policy,UUID task,boolean owner,String outcome) {
        policy.db.query("""
            select id,lead_task,revision,state from milestone_handoffs where (lead_task=? or review_task=?)
            and state not in ('ACCEPTED','CLOSED')
            """,r->{
            current(!"VERIFIED".equals(outcome));
            boolean revision="CHANGES".equals(outcome);
            if(revision && !"DELIVERED".equals(r.getString("state"))) return;
            UUID id=r.getObject("id",UUID.class);
            long rev=r.getLong("revision");
            String role=owner?"OWNER":task.equals(r.getObject("lead_task",UUID.class))?"LEAD":"REVIEWER";
            current(policy.db.update("""
                update milestone_handoffs set state=?,revision=revision+1,updated=current_timestamp
                where id=? and revision=?
                """,revision?"WORKING":"CLOSED",id,rev)==1);
            append(policy,id,rev+1,role,outcome,null);
        },task,task);
    }

    private static void append(TalentPolicy policy,UUID id,long revision,String role,String action,String note) {
        policy.db.update("""
            insert into handoff_events(handoff_id,revision,actor_role,action,note,recorded)
            values(?,?,?,?,?,current_timestamp)
            """,id,revision,role,action,note);
    }
}
