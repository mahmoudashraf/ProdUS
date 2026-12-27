package com.produs.talent;

import com.produs.catalog.ServiceModule;
import com.produs.catalog.ServiceModuleRepository;
import com.produs.entity.User;
import com.produs.packages.*;
import com.produs.repository.UserRepository;
import com.produs.talent.TeamCoverage.Part;
import com.produs.workspace.*;
import jakarta.persistence.EntityManager;
import jakarta.persistence.LockModeType;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import lombok.RequiredArgsConstructor;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.time.*;
import java.util.*;

import static com.produs.talent.TalentMatching.*;
import static com.produs.talent.TalentPolicy.*;
import static com.produs.workspace.WorkspaceController.*;

@RestController
@RequestMapping("/api/talent/requests")
@RequiredArgsConstructor
public class TalentRequests {
    private final TalentPolicy policy;
    private final com.produs.notifications.NotificationService notifications;
    private final TalentMatching matching;
    private final TeamCoverage coverage;
    private final com.produs.journey.ExpertFindingFix fixes;
    private final WorkspaceController workspace;
    private final ProjectWorkspaceRepository spaces;
    private final PackageModuleRepository modules;
    private final ServiceModuleRepository catalog;
    private final UserRepository users;
    private final EntityManager em;

    public record Contact(@NotNull UUID id,@NotNull UUID provider,long revision,@Valid @NotNull Need need,UUID fixService) {
        public Contact(UUID id,UUID provider,long revision,Need need){this(id,provider,revision,need,null);}
    }
    public record Action(@NotBlank String action,long revision,@Size(max=1000) String scope,
                  @Min(1) @Max(100000000) Integer total, LocalDate validUntil, UUID workspace,
                  @Size(max=120) String newWorkspace,@Size(max=1600) String delivery,@Size(max=500) String response,
                  @Size(max=6) List<@Valid @NotNull Part> parts) {
        public Action(String action,long revision,String scope,Integer total,LocalDate validUntil,UUID workspace,
                      String newWorkspace,String delivery,String response){
            this(action,revision,scope,total,validUntil,workspace,newWorkspace,delivery,response,null);
        }
    }
    public record Work(UUID id,boolean mine,UUID product,String finding,UUID workspace,String name, List<String> services,
                String outcome,String proof,String stack,LocalDate due,Integer budget,String currency,String state,String scope,
                Integer total,LocalDate validUntil,String delivery,String response,long revision,boolean available,String fixService,
                boolean team,LocalDateTime created,List<TeamCoverage.Place> choices,List<TeamCoverage.Credit> roles,
                String quotedLead) {}
    public record Activity(long revision,String action,LocalDateTime recorded,String detail) {}

    private static final String SELECT="""
            select w.*,a.team from talent_requests w join talent_applications a on a.id=w.candidate
            join product_profiles p on p.id=w.product_id and p.owner_id=w.owner_id
            where (w.owner_id=? or w.lead=?)
            """;

    @GetMapping
    public List<Work> list(@AuthenticationPrincipal User user){
        return policy.db.query(SELECT+" order by w.created desc",(r,i)->{
            boolean mine=user.getId().equals(r.getObject("owner_id",UUID.class));
            var services=ids(r.getString("service_ids"));
            var due=r.getObject("due",LocalDate.class);
            var provider=r.getObject("candidate",UUID.class);
            var version=r.getLong("provider_revision");
            var id=r.getObject("id",UUID.class);
            var owner=r.getObject("owner_id",UUID.class);
            var state=r.getString("state");
            boolean team=r.getBoolean("team");
            var candidate=policy.pool("""
                    and a.id=? and a.revision=? and not exists(select 1 from peer_blocks b
                        where (b.blocker=a.lead and b.blocked=?) or (b.blocked=a.lead and b.blocker=?))
                    """,provider,version,owner,owner).stream().filter(c->!c.starts().isAfter(due)
                    && c.services().containsAll(services)).findFirst().orElse(null);
            List<TeamCoverage.Place> places=team && candidate!=null && Set.of("SENT","TEAM_REVIEW","QUOTED").contains(state)
                    ?coverage.places(candidate,owner,services,due):List.of();
            boolean available=!due.isBefore(LocalDate.now()) && candidate!=null && (!team ||
                    (places.size()==services.size() && ("SENT".equals(state)?TeamCoverage.covered(places):coverage.intact(id,places))));
            boolean pending=Set.of("TEAM_REVIEW","QUOTED").contains(state);
            boolean hide=team && mine && (pending && (!available || state.equals("TEAM_REVIEW"))
                    || Set.of("DECLINED","CANCELLED").contains(state));
            return new Work(id,mine,mine?r.getObject("product_id",UUID.class):null,
                    mine?r.getString("finding"):null,mine?r.getObject("workspace_id",UUID.class):null,r.getString("provider_name"),
                    catalog.findAllById(services).stream().map(ServiceModule::getName).toList(),r.getString("outcome"),
                    r.getString("proof"),r.getString("stack"),due,r.getObject("budget",Integer.class),
                    r.getString("currency"),state,hide?null:r.getString("scope"),hide?null:r.getObject("total",Integer.class),
                    hide?null:r.getObject("valid_until",LocalDate.class),r.getString("delivery"),r.getString("response"),
                    r.getLong("revision"),available,mine && r.getObject("fix_service_id")!=null
                            ?catalog.findById(r.getObject("fix_service_id",UUID.class)).map(ServiceModule::getName).orElse(null):null,
                    team,r.getObject("created",LocalDateTime.class),
                    !mine && state.equals("SENT")?places:List.of(),team && !hide?coverage.credits(id):List.of(),
                    hide?null:r.getString("quoted_lead_name"));
        },user.getId(),user.getId());
    }

    @GetMapping("/{id}/activity")
    public List<Activity> activity(@AuthenticationPrincipal User user,@PathVariable UUID id) {
        require(policy.db.queryForList(SELECT+" and w.id=?",user.getId(),user.getId(),id).size()==1);
        return policy.db.query("""
                select revision,action,recorded,detail from talent_activity
                where request_id=? order by revision desc
                """,(r,i)->new Activity(r.getLong("revision"),r.getString("action"),
                r.getObject("recorded",LocalDateTime.class),r.getString("detail")),id);
    }

    private void recordActivity(UUID id,long revision,String action,String detail) {
        policy.db.update("insert into talent_activity(request_id,revision,action,detail) values (?,?,?,?)",
                id,revision,action,detail);
    }

    @PostMapping
    @Transactional
    public UUID send(@AuthenticationPrincipal User user,@RequestBody @Valid Contact contact) {
        policy.lock();
        var n=contact.need();
        var provider=matching.match(user,n).stream().filter(m->m.id().equals(contact.provider())
                && m.revision()==contact.revision()).findFirst().orElse(null);
        current(provider!=null);
        return create(user,contact,provider);
    }

    // Also used by the locked opportunity selection, which rechecks the exact interested provider.
    UUID create(User user,Contact contact,Match provider) {
        var n=contact.need();
        if(contact.fixService()!=null){
            check(n.finding()!=null && n.services().contains(contact.fixService()));
            fixes.validate(user,n.product(),n.finding());
        }
        var c=policy.pool(" and a.id=?",provider.id()).getFirst();
        String services=String.join(",",n.services().stream().map(UUID::toString).sorted().toList());
        current(policy.db.queryForObject("""
                select count(*) from talent_requests where id=? or
                 (owner_id=? and product_id=? and candidate=? and service_ids=?
                  and state in ('SENT','TEAM_REVIEW','QUOTED','ASSIGNED','DELIVERED'))
                """,Integer.class,contact.id(),user.getId(),n.product(),c.id(),services)==0);
        policy.db.update("""
                insert into talent_requests (id,owner_id,product_id,candidate,lead,provider_name,provider_revision,
                    service_ids,outcome,proof,stack,due,budget,currency,finding,fix_service_id,state,created,revision)
                values (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'SENT',current_timestamp,1)
                """,contact.id(),user.getId(),n.product(),c.id(),c.lead(),c.name(),c.revision(),services,
                n.outcome().strip(),n.proof().strip(),n.stack(),n.due(),n.budget(),n.currency(),n.finding(),contact.fixService());
        recordActivity(contact.id(),1,"SEND",null);
        notifyRequest(c.lead(),contact.id(),"New service request");
        return contact.id();
    }

    @PostMapping("/{id}")
    @Transactional
    public void act(@AuthenticationPrincipal User user,@PathVariable UUID id,@Valid @RequestBody Action action){
        policy.lock();
        var rows=policy.db.queryForList(SELECT+" and w.id=?",user.getId(),user.getId(),id);
        require(rows.size()==1);
        var w=rows.getFirst();
        boolean mine=user.getId().equals(w.get("owner_id"));
        String state=(String)w.get("state");
        current(action.revision()==(long)w.get("revision"));
        LocalDate due=policy.db.queryForObject("select due from talent_requests where id=?",LocalDate.class,id);
        var services=ids((String)w.get("service_ids"));
        Candidate provider=null;
        check(action.parts()==null || "QUOTE".equals(action.action()));
        if(Set.of("QUOTE","ASSIGN").contains(action.action())){
            current(policy.db.queryForObject("""
                    select count(*) from peer_blocks where (blocker=? and blocked=?) or (blocker=? and blocked=?)
                    """,Integer.class,w.get("lead"),w.get("owner_id"),w.get("owner_id"),w.get("lead"))==0);
            provider=policy.pool(" and a.id=? and a.lead=? and a.revision=?",
                    w.get("candidate"),w.get("lead"),w.get("provider_revision")).stream()
                    .filter(c->c.services().containsAll(services) && !c.starts().isAfter(due)).findFirst().orElse(null);
            current(!due.isBefore(LocalDate.now()) && provider!=null);
            var selected=catalog.findAllById(services);
            current(selected.size()==services.size() && selected.stream().allMatch(m->m.isActive() && m.isVisible()));
        }
        String after=switch(action.action()){
            case "QUOTE" -> {
                require(!mine);
                current("SENT".equals(state));
                check(action.scope()!=null && !action.scope().isBlank() && action.total()!=null && action.total()>0
                        && action.validUntil()!=null && !action.validUntil().isBefore(LocalDate.now())
                        && !action.validUntil().isAfter(due) && (w.get("budget")==null || action.total()<=(int)w.get("budget")));
                var parts=action.parts()==null ? List.<TeamCoverage.Part>of():action.parts();
                coverage.propose(id,provider,(UUID)w.get("owner_id"),services,due,parts);
                policy.db.update("update talent_requests set scope=?,total=?,valid_until=?,quoted_lead_name=? where id=?",
                        action.scope(),action.total(),action.validUntil(),provider.team()?provider.leadName():null,id);
                yield parts.isEmpty()?"QUOTED":"TEAM_REVIEW";
            }
            case "ASSIGN" -> {
                require(mine);
                current("QUOTED".equals(state) && !policy.db.queryForObject(
                        "select valid_until from talent_requests where id=?",LocalDate.class,id).isBefore(LocalDate.now()));
                var product=(UUID)w.get("product_id");
                if(provider.team()){
                    var places=coverage.places(provider,user.getId(),services,due);
                    current(places.size()==services.size() && coverage.intact(id,places)
                            && coverage.credits(id).stream().allMatch(TeamCoverage.Credit::agreed));
                    coverage.assigned(id);
                }
                var destination=action.workspace();
                if(w.get("fix_service_id") instanceof UUID primary) {
                    current(services.contains(primary));
                    destination=fixes.assign(user,product,(String)w.get("finding"),primary,destination,action.newWorkspace(),
                            (String)w.get("outcome"),(String)w.get("proof"),id);
                } else check(destination==null || action.newWorkspace()==null);
                var target=assign(user,product,(UUID)w.get("lead"),services,destination,action.newWorkspace(),id);
                policy.db.update("update talent_requests set workspace_id=? where id=?",target,id);
                yield "ASSIGNED";
            }
            case "CANCEL","DECLINE" -> {
                require(mine==action.action().equals("CANCEL"));
                current(Set.of("SENT","TEAM_REVIEW","QUOTED").contains(state));
                yield mine?"CANCELLED":"DECLINED";
            }
            case "DELIVER" -> {
                require(!mine);
                current("ASSIGNED".equals(state));
                current(coverage.credits(id).stream().allMatch(c->c.evidence()!=null));
                check(action.delivery()!=null && !action.delivery().isBlank());
                policy.db.update("update talent_requests set delivery=? where id=?",action.delivery(),id);
                yield "DELIVERED";
            }
            case "REVISE","ACCEPT" -> {
                require(mine);
                current("DELIVERED".equals(state));
                check(action.response()!=null && !action.response().isBlank());
                policy.db.update("update talent_requests set response=? where id=?",action.response(),id);
                yield "ACCEPT".equals(action.action())?"ACCEPTED":"ASSIGNED";
            }
            default -> throw new IllegalArgumentException("Unknown action");
        };
        current(policy.db.update("update talent_requests set state=?,revision=revision+1 where id=? and revision=?",
                after,id,action.revision())==1);
        if(after.equals("TEAM_REVIEW")){
            recordActivity(id,action.revision()+1,"TEAM_REVIEW",null);
            return;
        }
        recordActivity(id,action.revision()+1,action.action(),switch(action.action()){
            case "QUOTE" -> action.scope();
            case "DELIVER" -> action.delivery();
            case "REVISE","ACCEPT" -> action.response();
            default -> null;
        });
        notifyRequest((UUID)w.get(mine?"lead":"owner_id"),id,"Service request updated");
    }

    private void notifyRequest(UUID user,UUID id,String title) {
        notifications.notify(users.findById(user).orElseThrow(),null,
                com.produs.notifications.PlatformNotification.NotificationType.SYSTEM,null,title,
                "Open your service requests for details.","/experts?view=requests&request="+id,"TALENT_REQUEST",id,null);
    }

    // A named service owner is not a workspace participant. No roster, source or scanner access is granted.
    private UUID assign(User user,UUID product,UUID lead,List<UUID> services,UUID id,String newName,UUID request){
        if(id==null){
            check(newName!=null && !newName.isBlank());
            id=workspace.create(user,new WorkspaceRequest(null,product,newName.strip(),null)).id();
            em.flush();
        }
        var space=spaces.lockForAssignment(id).orElseThrow();
        var plan=space.getPackageInstance();
        require(space.getOwner().getId().equals(user.getId()) && plan.getOwner().getId().equals(user.getId())
                && plan.getProductProfile().getId().equals(product));
        current(space.getStatus()!=ProjectWorkspace.WorkspaceStatus.CLOSED && plan.getStatus()!=PackageInstance.PackageStatus.CLOSED);
        var provider=users.findById(lead).orElseThrow();
        for(var service:services){
            var existing=modules.findByPackageInstanceIdAndServiceModuleId(plan.getId(),service);
            if(existing.isEmpty()){
                workspace.addService(user,id,new WorkspaceServiceRequest(service,true,"Agreed expert brief",true,false,List.of(),false));
                em.flush();
            }
            var module=existing.orElseGet(()->modules.findByPackageInstanceIdAndServiceModuleId(plan.getId(),service).orElseThrow());
            em.refresh(module,LockModeType.PESSIMISTIC_WRITE);
            current(module.getOwner()==null || module.getOwner().getId().equals(lead));
            module.setOwner(provider);
            module.setOwnerAssignedAt(LocalDateTime.now());
            module.setOwnerAssignedBy(user);
            module.setOwnerNote("Agreed request "+request);
        }
        return id;
    }
}
