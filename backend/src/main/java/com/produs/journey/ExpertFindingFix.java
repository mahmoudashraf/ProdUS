package com.produs.journey;

import com.produs.entity.User;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import java.util.*;
import static com.produs.journey.JourneyData.*;
import static com.produs.journey.JourneyStore.*;

/** Called inside the same transaction as an owner's agreement, never on a provider reply. */
@Service @RequiredArgsConstructor
@Transactional(propagation=Propagation.MANDATORY)
public class ExpertFindingFix {
    private final JourneyStore store;
    private final JourneyWork work;

    private ImprovementOverview.Item resolve(User owner, Journal j, String identity) {
        allow(store.flags.isExecution() && store.flags.isDrafts());
        current(!JourneyOutcomes.stopped(j));
        var reports=work.productFindings(owner,j.product(),obj());
        return ImprovementOverview.candidates(j,reports).stream()
                .filter(item->item.identity().equals(identity)).findFirst()
                .orElseThrow(()->new org.springframework.web.server.ResponseStatusException(
                        org.springframework.http.HttpStatus.CONFLICT,"Review the current finding before requesting this fix."));
    }

    public void validate(User owner, UUID product, String identity) {
        var id=store.lookup(owner,product,false);
        resolve(owner,id==null?new Journal(null,owner.getId(),product,0,List.of()):store.lock(owner,id),identity);
    }

    public UUID assign(User owner,UUID product,String identity,UUID service,UUID workspace,String newName,
                       String outcome,String proof,UUID request) {
        var j=store.lock(owner,store.lookup(owner,product,true));
        var item=resolve(owner,j,identity);
        var choices=work.choices(j);
        var finding=item.accepted()==null
                ?item.location().deepCopy().put("text",text(item.finding(),"title",500))
                :obj("note",item.accepted());
        var data=obj("finding",finding,"service",service,"title",outcome.length()<=250?outcome:text(item.finding(),"title",250),
                "proof",proof,"serviceStamp",stamp(choices,"services",service));
        if(workspace==null)data.put("newWorkspace",newName);
        else {
            check(newName==null);
            data.put("workspace",workspace.toString()).put("workspaceStamp",stamp(choices,"workspaces",workspace)).putNull("module");
            for(var module:choices.path("modules"))
                if(workspace.toString().equals(module.path("workspace").asText())
                        && service.toString().equals(module.path("service").asText()))data.set("module",module.get("module"));
        }
        var applied=new FindingFix(store,work).assign(owner,product,new Command(request,j.version(),"assign-fix",data));
        current(identity.equals(applied.data().path("findingIdentity").asText()));
        return id(applied.data().at("/receipts/fix"),"workspace");
    }

    private String stamp(com.fasterxml.jackson.databind.JsonNode choices,String field,UUID id) {
        for(var choice:choices.path(field))
            if(id.toString().equals(choice.path("id").asText()))return text(choice,"stamp",64);
        throw bad();
    }
}
