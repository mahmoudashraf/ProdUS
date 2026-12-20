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
