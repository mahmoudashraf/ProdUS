package com.produs.review;

import java.util.*;
import com.produs.review.ReviewGrants.Grant;
import org.springframework.jdbc.core.JdbcTemplate;

import static com.produs.review.ReviewJson.*;

/** Only receiver-accepted commands determine execution order. No model controls job identity. */
record AdaptiveTurn(String pin, AdaptiveSteering.State state, List<Map<String,Object>> targets,
                    boolean discovery, boolean followUp, int remaining) {
    AdaptiveTurn {
        targets=List.copyOf(targets);
    }

    static AdaptiveTurn load(JdbcTemplate db, ReviewProperties config, Grant grant) {
        var state=AdaptiveSteering.State.history(db,grant);
        if (state.finished() || state.phases().size()!=grant.revision()) throw denied();
        var requests=db.queryForList("""
                select s.targets,e.payload from review_steers s join review_events e
                  on e.grant_ref=s.grant_ref and e.event_id=s.event_id and e.seq=s.event_seq
                where s.grant_ref=? and s.revision=? and s.operation='FOLLOW_UP'
                """,grant.grantRef(),grant.revision());
        boolean discovery=config.isAdaptiveDiscovery();
        int capacity=discovery ? remaining(db,grant) : AdaptivePolicy.LEGACY_RESULTS;
        if (requests.isEmpty()) return new AdaptiveTurn(AdaptivePolicy.pin(config),state,List.of(),discovery,false,capacity);
        var row=requests.getFirst();
        var event=object((String)row.get("payload"));
        if (!(event.get("data") instanceof Map<?,?> data) || !(data.get("results") instanceof List<?> items)
                || !(object((String)row.get("targets")).get("resultRefs") instanceof List<?> refs)
                || refs.isEmpty() && (!discovery || capacity==0) || refs.size()>AdaptivePolicy.MAX_RECHECKS) throw denied();
        var selected=new ArrayList<Map<String,Object>>();
        for (Object ref:refs) {
            var target=object(json(ref));
            var matched=items.stream().filter(i->i instanceof Map<?,?> item && item.entrySet().containsAll(target.entrySet())).toList();
            if (matched.size()!=1 || target.size()!=2 || positive(target,"revision")!=1) throw denied();
            selected.add(Map.of("ref",id(target,"ref"),"revision",1,
                    "summary",text(object(json(matched.getFirst())),"summary",512)));
        }
        return new AdaptiveTurn(AdaptivePolicy.pin(config),state,selected,discovery,true,discovery ? capacity : 0);
    }

    // Only newly admitted findings occupy a result slot. Revisions keep their original identity.
    static int remaining(JdbcTemplate db, Grant grant) {
        int left=AdaptivePolicy.MAX_RESULTS;
        for (String raw:db.queryForList("""
                select finding from review_pilot_calls where job_id=? and state='received'
                """,String.class,grant.jobId())) {
            if (!(object(raw).get("findings") instanceof List<?> rows) || (left-=rows.size())<0) throw denied();
        }
        return left;
    }

    void check(CodexReadiness.Task task) {
        var phases=state.phases();
        var plan=task.plan();
        if (task.verification()!=null || plan.skills().isEmpty() || !plan.supportedBy(task.methodDigest())
                || !plan.ordered() || state.finished() || !validId(pin)
                || task.previous().size()+1!=phases.size() || !"OVERVIEW".equals(phases.getFirst())
                || !phases.getLast().equals(task.phase())) throw denied();
        int covered=0, repeated=0;
        for (int i=1;i<phases.size();i++) {
            boolean repeat=phases.get(i-1).equals(phases.get(i));
            if (repeat) {
                if (i==1 || ++repeated>AdaptivePolicy.optional(plan.areas().size())) throw denied();
            } else if (covered>=plan.areas().size() || !plan.areas().get(covered++).equals(phases.get(i))) throw denied();
            if (i==phases.size()-1 && repeat!=followUp()) throw denied();
        }
        if (repeated!=state.followed() || covered!=state.advanced() || covered==0 && followUp()) throw denied();
    }

    boolean keepSession(int skills, String finding) {
        return state.advanced()<skills || state.followed()==0 && AdaptivePolicy.optional(skills)>0
                && object(finding).get("findings") instanceof List<?> items && canInvestigate(items);
    }

    boolean canInvestigate(List<?> results) {
        return !results.isEmpty() || discovery && remaining>0;
    }

    // Preserve each citation in the manager text. Bind the complete, locally stored details by digest.
    static String projection(Map<String,Object> data, String raw) {
        String text=json(data);
        if (text.length()<=4096) return text;
        var compact=new TreeMap<>(data);
        compact.remove("paths");
        compact.remove("focus");
        compact.put("observationDigest","sha256:"+hash(raw));
        compact.put("findings",((List<?>)data.get("findings")).stream().map(row->{
            var item=object(json(row));
            return Map.of("path",item.get("path"),"line",item.get("line"),"title",item.get("title"));
        }).toList());
        return json(compact);
    }

    static String reference(String job, int step, int item) {
        return "r-"+hash(json(List.of("review-candidate-v1",job,step,item)));
    }

    List<Map<String,Object>> results(String job, int step, Map<String,Object> observation) {
        var results=new ArrayList<Map<String,Object>>();
        if (!(observation.get("findings") instanceof List<?> findings) || findings.size()>remaining
                || step==1 && !findings.isEmpty()) throw invalid();
        if (followUp()) {
            if (!(observation.get("revisions") instanceof List<?> items) || items.size()!=targets.size()) throw invalid();
            for (int i=0;i<items.size();i++) {
                var item=object(json(items.get(i)));
                String ref=id(targets.get(i),"ref");
                if (!ref.equals(item.get("ref")) || positive(item,"revision")!=1) throw denied();
                results.add(Map.of("ref",ref,"revision",2,"summary",text(item,"relation",30)+": "+text(item,"reason",200),
                        "contraryRefs","contradicts".equals(item.get("relation"))
                                ? List.of(reference(job,step,i)) : List.of()));
            }
        } else if (observation.containsKey("revisions")) throw invalid();
        for (var row:findings) {
            var item=object(json(row));
            results.add(Map.of("ref",reference(job,step,results.size()),"revision",1,"summary",
                    text(item,"title",100)+": "+text(item,"reason",200),"contraryRefs",List.of()));
        }
        return results;
    }
}
