package com.produs.journey;

import com.produs.entity.User;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.util.UUID;

import static com.produs.journey.JourneyData.*;

/** Transfer the original journal, not a copy of its latest summary. */
@Service
@RequiredArgsConstructor
public class IdeaPromotion {
    private final JourneyStore store;

    @Transactional(propagation = Propagation.MANDATORY)
    public void attach(User owner, UUID product, UUID idea, Integer version, UUID verification) {
        if (idea == null && version == null) return;
        check(idea != null && version != null && verification != null);
        allow(store.flags.isDrafts());
        var journal = store.lock(owner, idea);
        current(journal.product()==null && journal.version()==version && !JourneyOutcomes.stopped(journal));
        journal.latest("goal");
        store.attach(journal,product);
        var data = obj("product",product);
        store.append(journal,new JourneyStore.Command(verification,version,"product",data),data);
    }
}
