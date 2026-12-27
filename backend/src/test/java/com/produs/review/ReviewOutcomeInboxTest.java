package com.produs.review;

import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.web.server.ResponseStatusException;

import static com.produs.review.ReviewJson.json;
import static org.assertj.core.api.Assertions.*;

class ReviewOutcomeInboxTest {
    static final String PATH="backend/src/test/java/com/example/exampleproject/listing/Inbox.java";
    private static final String CITE=PATH+" line 23";
    private static final String DIGEST="sha256:"+"1".repeat(64);
    private final Map<String,Object> row=new HashMap<>(Map.of(
            "result_ref","item","revision",1,"event_id","event","event_seq",2,"event_digest",DIGEST,
            "item_index",0,"base_findings",json(Map.of("findings",List.of(Map.of("path",PATH,"line",23))))));

    private void validate(String reason) {
        ReviewOutcomeInbox.validate(List.of(Map.of("ref","item","revision",row.get("revision"),
                "eventId","event","eventSeq",2,"digest",DIGEST,"decision","retain","reason",reason)),List.of(row));
    }

    private void reject(String reason) {
        assertThatThrownBy(()->validate(reason)).as("Untrusted reason")
                .isInstanceOf(ResponseStatusException.class);
    }

    @Test void acceptsOnlyTheRetainedSiteWithinDelimitedProse() {
        assertThat(RepositoryCheckout.sensitive(CITE)).isTrue();
        validate("Verified at "+CITE+".");
        validate("See ("+PATH+":23), supported by the trace.");
        validate("Plain assessment without a path.");
        for (String unsafe : List.of(PATH, PATH+":24",PATH+" line 230",PATH+" line 023",
                "other/"+CITE, "prefix"+CITE, CITE+".5", CITE+"-25",CITE+"suffix",
                CITE+"; token=abc", "Bearer "+CITE, CITE+"\n", CITE+" "+"x".repeat(50),
                CITE+" and "+PATH+":24", CITE.replace("Inbox","Other"), CITE.replace(".java","Xjava")))
            reject(unsafe);
    }

    @Test void discoveriesAndRechecksMustUseTheirOwnCitation() {
        row.put("discovered_finding",json(Map.of("path",PATH,"line",42)));
        validate(PATH+":42");
        reject(CITE);
        row.remove("discovered_finding");
        row.put("revision",2);
        row.put("relation_detail",json(Map.of("relation","supports","path",PATH,"line",81)));
        validate(PATH+" line 81");
        reject(CITE);
        row.put("relation_detail",json(Map.of("relation","insufficient","path","","line",0)));
        reject(CITE);
        row.remove("relation_detail");
        reject(CITE);
    }

    @Test void missingEvidenceAndSensitiveOrUnsafePathComponentsStayBlocked() {
        row.put("item_index",1);
        reject(CITE);
        for (String path : List.of("src/../"+PATH,"src/.env/"+PATH,"src/ghp_"+"a".repeat(24)+"/"+PATH)) {
            row.put("discovered_finding",json(Map.of("path",path,"line",23)));
            reject(path+":23");
        }
    }
}
