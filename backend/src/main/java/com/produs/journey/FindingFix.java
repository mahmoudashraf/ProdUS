package com.produs.journey;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.produs.entity.User;

import java.util.List;
import java.util.UUID;

import static com.produs.journey.JourneyData.*;
import static com.produs.journey.JourneyStore.*;

/** One explicit owner action. Reuse the normal preview, approval and apply
 * invariants and commit all journal entries and workspace changes together. */
record FindingFix(JourneyStore store, JourneyWork work) {
    private static JsonNode selected(JsonNode choices, String key, UUID id, String stamp) {
        for (var option : choices.path(key)) if (id.toString().equals(option.path("id").asText())) {
            current(stamp.equals(option.path("stamp").asText()));
            return option;
        }
        throw bad();
    }

    private Journal record(Journal j,String kind,ObjectNode value) {
        var entry=store.append(j,new Command(UUID.randomUUID(),j.version(),kind,value),value);
        j.entries().add(entry);
        return new Journal(j.id(),j.owner(),j.product(),entry.version(),j.entries());
    }

    Entry assign(User owner, UUID product, Command c) {
        allow(store.flags.isExecution() && store.flags.isDrafts());
        check(c!=null && "assign-fix".equals(c.kind()));
        var j=store.lock(owner,store.lookup(owner,product,true));
        var previous=store.replay(j,c);
        if(previous!=null)return previous;
        current(!JourneyOutcomes.stopped(j) && (j.version()==0 || !j.entries().getLast().kind().equals("approve")));
        var d=c.data();
        boolean create=d.has("newWorkspace");
        exact(d,"finding title proof service serviceStamp "+(create?"newWorkspace":"workspace workspaceStamp module"));
        var finding=d.path("finding");
        exact(finding,finding.has("note")?"note":"review step index text");
        var service=id(d,"service");
        String title=text(d,"title",250),proof=text(d,"proof",500);
        if (j.version()==0) {
            check(!finding.has("note"));
            var revision=work.findings(owner,j).revision(finding);
            j=record(j,"goal",ValidationRules.goal(obj("goal","Resolve the selected repository finding",
                    "audience","Product users","constraints","Only the selected fix","milestone","Verify the change",
                    "geography","Not specified","revision",revision)));
        }
        Entry note;
        if(finding.has("note")) {
            note=j.at(num(finding,"note",1,j.version()),"finding");
        } else {
            var accepted=work.findings(owner,j).accepted(finding);
            j=record(j,"finding",accepted);
            note=j.latest("finding");
        }
        var evidence=work.findings(owner,j);
        current(evidence.eligible(note) && note.data().path("citations").isArray()
                && !note.data().path("citations").isEmpty());
        var choices=work.choices(j);
        selected(choices,"services",service,text(d,"serviceStamp",64));
        UUID workspace;
        if (create) {
            String name=text(d,"newWorkspace",120);
            for(var existing:choices.path("workspaces"))current(!name.equalsIgnoreCase(existing.path("name").asText()));
            workspace=work.createWorkspace(owner,product,name);
        } else {
            workspace=id(d,"workspace");
            selected(choices,"workspaces",workspace,text(d,"workspaceStamp",64));
            JsonNode existing=JSON.nullNode();
            for(var module:choices.path("modules"))
                if(workspace.toString().equals(module.path("workspace").asText())
                        && service.toString().equals(module.path("service").asText()))existing=module.get("module");
            current(existing.equals(d.get("module")));
        }
        var step=obj("kind","fix","ref","fix","route","workspace","workspace",workspace,
                "service",service,"title",title,"proof",proof,"assignee","Service team",
                "evidenceRefs",List.of("e"+note.version()),"dependsOn",List.of(),"risks",List.of());
        var preview=work.preview(owner,j,obj("steps",List.of(step)));
        // Preview has now locked both rows; recheck the displayed values under those locks.
        var locked=work.choices(j);
        selected(locked,"services",service,text(d,"serviceStamp",64));
        if (!create) selected(locked,"workspaces",workspace,text(d,"workspaceStamp",64));
        current(preview.at("/steps/0/createMilestone").asBoolean()==(create||d.path("module").isNull()));
        j=record(j,"preview",preview);
        j=record(j,"approve",work.approve(owner,j,obj("preview",j.version(),"selected",List.of("fix"))));
        var applied=work.apply(owner,j,obj("approval",j.version()));
        if(!create && !d.path("module").isNull())current(d.get("module").equals(applied.at("/receipts/fix/module")));
        applied.put("findingIdentity",note.data().path("identity").asText());
        applied.put("findingRevision",text(note.data(),"revision",40));
        return store.append(j,c,applied,"apply");
    }
}
