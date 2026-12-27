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
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.security.core.annotation.AuthenticationPrincipal;

import java.util.*;
import java.util.stream.Collectors;

import static com.produs.talent.TalentPolicy.*;

/** A publication is a new text, not a projection of a private conversation or a customer record. */
@RestController
@RequestMapping("/api/talent/knowledge")
@RequiredArgsConstructor
public class Knowledge {
    private final TalentPolicy policy;
    private final PeerTeams peers;
    private final Contributions contributions;
    private final NotificationService notifications;
    private final UserRepository users;

    public record Text(@NotBlank @Size(max=140) String title,@NotBlank @Size(max=600) String problem,
                       @NotBlank @Size(max=900) String approach,@NotBlank @Size(max=600) String proof,
                       @NotNull @Size(max=1400) String steps) {}
    public record Draft(@NotNull UUID id,long revision,@NotNull UUID service,
                        @Pattern(regexp="QUESTION|ANSWER|EXAMPLE") @NotNull String kind,
                        @Pattern(regexp="PEERS|ENROLLED") @NotNull String audience,
                        @NotNull @Valid Text text,UUID question,Long questionVersion,UUID handoff) {}
    public record Decision(long revision,@NotBlank String action,@Size(max=400) String reason) {}
    public record Credit(String name,String role,Boolean approved) {}
    public record Post(UUID id,long revision,long version,UUID service,String kind,String audience,Text text,
                       UUID question,String state,String feedback,boolean author,boolean contributor,
                       boolean approved,boolean ready,boolean visible,List<Credit> credits,
                       UUID delivery,Long questionVersion) {}
    public record Work(UUID id,String label) {}
    public record Library(boolean enrolled,boolean peer,List<Post> posts,List<Work> deliveries) {}

    private record Person(UUID id,String name,String role,boolean approved,boolean current,UUID contact) {}
    private record Entry(UUID id,long revision,long version,UUID author,String kind,String state,
                         UUID service,String audience,Text text,UUID question,Long questionVersion,
                         UUID handoff,String feedback,boolean active,List<Person> people) {
        boolean joint(){return handoff!=null;}
        boolean ready(){return active && people.size()==(joint()?2:1) && people.stream().allMatch(Person::current);}
        boolean approved(){return people.stream().allMatch(Person::approved);}
        boolean author(UUID actor){return author.equals(actor);}
        Optional<Person> contributor(UUID actor){return people.stream().filter(p->p.id.equals(actor)).findFirst();}
        boolean involved(UUID actor){return author(actor) || contributor(actor).isPresent();}
        boolean visible(Audience reader){
            return state.equals("PUBLISHED") && approved() && ready() && reader.enrolled
                    && (audience.equals("ENROLLED") || reader.peer)
                    && !reader.blocked.contains(author) && people.stream().noneMatch(p->reader.blocked.contains(p.id));
        }
    }
    private record Audience(UUID user,boolean enrolled,boolean peer,Set<UUID> blocked) {}

    private Audience audience(User user) {
        var settings=peers.settings(user).getBody();
        return new Audience(user.getId(),policy.enrolled(user),
                settings.eligible() && settings.preference().teaming(),peers.blocked(user.getId()));
    }

    private static <T> ResponseEntity<T> result(T data) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(data);
    }

    private List<Entry> rows(String where,Object...args) {
        return policy.db.query("""
            select k.*,s.active and s.visible as service_active,c.contributor,c.credit_role,c.display_name,c.approved,
                p.id as profile_id, pref.contact,
                (a.state='VERIFIED' and a.until_date>=current_date and p.active and pref.teaming
                    and a.revision=pref.profile_revision and e.user_id is not null and p.display_name=c.display_name) as current_profile
            from knowledge_posts k join service_modules s on s.id=k.service_id
            left join knowledge_credits c on c.post_id=k.id
            left join expert_profiles p on p.user_id=c.contributor
            left join talent_enrollment e on e.user_id=c.contributor
            left join talent_applications a on a.id=p.id and a.lead=c.contributor and not a.team
            left join peer_preferences pref on pref.profile_id=p.id
            where
            """+where+" order by k.updated desc,k.id,c.credit_role", r->{
            List<Entry> posts=new ArrayList<>();
            while(r.next()){
                UUID id=r.getObject("id",UUID.class);
                if(posts.isEmpty() || !posts.getLast().id.equals(id)){
                    posts.add(new Entry(id,r.getLong("revision"),r.getLong("content_version"),
                            r.getObject("author_id",UUID.class),r.getString("kind"),r.getString("state"),
                            r.getObject("service_id",UUID.class),r.getString("audience"),
                            new Text(r.getString("title"),r.getString("problem"),r.getString("approach"),
                                    r.getString("proof"),r.getString("steps")),
                            r.getObject("question_id",UUID.class),r.getObject("question_version",Long.class),
                            r.getObject("handoff_id",UUID.class),r.getString("feedback"),r.getBoolean("service_active"),
                            new ArrayList<>()));
                }
                UUID person=r.getObject("contributor",UUID.class);
                if(person!=null)posts.getLast().people.add(new Person(person,r.getString("display_name"),
                        r.getString("credit_role"),r.getBoolean("approved"),r.getBoolean("current_profile"),
                        r.getBoolean("contact")?r.getObject("profile_id",UUID.class):null));
            }
            return posts;
        },args);
    }

    private Entry row(UUID id) {
        var posts=rows("k.id=?",id);
        require(posts.size()==1);
        return posts.getFirst();
    }

    private static boolean currentQuestion(Entry p,Map<UUID,Entry> all,Audience reader){
        if(p.question==null)return true;
        var q=all.get(p.question);
        return q!=null && q.version==p.questionVersion && q.visible(reader);
    }

    private Post project(Entry p,Audience reader,boolean moderator,boolean visible) {
        boolean author=p.author(reader.user);
        var person=p.contributor(reader.user);
        boolean privateView=author || person.isPresent() || moderator;
        return new Post(p.id,p.revision,p.version,p.service,p.kind,p.audience,p.text,p.question,p.state,
                privateView?p.feedback:null,author,person.isPresent(),person.map(Person::approved).orElse(false),
                p.ready(),visible,p.people.stream().map(c->
                    new Credit(c.name,c.role,privateView?c.approved:null)).toList(),author?p.handoff:null,p.questionVersion);
    }

    public record Invitation(UUID id,String title,String teamName,UUID profile,long revision) {}

    @GetMapping("/{id}/invitations")
    @Transactional(readOnly=true)
    public ResponseEntity<List<Invitation>> invitations(@AuthenticationPrincipal User actor,@PathVariable UUID id) {
        var p=readable(id,actor);
        if(p.involved(actor.getId()) || p.joint() || p.people.getFirst().contact==null)
            return result(List.of());
        // Reuse exactly the profiles the reader could already invite through their own openings.
        var profile=p.people.getFirst().contact;
        return result(peers.board(actor).getBody().stream()
                .filter(r->r.mine() && r.state().equals("OPEN"))
                .flatMap(r->r.suggestions().stream().filter(s->s.id().equals(profile))
                        .map(s->new Invitation(r.id(),r.opening().title(),r.teamName(),s.id(),s.revision())))
                .toList());
    }

    @GetMapping
    @Transactional(readOnly=true)
    public ResponseEntity<Library> library(@AuthenticationPrincipal User actor){
        var a=audience(actor);
        var posts=rows("""
            k.state<>'REMOVED' and ((k.state='PUBLISHED' and ?=true) or k.author_id=?
              or (k.state<>'DRAFT' and exists(select 1 from knowledge_credits x
                  where x.post_id=k.id and x.contributor=?)))
            """,a.enrolled,a.user,a.user);
        var all=posts.stream().collect(Collectors.toMap(Entry::id,p->p));
        List<Post> visible=new ArrayList<>();
        for(var p:posts) {
            boolean listed=p.visible(a) && currentQuestion(p,all,a);
            if(listed || p.involved(a.user))visible.add(project(p,a,false,listed));
        }
        var deliveries=policy.db.query("""
            select h.id,h.goal from milestone_handoffs h
            join milestone_contributions a on a.id=h.lead_task and a.owner_id=h.owner_id
            join milestone_contributions b on b.id=h.review_task and b.owner_id=h.owner_id
            where h.owner_id=? and h.state='ACCEPTED' and a.state='VERIFIED' and b.state='VERIFIED'
            order by h.updated desc
            """,(r,i)->new Work(r.getObject(1,UUID.class),r.getString(2)),a.user);
        return result(new Library(a.enrolled,a.peer,visible,deliveries));
    }

    private List<Person> credits(UUID author,UUID handoff){
        if(handoff==null){
            var settings=peers.settings(users.findById(author).orElseThrow()).getBody();
            require(settings.eligible() && settings.preference().teaming());
            return List.of(new Person(author,settings.preview().name(),"AUTHOR",true,true,null));
        }
        var pair=policy.db.query("""
            select c.expert_id,c.expert_name,case when h.lead_task=c.id then 'LEAD' else 'REVIEWER' end
            from milestone_handoffs h join milestone_contributions c
              on c.id in (h.lead_task,h.review_task) and c.owner_id=h.owner_id and c.milestone_id=h.milestone_id
            where h.id=? and h.owner_id=? and h.state='ACCEPTED' and c.state='VERIFIED'
            order by 3
            """,(r,i)->new Person(r.getObject(1,UUID.class),r.getString(2),r.getString(3),false,true,null),
            handoff,author);
        require(pair.size()==2);
        return pair;
    }

    static List<String> steps(String text){
        var steps=text.lines().map(String::strip).toList();
        check(!steps.isEmpty() && steps.size()<=8 && steps.stream().allMatch(s->!s.isBlank() && s.length()<=200));
        return steps;
    }

    @PostMapping
    @Transactional
    public UUID save(@AuthenticationPrincipal User actor,@Valid @RequestBody Draft draft){
        policy.lock();
        UUID user=actor.getId();
        check(draft.handoff==null || draft.kind.equals("EXAMPLE"));
        boolean answer=draft.kind.equals("ANSWER");
        check(answer==(draft.question!=null) && answer==(draft.questionVersion!=null));
        if(answer){
            var q=row(draft.question);
            require(q.kind.equals("QUESTION") && q.visible(audience(actor)));
            current(q.service.equals(draft.service) && q.audience.equals(draft.audience)
                    && q.version==draft.questionVersion);
        }
        var t=draft.text;
        if(draft.kind.equals("EXAMPLE") || !t.steps.isEmpty())steps(t.steps);
        check(policy.db.queryForObject("select count(*) from service_modules where id=? and active and visible",
                Integer.class,draft.service)==1);
        var people=credits(user,draft.handoff);
        if(draft.revision==0){
            current(rows("k.id=?",draft.id).isEmpty());
            policy.db.update("""
                insert into knowledge_posts(id,author_id,kind,service_id,audience,title,problem,approach,proof,steps,
                 question_id,question_version,handoff_id,state,content_version,revision)
                values(?,?,?,?,?,?,?,?,?,?,?,?,?,'DRAFT',1,1)
                """,draft.id,user,draft.kind,draft.service,draft.audience,t.title,t.problem,t.approach,t.proof,t.steps,
                draft.question,draft.questionVersion,draft.handoff);
        } else {
            var p=row(draft.id);
            require(p.author(user));
            current(p.revision==draft.revision && Set.of("DRAFT","CONSENT","IN_REVIEW","RETURNED","PUBLISHED").contains(p.state)
                    && p.kind.equals(draft.kind) && Objects.equals(p.handoff,draft.handoff)
                    && Objects.equals(p.question,draft.question) && Objects.equals(p.questionVersion,draft.questionVersion));
            policy.db.update("""
                update knowledge_posts set service_id=?,audience=?,title=?,problem=?,approach=?,proof=?,steps=?,
                    revision=revision+1,content_version=content_version+1,feedback=null,state='DRAFT',updated=current_timestamp
                where id=?
                """,draft.service,draft.audience,t.title,t.problem,t.approach,t.proof,t.steps,draft.id);
            policy.db.update("delete from knowledge_credits where post_id=?",draft.id);
        }
        for(var c:people)policy.db.update("insert into knowledge_credits values(?,?,?,?,?)",
                draft.id,c.id,c.role,c.name,c.approved);
        record(draft.id,draft.revision+1,user,"SAVE",null);
        return draft.id;
    }

    private void record(UUID post,long revision,UUID actor,String action,String note) {
        policy.db.update("insert into knowledge_decisions(post_id,revision,actor_id,action,reason) values(?,?,?,?,?)",
                post,revision,actor,action,note);
    }

    private void notify(UUID recipient,UUID post) {
        notifications.notify(users.findById(recipient).orElseThrow(),null, PlatformNotification.NotificationType.SYSTEM,
                null,"Knowledge update","Open your contribution for details.",
                "/experts?view=knowledge&section=mine&post="+post,"KNOWLEDGE",post,null);
    }

    private void move(Entry p,UUID actor,Decision d,String next,String feedback) {
        current(policy.db.update("""
            update knowledge_posts set state=?,feedback=?,updated=current_timestamp,revision=revision+1
            where id=? and revision=?
            """,next,feedback,p.id,d.revision)==1);
        record(p.id,p.revision+1,actor,d.action,d.reason);
        if(!actor.equals(p.author) && !next.equals("REMOVED"))notify(p.author,p.id);
        if(next.equals("CONSENT") && d.action.equals("SUBMIT"))
            for(var c:p.people)notify(c.id,p.id);
    }

    private static void reason(Decision d) {check(d.reason!=null && !d.reason.isBlank());}

    private void checkQuestion(Entry post) {
        if(post.question==null)return;
        var q=row(post.question);
        current(q.version==post.questionVersion && q.visible(audience(users.findById(post.author).orElseThrow())));
    }

    @PostMapping("/{id}")
    @Transactional
    public void decide(@AuthenticationPrincipal User user,@PathVariable UUID id,@Valid @RequestBody Decision d) {
        policy.lock();
        var p=row(id);
        var actor=user.getId();
        current(d.revision==p.revision && !"REMOVED".equals(p.state));
        String state=switch(d.action){
            case "SUBMIT" -> {
                require(p.author(actor));
                current(p.state.equals("DRAFT") && p.ready());
                checkQuestion(p);
                yield p.joint()?"CONSENT":"IN_REVIEW";
            }
            case "APPROVE" -> {
                require(p.contributor(actor).isPresent());
                current(p.state.equals("CONSENT") && p.ready());
                current(policy.db.update("""
                    update knowledge_credits set approved=true where post_id=? and contributor=? and not approved
                    """,p.id,actor)==1);
                yield row(id).approved()?"IN_REVIEW":"CONSENT";
            }
            case "DECLINE" -> {
                require(p.contributor(actor).isPresent());
                current(p.state.equals("CONSENT"));
                yield "RETURNED";
            }
            case "REMOVE" -> {
                require(p.author(actor) || (p.contributor(actor).isPresent() && !p.state.equals("DRAFT")));
                yield "REMOVED";
            }
            case "APPEAL" -> {
                require(p.author(actor));
                current(p.state.equals("RETURNED") && p.approved() && p.ready()
                        && lastAction(id).equals("RETURN"));
                reason(d);
                yield "APPEALED";
            }
            case "BLOCK","REPORT" -> {
                require(!p.involved(actor));
                requireReadable(p,user);
                if(d.action.equals("BLOCK")){
                    // Block only speakers whose identity was visible, never the anonymous product owner.
                    for(var person:p.people)peers.block(actor,person.id);
                    yield null;
                }
                reason(d);
                yield "REPORTED";
            }
            default -> throw new IllegalArgumentException("Unknown publication decision");
        };
        if(state!=null)move(p,actor,d,state,state.equals("RETURNED")?"A contributor declined this version.":null);
    }

    private String lastAction(UUID id){
        return policy.db.queryForObject("""
            select action from knowledge_decisions where post_id=? order by revision desc limit 1
            """,String.class,id);
    }

    public record Review(Post post,String reason) {}
    private boolean independent(Entry p,UUID actor){
        return !p.involved(actor) && policy.db.queryForObject("""
            select count(*) from knowledge_decisions where post_id=? and actor_id=? and
              (action='REPORT' or (action='RETURN' and ?='APPEALED'))
            """,Integer.class,p.id,actor,p.state)==0;
    }

    @GetMapping("/moderation")
    @PreAuthorize("hasRole('ADMIN')")
    @Transactional(readOnly=true)
    public ResponseEntity<List<Review>> moderation(@AuthenticationPrincipal User user){
        require(user.getRole()==User.UserRole.ADMIN);
        var reader=new Audience(user.getId(),false,false,Set.of());
        var reviews=rows("k.state in ('IN_REVIEW','REPORTED','APPEALED')").stream()
                .filter(p->independent(p,reader.user))
                .map(p->new Review(project(p,reader,true,false),policy.db.queryForObject(
                    "select reason from knowledge_decisions where post_id=? and revision=?",String.class,p.id,p.revision)))
                .toList();
        return result(reviews);
    }

    @PostMapping("/moderation/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    @Transactional
    public void moderate(@AuthenticationPrincipal User user,@PathVariable UUID id,@Valid @RequestBody Decision d) {
        policy.lock();
        var p=row(id);
        require(user.getRole()==User.UserRole.ADMIN && independent(p,user.getId()));
        current(Set.of("IN_REVIEW","REPORTED","APPEALED").contains(p.state) && p.revision==d.revision);
        if("PUBLISH".equals(d.action)){
            current(p.ready() && p.approved());
            checkQuestion(p);
            move(p,user.getId(),d,"PUBLISHED",null);
            if(p.question!=null)notify(row(p.question).author,p.question);
        } else {
            check("RETURN".equals(d.action));
            reason(d);
            move(p,user.getId(),d,"RETURNED",d.reason);
        }
    }

    public record Checklist(UUID id,long revision,UUID milestone,UUID source,String title,List<String> credit,
                            List<String> steps,List<Integer> checked,boolean editable) {}
    public record Copy(@NotNull UUID milestone,long revision) {}
    public record Edit(long revision,@NotBlank @Size(max=1400) String steps,
                       @NotNull @Size(max=8) List<@NotNull @Min(0) @Max(7) Integer> checked) {}

    @GetMapping("/milestones")
    @Transactional(readOnly=true)
    public ResponseEntity<List<Work>> milestones(@AuthenticationPrincipal User user){
        return result(policy.db.query("""
            select m.id,p.name,m.title from milestones m join project_workspaces w on w.id=m.workspace_id
            join package_instances pkg on pkg.id=w.package_instance_id and pkg.owner_id=w.owner_id
            join product_profiles p on p.id=pkg.product_profile_id and p.owner_id=w.owner_id
            where w.owner_id=? and m.status<>'ACCEPTED' and w.status<>'CLOSED' and pkg.status<>'CLOSED'
            order by p.name,m.title
            """,(r,i)->new Work(r.getObject(1,UUID.class),r.getString(2)+" / "+r.getString(3)),user.getId()));
    }

    private Entry readable(UUID id,User actor) {
        var p=row(id);
        requireReadable(p,actor);
        return p;
    }

    private void requireReadable(Entry p,User actor) {
        var reader=audience(actor);
        require(p.visible(reader));
        if(p.question!=null) {
            var parent=row(p.question);
            require(parent.version==p.questionVersion && parent.visible(reader));
        }
    }

    @PostMapping("/{id}/copy")
    @Transactional
    public void copy(@AuthenticationPrincipal User user,@PathVariable UUID id,@Valid @RequestBody Copy request) {
        policy.lock();
        var context=contributions.scope(request.milestone,true);
        require(context.owner().equals(user.getId()));
        var p=readable(id,user);
        current(context.open() && p.revision==request.revision && !p.text.steps.isBlank());
        current(policy.db.queryForObject("select count(*) from milestone_checklists where milestone_id=? and post_id=?",
                Integer.class,request.milestone,id)==0);
        policy.db.update("""
            insert into milestone_checklists(id,owner_id,milestone_id,post_id,source_version,steps,checked,revision)
            values(?,?,?,?,?,?,'-',1)
            """,UUID.randomUUID(),user.getId(),request.milestone,id,p.version,p.text.steps);
    }

    private record Saved(UUID id,UUID reference,long version,long revision,String steps,String checked) {}

    @GetMapping("/milestones/{milestone}")
    @Transactional(readOnly=true)
    public ResponseEntity<List<Checklist>> saved(@AuthenticationPrincipal User user,@PathVariable UUID milestone){
        var scope=contributions.scope(milestone,false);
        require(scope.owner().equals(user.getId()));
        var copies=policy.db.query("select * from milestone_checklists where milestone_id=? and owner_id=?",
            (r,i)->new Saved(r.getObject("id",UUID.class),r.getObject("post_id",UUID.class),
                    r.getLong("source_version"),r.getLong("revision"),r.getString("steps"),r.getString("checked")),
            milestone,user.getId());
        if(copies.isEmpty())return result(List.of());
        var reader=audience(user);
        var sources=rows("""
            k.id in (select post_id from milestone_checklists where milestone_id=?) or
            k.id in (select x.question_id from knowledge_posts x join milestone_checklists c on c.post_id=x.id
                     where c.milestone_id=?)
            """,milestone,milestone).stream().collect(Collectors.toMap(Entry::id,p->p));
        return result(copies.stream().map(c->{
            var p=sources.get(c.reference);
            boolean live=p!=null && p.version==c.version && p.visible(reader) && currentQuestion(p,sources,reader);
            // Never return the withdrawn source or an adapted copy containing pieces of it.
            return new Checklist(c.id,c.revision,milestone,live?p.id:null,live?p.text.title:null,
                    live?p.people.stream().map(Person::name).toList():List.of(),live?steps(c.steps):List.of(),
                    !live || c.checked.equals("-") ? List.of() :
                        Arrays.stream(c.checked.split(",")).map(Integer::parseInt).toList(),scope.open() && live);
        }).toList());
    }

    @PostMapping("/milestones/{milestone}/{id}")
    @Transactional
    public void edit(@AuthenticationPrincipal User user,@PathVariable UUID milestone,@PathVariable UUID id,
                     @Valid @RequestBody Edit change) {
        policy.lock();
        var scope=contributions.scope(milestone,true);
        require(scope.owner().equals(user.getId()));
        var copy=saved(user,milestone).getBody().stream().filter(c->c.id.equals(id)).findFirst().orElse(null);
        require(copy!=null && copy.editable);
        var list=steps(change.steps);
        check(change.checked.stream().allMatch(i->i>=0 && i<list.size()));
        String checked=change.checked.stream().sorted().distinct().map(String::valueOf).collect(Collectors.joining(","));
        current(policy.db.update("""
            update milestone_checklists set steps=?,checked=?,revision=revision+1
            where id=? and owner_id=? and revision=?
            """,String.join("\n",list),checked.isEmpty()?"-":checked,id,user.getId(),change.revision)==1);
    }

    @PostMapping("/milestones/{milestone}/{id}/remove")
    @Transactional
    public void remove(@AuthenticationPrincipal User user,@PathVariable UUID milestone,@PathVariable UUID id,
                       @RequestBody Decision change){
        policy.lock();
        var scope=contributions.scope(milestone,true);
        require(scope.owner().equals(user.getId()));
        current(scope.open() && policy.db.update("""
            delete from milestone_checklists where milestone_id=? and owner_id=? and id=? and revision=?
            """,milestone,user.getId(),id,change.revision)==1);
    }
}
