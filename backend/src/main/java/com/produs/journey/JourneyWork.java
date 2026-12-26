package com.produs.journey;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.*;
import com.produs.entity.User;
import com.produs.review.ReviewObservation;
import com.produs.workspace.WorkspaceController;
import jakarta.persistence.EntityManager;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import java.util.*;
import static com.produs.journey.JourneyData.*;
import static com.produs.journey.JourneyStore.*;

@Service @RequiredArgsConstructor
class JourneyWork {
    private final JdbcTemplate db;
    private final ReviewObservation observations;
    private final WorkspaceController workspaces;
    private final EntityManager em;

    List<Map<String,Object>> productFindings(User owner, UUID product, ObjectNode response) {
        var reports = observations.saved(owner,product);
        if (!reports.isEmpty()) response.set("savedReviews",JSON.valueToTree(reports));
        return reports;
    }

    UUID createWorkspace(User owner, UUID product, String name) {
        var created=workspaces.create(owner,new WorkspaceController.WorkspaceRequest(null,product,name,null));
        em.flush();
        return created.id();
    }

    ObjectNode acceptCheck(User user, Journal journal, ObjectNode data) {
        allow(journal.product()!=null);
        var report=observations.completedRecheck(user,journal.product(),id(data,"review"));
        return JourneyFixChecks.accept(journal,data,JSON.valueToTree(report));
    }

    ObjectNode linkedMilestones(Journal j){
        var result=obj();
        if(j.product()==null)return result;
        var linked=new HashMap<UUID,JsonNode>();
        for(var e:j.entries()) if(e.kind().equals("apply")){
            for(var step:e.data().path("steps")){
                var receipt=e.data().path("receipts").path(step.path("ref").asText());
                for(var milestone:receipt.path("milestones"))
                    linked.put(UUID.fromString(milestone.asText()),step);
            }
        }
        if(linked.isEmpty())return result;
        // The receipt is history, not continuing authority to read a reassigned workspace.
        db.query("""
            select m.id,m.workspace_id,m.title,m.description,m.status
            from milestones m join project_workspaces w on w.id=m.workspace_id
            join package_instances p on p.id=w.package_instance_id
            where w.owner_id=? and p.owner_id=? and p.product_profile_id=? and w.status<>'CLOSED'
            """,r->{
                var key=r.getObject(1,UUID.class);
                var step=linked.get(key);
                if(step==null||!step.path("workspace").asText().equals(r.getString(2)))return;
                var expected=step.has("expectedMilestone")?step.get("expectedMilestone"):step;
                boolean changed=!expected.path("title").asText().equals(r.getString(3))
                        ||!expected.path("proof").asText().equals(r.getString(4));
                result.set(key.toString(),obj("title",r.getString(3),"status",r.getString(5),"changed",changed));
            },j.owner(),j.owner(),j.product());
        return result;
    }

    // An assignment survives a rename, but never follows a replacement service,
    // a transferred workspace or a similarly named task in a different product.
    ObjectNode linkedServices(Journal j) {
        var links = obj();
        if (j.product() == null || j.last("apply") == null) return links;
        record Assignment(String workspace, String packageId, String module, String service) {}
        var active = new HashMap<Assignment,ObjectNode>();
        db.query("""
            select w.id,p.id,m.id,s.id,w.name,s.name,u.first_name,u.last_name,u.id,s.price_range,s.timeline_range
            from project_workspaces w join package_instances p on p.id=w.package_instance_id
            join package_modules m on m.package_instance_id=p.id
            join service_modules s on s.id=m.service_module_id
            left join users u on u.id=m.owner_id
            where w.owner_id=? and p.owner_id=? and p.product_profile_id=? and w.status<>'CLOSED'
            """, r -> {
                var key = new Assignment(r.getString(1),r.getString(2),r.getString(3),r.getString(4));
                String lead=null;
                if (r.getString(9)!=null) {
                    var name=(Objects.toString(r.getString(7),"")+" "+Objects.toString(r.getString(8),"")).strip();
                    lead=j.owner().toString().equalsIgnoreCase(r.getString(9)) ? "You" :
                            name.isBlank() ? "Workspace member" : name;
                }
                active.put(key, obj("workspace",key.workspace(),"module",key.module(),"service",key.service(),
                        "workspaceName",r.getString(5),"serviceName",r.getString(6),
                        "estimate",r.getString(10),"timeline",r.getString(11),
                        "lead",lead));
            }, j.owner(),j.owner(),j.product());
        for (var e : j.entries()) if (e.kind().equals("apply")) {
            for (var step : e.data().path("steps")) {
                String ref = step.path("ref").asText();
                var receipt = e.data().path("receipts").path(ref);
                if (!"assigned".equals(receipt.path("state").asText()) ||
                        !receipt.path("workspace").equals(step.path("workspace"))) continue;
                var key = new Assignment(step.path("workspace").asText(),step.path("packageId").asText(),
                        receipt.path("module").asText(),step.path("service").asText());
                if (active.containsKey(key)) links.set(e.version()+":"+ref, active.get(key));
            }
        }
        return links;
    }

    ObjectNode choices(Journal j){
        if(j.product()==null)return obj();
        var ws=db.query("""
            select w.id,w.name,w.updated_at,p.id from project_workspaces w join package_instances p on w.package_instance_id=p.id
            where w.owner_id=? and p.owner_id=? and p.product_profile_id=? and w.status<>'CLOSED' order by w.name
            """,(r,i)->obj("id",r.getString(1),"name",r.getString(2),"stamp",
                    hash(Arrays.asList(r.getString(1),r.getString(2),r.getString(3),r.getString(4)))),
                j.owner(),j.owner(),j.product());
        var services=db.query("""
                select id,name,slug,updated_at,expected_deliverables,acceptance_criteria
                from service_modules where active and visible order by name
                """,(r,i)->obj("id",r.getString(1),"name",r.getString(2),"slug",r.getString(3),"stamp",
                    hash(Arrays.asList(r.getString(1),r.getString(2),r.getString(4),r.getString(5),r.getString(6)))));
        var modules = db.query("""
                select w.id,m.service_module_id,m.id from project_workspaces w
                join package_instances p on p.id=w.package_instance_id
                join package_modules m on m.package_instance_id=p.id
                where w.owner_id=? and p.owner_id=? and p.product_profile_id=? and w.status<>'CLOSED'
                """,(r,i)->obj("workspace",r.getString(1),"service",r.getString(2),"module",r.getString(3)),
                j.owner(),j.owner(),j.product());
        var findings=db.query("""
            select id,title,recommended_module_id,workspace_id,current_state from scanner_risk_threads
            where product_profile_id=? and current_state not in ('FIXED_BY_LATEST_SCAN','ACCEPTED_RISK','FALSE_POSITIVE') order by title
            """,(r,i)->obj("id",r.getString(1),"name",r.getString(2),"service",r.getString(3),
                "workspace",r.getString(4),"state",r.getString(5)),j.product());
        return obj("workspaces",ws,"services",services,"modules",modules,"risks",findings);
    }

    JourneyFindings findings(User u, Journal j){
        return new JourneyFindings(observations,u,j,appliedIdentities(j));
    }

    static Entry evidence(Journal j,String ref){
        check(ref.matches("e[1-9][0-9]{0,7}"));
        int version=Integer.parseInt(ref.substring(1));
        check(version<=j.version());
        var entry=j.entries().get(version-1);
        check(List.of("fact","result","costs","proof","finding","trial","followup").contains(entry.kind()));
        return entry;
    }

    // Only committed work claims an observation. Resolve historical refs from the
    // locked journal, without reopening old reports or treating a new ref as new work.
    static Set<String> appliedIdentities(Journal j){
        var identities=new HashSet<String>();
        for(var entry:j.entries()){
            if(!entry.kind().equals("apply"))continue;
            for(var step:entry.data().path("steps")){
                if(step.has("observation"))identities.add(step.at("/observation/identity").asText());
                for(var ref:step.path("evidenceRefs")){
                    var source=evidence(j,ref.asText());
                    if(source.kind().equals("finding"))identities.add(source.data().get("identity").asText());
                }
            }
        }
        return identities;
    }

    ObjectNode preview(User u,Journal j,JsonNode d) {
        var goal=j.latest("goal");
        var steps=d.path("steps");check(steps.isArray()&&!steps.isEmpty()&&steps.size()<=12);
        var seen=new LinkedHashSet<String>();var selected=new ArrayList<ObjectNode>();
        var unique=new HashSet<String>();
        var findings=findings(u,j);
        for(var s:steps){
            var ref=text(s,"ref",40);check(ref.matches("[a-zA-Z0-9-]+")&&!seen.contains(ref));
            var deps=strings(s,"dependsOn",12,40);check(seen.containsAll(deps));seen.add(ref);
            String kind=one(s,"kind","test","operations","fix");
            var item=obj("ref",ref,"dependsOn",deps,"kind",kind,"title",text(s,"title",250),
                    "proof",text(s,"proof",500),"assignee",text(s,"assignee",120),"route",one(s,"route","DIY","workspace"));
            // New checks verify delivery. Unmarked historical tasks keep their original proof rules.
            if(kind.equals("test"))item.put("technicalCheck",true);
            if(s.hasNonNull("observation"))item.set("observation",findings.direct(s.path("observation")));
            var refs=strings(s,"evidenceRefs",24,20);
            for(String k:refs){
                var source=evidence(j,k);
                current(source.version()>goal.version());
                check(!Set.of("trial","result","costs").contains(source.kind()));
                if(source.kind().equals("finding"))findings.reference(source);
            }
            item.set("evidenceRefs",JSON.valueToTree(refs));
            if("workspace".equals(item.path("route").asText())){
                check(kind.equals("fix")&&j.product()!=null);
                UUID w=id(s,"workspace"),service=id(s,"service");
                check(unique.add(w+":"+service));
                var targets=db.query("""
                    select w.name,m.name,m.updated_at,w.updated_at,p.id,m.expected_deliverables,m.acceptance_criteria
                    from project_workspaces w join package_instances p on w.package_instance_id=p.id
                    join service_modules m on m.id=? and m.active and m.visible
                    where w.id=? and w.owner_id=? and p.owner_id=? and p.product_profile_id=? and w.status<>'CLOSED'
                    for update
                    """,(r,i)->obj("workspaceName",r.getString(1),"serviceName",r.getString(2),
                        "stamp",hash(Arrays.asList(r.getString(3),r.getString(4),r.getString(5),r.getString(6),r.getString(7))),
                        "packageId",r.getString(5)),service,w,j.owner(),j.owner(),j.product());
                allow(targets.size()==1);
                var target=targets.getFirst();
                boolean create=db.queryForObject("select count(*) from package_modules where package_instance_id=? and service_module_id=?",
                        Integer.class,id(target,"packageId"),service)==0;
                item.setAll(target);
                item.put("workspace",w.toString()).put("service",service.toString()).put("createMilestone",create);
                if(create){
                    // A new package service can create just one approved milestone, even across workspaces.
                    check(unique.add("new:"+target.path("packageId").asText()+":"+service));
                    item.set("expectedMilestone",obj("title",item.get("title"),"proof",item.get("proof")));
                }
                var risks=strings(s,"risks",20,36);
                var stamps=item.putArray("selected");
                for(String k:risks){
                    var risk=id(obj("id",k),"id");check(unique.add(risk.toString()));
                    var rows=db.query("""
                        select title,current_state,updated_at from scanner_risk_threads where id=? and product_profile_id=?
                        and workspace_id is null and (recommended_module_id is null or recommended_module_id=?)
                        and not exists(select 1 from workspace_service_findings f where f.risk_thread_id=scanner_risk_threads.id
                            and f.workspace_id=? and f.service_module_id=? and f.status='EXCLUDED')
                        and current_state not in ('FIXED_BY_LATEST_SCAN','ACCEPTED_RISK','FALSE_POSITIVE') for update
                        """,(r,i)->obj("title",r.getString(1),"state",r.getString(2),"stamp",r.getString(3)),risk,j.product(),service,w,service);
                    current(rows.size()==1);stamps.add(rows.getFirst());
                }
                item.set("risks",JSON.valueToTree(risks));
            }
            selected.add(item);
        }
        return obj("revision",goal.data().path("revision"),"steps",selected,"scope",goal.version(),
                "excluded","No other findings, team changes, invitations, payment or release.");
    }

    ObjectNode approve(User u,Journal j,ObjectNode d){
        var draft=j.latest("preview");
        current(j.version()==draft.version()&&num(d,"preview",1,j.version())==j.version());
        var selected=strings(d,"selected",12,40);check(!selected.isEmpty());
        var steps=JSON.createArrayNode();
        var findings=findings(u,j);
        for(var s:draft.data().path("steps"))if(selected.contains(s.path("ref").asText())){
            // A saved preview can predate grouping or withdrawal of the underlying report.
            if(s.has("observation"))current(findings.direct(s.path("observation")).equals(s.path("observation")));
            for(String ref:strings(s,"evidenceRefs",24,20)){
                var source=evidence(j,ref);
                if(source.kind().equals("finding"))findings.reference(source);
            }
            check(selected.containsAll(strings(s,"dependsOn",12,40)));steps.add(s);
        }
        check(steps.size()==selected.size());
        return obj("preview",j.version(),"steps",steps,"expires",now()+900000L,"digest",hash(steps),"ceiling",0);
    }

    ObjectNode apply(User u,Journal j,ObjectNode d) {
        var approved=j.latest("approve");
        current(j.version()==approved.version()&&num(d,"approval",1,j.version())==j.version()
                &&approved.data().path("expires").asLong()>now());
        var resolved=preview(u,j,approved.data());
        current(hash(resolved.path("steps")).equals(approved.data().path("digest").asText()));
        var receipts=resolved.putObject("receipts");
        for(var step:resolved.path("steps")){
            var ref=step.path("ref").asText();
            var receipt=receipts.putObject(ref);
            receipt.put("command",approved.command()+":"+ref);
            receipt.put("state","brief-ready");
            if(step.has("workspace"))assign(u,j,step,receipt);
        }
        return resolved;
    }

    private void assign(User u,Journal j,JsonNode step,ObjectNode receipt){
        UUID workspace=id(step,"workspace"),service=id(step,"service");
        var ids=strings(step,"risks",20,36).stream().map(UUID::fromString).toList();
        var before=milestones(workspace);
        // The workspace API defaults to all matches on an empty selection and a catalogue milestone.
        var result=workspaces.addService(u,workspace,new WorkspaceController.WorkspaceServiceRequest(
                service,null,null,false,!ids.isEmpty(),ids,false));
        var expected=step.path("expectedMilestone");
        UUID milestone=null;
        if(step.path("createMilestone").asBoolean()){
            milestone=workspaces.createMilestone(u,workspace,new WorkspaceController.MilestoneRequest(
                    expected.get("title").asText(),expected.get("proof").asText(),null,null)).id();
        }
        em.flush();
        var saved=result.service().id();
        current(db.queryForObject("select count(*) from package_modules where id=? and package_instance_id=? and service_module_id=?",
                Integer.class,saved,id(step,"packageId"),service)==1);
        var added=result.addedFindings().stream().map(WorkspaceController.WorkspaceFindingBriefResponse::id).toList();
        current(result.addedFindingCount()==ids.size()&&added.size()==ids.size()&&added.containsAll(ids));
        for(var risk:ids)current(db.queryForObject("""
            select count(*) from scanner_risk_threads r join workspace_service_findings f on f.risk_thread_id=r.id
            and f.workspace_id=r.workspace_id and f.service_module_id=r.recommended_module_id and f.status='INCLUDED'
            where r.id=? and r.product_profile_id=? and r.workspace_id=? and r.recommended_module_id=?
            """,Integer.class,risk,j.product(),workspace,service)==1);

        var created=milestones(workspace);created.removeAll(before);
        current(created.equals(milestone==null?Set.of():Set.of(milestone)));
        if(milestone!=null)current(db.queryForObject("""
            select count(*) from milestones where id=? and workspace_id=? and title=? and description=?
            """,Integer.class,milestone,workspace,expected.get("title").asText(),expected.get("proof").asText())==1);
        receipt.put("state","assigned").put("module",saved.toString()).put("workspace",workspace.toString());
        receipt.set("milestones",JSON.valueToTree(created));receipt.set("risks",JSON.valueToTree(ids));
    }

    private Set<UUID> milestones(UUID w) {
        return new HashSet<>(db.queryForList("select id from milestones where workspace_id=?",UUID.class,w));
    }
}
