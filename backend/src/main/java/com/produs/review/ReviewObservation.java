package com.produs.review;

import com.produs.entity.User;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.util.*;
import static com.produs.review.ReviewJson.*;

/** Local read only. Never poll Runtime or duplicate review content in long-lived plans. */
@Service @RequiredArgsConstructor
public class ReviewObservation {
    private final OwnerReviewStore store;

    /** Link only an item retained in a completed report. Never renew a grant to read expired worker details. */
    @Transactional
    public String assessmentIdentity(User owner, UUID product, UUID review, int index) {
        var local = store.read(owner, review.toString()).local();
        if (local == null || !product.equals(local.get("productId")) || !Boolean.TRUE.equals(local.get("archived"))
                || !"completed".equals(local.get("outcome")) || !(local.get("timeline") instanceof List<?> timeline)
                || index < 0 || index >= timeline.size() || !(timeline.get(index) instanceof Map<?,?> event)
                || !(event.get("summary") instanceof String summary) || summary.isBlank()) throw denied();
        if ("proposal".equals(event.get("type")) && ("provisional".equals(event.get("status")) || "revised".equals(event.get("status"))))
            return hash(json(List.of(product, review, "proposal", event.get("proposalId"), event.get("revision"), summary)));
        if ("final".equals(event.get("type")) && "completed".equals(event.get("status")) && index == timeline.size()-1)
            return hash(json(List.of(product, review, "final", summary)));
        throw denied();
    }

    @Transactional
    public String identity(User owner, UUID product, UUID review, int step, int index) {
        var local=store.report(owner,review.toString());
        if(!product.equals(local.get("productId"))||!"completed".equals(local.get("outcome")))throw denied();
        var rows=local.containsKey("sourceUpdates")?local.get("sourceUpdates"):local.get("evidenceUpdates");
        if(!(rows instanceof List<?> list)||step<0||step>=list.size()||!(list.get(step) instanceof Map<?,?> update))throw denied();
        Object observation=update;
        if(update.containsKey("findings")){
            if(!(update.get("findings") instanceof List<?> findings)||index<0||index>=findings.size())throw denied();
            observation=findings.get(index);
        }else if(index!=0)throw denied();
        return hash(json(List.of(product,review,step,index,observation)));
    }
}
