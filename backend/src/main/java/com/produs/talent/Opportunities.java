package com.produs.talent;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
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

import java.time.LocalDate;
import java.util.*;

import static com.produs.talent.TalentPolicy.*;
import static com.produs.talent.TalentMatching.*;

/** Discover a redacted opportunity. Only the owner can turn a reply into a private quote request. */
@RestController
@RequestMapping("/api/talent/opportunities")
@RequiredArgsConstructor
public class Opportunities {
    private final TalentPolicy policy;
    private final TalentMatching matching;
    private final TalentRequests requests;
    private final TeamCoverage coverage;
    private final ServiceModuleRepository services;
    private final ObjectMapper json;
    private final NotificationService notifications;
    private final UserRepository users;

    public record Publish(@NotNull UUID id,@NotNull @Valid Need need,UUID fixService,
                          @NotNull @Pattern(regexp="speed|journey|recovery") String template,
                          @NotNull @Pattern(regexp="EXPERT|TEAM|EITHER") String audience){}
    public record Card(UUID id,String template,String audience,List<UUID> services,LocalDate due,
                       Integer budget,String currency){}
    public record Option(UUID provider,long revision,String name,boolean team){}
    public record Opening(Card card,List<Option> listings,UUID interest){}
    public record Reply(UUID id,Match profile){}
    public record Mine(Card card,Need brief,UUID fixService,List<Reply> replies,boolean open){}
    public record Signal(@NotNull UUID provider,long revision){}
    public record Pick(@NotNull UUID interest,@NotNull UUID request){}
    private record Ad(UUID owner,Card card){}
    private record Interest(UUID id,UUID provider,long revision){}

    private static <T> ResponseEntity<T> result(T value){
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(value);
    }

    @PostMapping
    @Transactional
    public UUID publish(@AuthenticationPrincipal User actor,@Valid @RequestBody Publish body) {
        policy.lock();
        var n=body.need;
        matching.validate(actor,n);
        check(!n.due().isAfter(LocalDate.now().plusDays(90)));
        check(body.fixService==null || (n.finding()!=null && n.services().contains(body.fixService)));
        var offered=String.join(",",n.services().stream().map(UUID::toString).sorted().toList());
        current(policy.db.queryForObject("""
                select count(*) from release_opportunities where id=? or
                  (owner_id=? and product_id=? and service_ids=? and state='OPEN' and due>=current_date)
                """,Integer.class,body.id,actor.getId(),n.product(),offered)==0);
        try{
            policy.db.update("""
                insert into release_opportunities(id,owner_id,product_id,service_ids,template,audience,due,
                    budget,currency,private_need,fix_service,state) values (?,?,?,?,?,?,?,?,?,?,?,'OPEN')
                """,body.id,actor.getId(),n.product(),offered,body.template,body.audience,n.due(),n.budget(),
                    n.currency(),json.writeValueAsString(n),body.fixService);
        }catch(JsonProcessingException e){throw new IllegalStateException("Could not save the private brief",e);}
        return body.id;
    }

    // Do not even select free text, finding identifiers or product names on a provider read.
    private List<Ad> ads(String where,UUID user) {
        return policy.db.query("""
            select o.owner_id,o.id,o.template,o.audience,o.service_ids,o.due,o.budget,o.currency
            from release_opportunities o join product_profiles p on o.product_id=p.id and o.owner_id=p.owner_id
            where o.state='OPEN' and
            """+where+" order by o.due,o.created",(r,i)->new Ad(r.getObject(1,UUID.class),
                new Card(r.getObject(2,UUID.class),r.getString(3),r.getString(4),ids(r.getString(5)),
                        r.getObject(6,LocalDate.class),r.getObject(7,Integer.class),r.getString(8))),user);
    }

    private boolean active(Card c){
        if(c.due.isBefore(LocalDate.now()))return false;
        var selected=services.findAllById(c.services);
        return selected.size()==c.services.size() && selected.stream().allMatch(s->s.isActive() && s.isVisible());
    }

    private static boolean allowed(Card c,boolean team) {
        return c.audience.equals("EITHER") || c.audience.equals(team?"TEAM":"EXPERT");
    }

    private List<Interest> replies(UUID id,UUID lead){
        return policy.db.query("""
                select id,provider,profile_revision from release_interest where opportunity=?
                """+(lead==null?"":" and lead_id=?"),(r,i)->new Interest(r.getObject(1,UUID.class),
                r.getObject(2,UUID.class),r.getLong(3)),lead==null?new Object[]{id}:new Object[]{id,lead});
    }

    private List<Opening> discover(User actor){
        var user=actor.getId();
        var offers=policy.pool(" and a.lead=?",user);
        var hidden=policy.db.queryForList("""
            select case when blocker=? then blocked else blocker end from peer_blocks where blocker=? or blocked=?
            """,UUID.class,user,user,user);
        List<Opening> out=new ArrayList<>();
        for(var ad:ads("o.owner_id<>? and o.due>=current_date",user)){
            var c=ad.card;
            if(hidden.contains(ad.owner))continue;
            var choices=offers.stream().filter(p->allowed(c,p.team()) && p.services().containsAll(c.services)
                        && !p.starts().isAfter(c.due) && (p.fee()==null || c.budget==null ||
                            !p.currency().equals(c.currency) || p.fee()<=c.budget))
                    .filter(p->TeamCoverage.covered(coverage.places(p,ad.owner,c.services,c.due)))
                    .map(p->new Option(p.id(),p.revision(),p.name(),p.team())).toList();
            if(choices.isEmpty() || !active(c))continue;
            var interest=replies(c.id,user);
            out.add(new Opening(c,choices,interest.isEmpty()?null:interest.getFirst().id));
        }
        return out;
    }

    @GetMapping
    @Transactional(readOnly=true)
    public ResponseEntity<List<Opening>> board(@AuthenticationPrincipal User actor){
        return result(discover(actor));
    }

    @PostMapping("/{id}/interest")
    @Transactional
    public UUID signal(@AuthenticationPrincipal User actor,@PathVariable UUID id,@Valid @RequestBody Signal data){
        policy.lock();
        current(discover(actor).stream().anyMatch(o->o.card.id.equals(id) && o.interest==null &&
                o.listings.stream().anyMatch(p->p.provider.equals(data.provider) && p.revision==data.revision)));
        UUID reply=UUID.randomUUID();
        policy.db.update("insert into release_interest(id,opportunity,provider,lead_id,profile_revision) values(?,?,?,?,?)",
                reply,id,data.provider,actor.getId(),data.revision);
        var owner=policy.db.queryForObject("select owner_id from release_opportunities where id=?",UUID.class,id);
        notifications.notify(users.findById(owner).orElseThrow(),null,PlatformNotification.NotificationType.SYSTEM,
                null,"Interest in a release check","Check the current replies before sending a brief.",
                "/experts?view=notices","RELEASE_OPPORTUNITY",id,null);
        return reply;
    }

    @PostMapping("/{id}/withdraw/{reply}")
    @Transactional
    public void withdraw(@AuthenticationPrincipal User actor,@PathVariable UUID id,@PathVariable UUID reply){
        policy.lock();
        current(policy.db.update("""
                delete from release_interest where opportunity=? and lead_id=? and id=?
                  and exists(select 1 from release_opportunities where id=? and state='OPEN')
                """,id,actor.getId(),reply,id)==1);
    }

    private Mine detail(User owner,Card c) {
        var privateFields=policy.db.queryForMap("""
                select private_need,fix_service from release_opportunities where owner_id=? and id=? and state='OPEN'
                """,owner.getId(),c.id);
        Need n;
        try{n=json.readValue((String)privateFields.get("private_need"),Need.class);}
        catch(JsonProcessingException e){throw new IllegalStateException("Private brief unavailable",e);}
        var replies=replies(c.id,null);
        boolean open=active(c);
        List<Reply> eligible=open && !replies.isEmpty()?matching.ranked(owner,n).stream()
                .filter(p->allowed(c,p.team()))
                .flatMap(p->replies.stream().filter(r->r.provider.equals(p.id()) && r.revision==p.revision())
                    .map(r->new Reply(r.id,p))).toList():List.of();
        return new Mine(c,n,(UUID)privateFields.get("fix_service"),eligible,open);
    }

    @GetMapping("/mine")
    @Transactional(readOnly=true)
    public ResponseEntity<List<Mine>> mine(@AuthenticationPrincipal User actor){
        return result(ads("o.owner_id=?",actor.getId()).stream().map(a->detail(actor,a.card)).toList());
    }

    @PostMapping("/{id}/close")
    @Transactional
    public void close(@AuthenticationPrincipal User actor,@PathVariable UUID id){
        policy.lock();
        current(policy.db.update("""
            update release_opportunities set state='CLOSED' where id=? and owner_id=? and state='OPEN'
            """,id,actor.getId())==1);
    }

    @PostMapping("/{id}/choose")
    @Transactional
    public UUID choose(@AuthenticationPrincipal User actor,@PathVariable UUID id,@Valid @RequestBody Pick pick) {
        policy.lock();
        var ad=ads("o.id=?",id).stream().findFirst().orElse(null);
        require(ad!=null && ad.owner.equals(actor.getId()));
        var mine=detail(actor,ad.card);
        matching.validate(actor,mine.brief);
        var reply=mine.replies.stream().filter(r->r.id.equals(pick.interest)).findFirst().orElse(null);
        current(reply!=null);
        var p=reply.profile;
        var request=requests.create(actor,new TalentRequests.Contact(pick.request,p.id(),p.revision(),
                mine.brief,mine.fixService),p);
        current(policy.db.update("""
                update release_opportunities set state='SENT',request_id=? where id=? and owner_id=? and state='OPEN'
                """,request,id,actor.getId())==1);
        return request;
    }
}
