package com.produs.review;

import com.produs.review.ReviewGrants.Grant;
import org.springframework.jdbc.core.JdbcTemplate;
import java.util.*;
import static com.produs.review.ReviewJson.*;

/** Called under the grant lock. The advertised options are an upper bound, not authority. */
final class AdaptiveSteering {
    private AdaptiveSteering() {}

    record State(List<String> phases, int advanced, int followed, boolean finished) {
        static State history(JdbcTemplate db, Grant grant) {
            var phases = new ArrayList<>(List.of("OVERVIEW"));
            int advanced=0, followed=0;
            boolean finished=false;
            var rows=db.queryForList("""
                    select s.revision,s.operation,c.cli_phase from review_steers s
                    join review_commands c on c.grant_ref=s.grant_ref and c.command_id=s.command_id
                    where s.grant_ref=? order by s.revision
                    """,grant.grantRef());
            var areas=grant.plan().areas();
            for (var row : rows) {
                if (finished || !Integer.valueOf(phases.size()+1).equals(row.get("revision"))) throw conflict();
                switch ((String)row.get("operation")) {
                    case "ADVANCE" -> {
                        if (advanced>=areas.size() || !areas.get(advanced).equals(row.get("cli_phase"))) throw conflict();
                        phases.add(areas.get(advanced++));
                    }
                    case "FOLLOW_UP" -> {
                        if (advanced==0 || ++followed>AdaptivePolicy.optional(areas.size())
                                || !phases.getLast().equals(row.get("cli_phase"))) throw conflict();
                        phases.add(phases.getLast());
                    }
                    case "FINISH" -> {
                        if (advanced!=areas.size() || followed!=0 || row.get("cli_phase")!=null) throw conflict();
                        finished=true;
                    }
                    default -> throw conflict();
                }
            }
            return new State(List.copyOf(phases),advanced,followed,finished);
        }

        List<String> options(ReviewProperties config, int skills, boolean hasTargets, long remaining) {
            if (finished) return List.of();
            int outstanding=skills-advanced;
            if (outstanding<0 || remaining<=AdaptivePolicy.needed(config,outstanding,outstanding)) throw conflict();
            boolean optional=advanced>0 && followed==0 && hasTargets && AdaptivePolicy.optional(skills)>0
                    && remaining>AdaptivePolicy.needed(config,outstanding+1,outstanding+1);
            if (outstanding>0) return optional ? List.of("ADVANCE","FOLLOW_UP") : List.of("ADVANCE");
            return optional ? List.of("FOLLOW_UP","FINISH") : List.of();
        }
    }

    record Choice(String operation, String phase, String instruction, List<?> targets) {
        boolean finish() { return operation.equals("FINISH"); }
    }

    static Choice select(Map<String,Object> args, Map<String,Object> data, List<String> allowed,
                         List<String> areas, int advanced, boolean canDiscover) {
        String op=id(args,"option");
        if (!(data.get("decisionOptions") instanceof List<?> offered) || !offered.contains(op)
                || !allowed.contains(op) || !Boolean.TRUE.equals(data.get("decisionRequired"))) throw conflict();
        if (args.containsKey("resultRefs")!=op.equals("FOLLOW_UP")
                || args.containsKey("instruction")==op.equals("FINISH")) throw invalid();
        if (op.equals("FINISH")) {
            if (advanced!=areas.size()) throw conflict();
            return new Choice(op,null,null,List.of());
        }
        String instruction=ReviewCommands.instruction(args);
        if (op.equals("ADVANCE")) {
            if (advanced>=areas.size()) throw conflict();
            return new Choice(op,areas.get(advanced),instruction,List.of());
        }
        if (!op.equals("FOLLOW_UP") || advanced<1 || !(args.get("resultRefs") instanceof List<?> requested)
                || requested.isEmpty() && !canDiscover || requested.size()>AdaptivePolicy.MAX_RECHECKS
                || !(data.get("results") instanceof List<?> candidates))
            throw invalid();
        var seen=new HashSet<String>();
        for (var item : requested) {
            var target=object(json(item));
            if (!target.keySet().equals(Set.of("ref","revision")) || !seen.add(id(target,"ref"))) throw invalid();
            int revision=positive(target,"revision");
            if (candidates.stream().noneMatch(c -> c instanceof Map<?,?> claim
                    && target.get("ref").equals(claim.get("ref")) && Integer.valueOf(revision).equals(claim.get("revision"))))
                throw denied();
        }
        return new Choice(op,areas.get(advanced-1),instruction,requested);
    }

    static Choice check(JdbcTemplate db, ReviewProperties config, ReviewGrants grants,
                        Grant grant, Map<String,Object> args) {
        if (!grant.active() || grant.revision()>6 || !grant.scope().equals(args.get("evidenceRefs"))
                || positive(args,"eventSeq")!=grant.watermark()) throw conflict();
        var prior=grants.managerTurn(grant,grant.revision()).orElseThrow(ReviewJson::conflict);
        var rows=db.queryForList("""
                select payload from review_events where grant_ref=? and seq=? and event_id=?
                """,String.class,grant.grantRef(),grant.watermark(),id(args,"eventId"));
        if (rows.size()!=1) throw conflict();
        var event=object(rows.getFirst());
        var data=object(json(event.get("data")));
        if (!"observation".equals(event.get("type")) || !grant.snapshotRef().equals(event.get("snapshotRef"))
                || !grant.jobId().equals(event.get("jobId")) || !grant.runId().equals(event.get("runId"))
                || !grant.delegationId().equals(event.get("delegationId")) || !grant.grantRef().equals(event.get("reviewGrantRef"))
                || !event.get("sequence").equals(args.get("eventSeq")) || !event.get("eventId").equals(args.get("eventId"))
                || !grant.scope().equals(data.get("evidenceRefs")) || !prior.commandId().equals(data.get("respondingToCommandId"))
                || !prior.commandId().equals(id(args,"respondingToCommandId"))
                || !Integer.valueOf(grant.revision()).equals(data.get("jobRevision"))) throw denied();
        var state=State.history(db,grant);
        if (state.finished() || state.phases().size()!=grant.revision()
                || !grants.confirmedCalls(grant,state.phases())) throw conflict();
        int remaining=grant.plan().areas().size()-state.advanced();
        long left=grant.deadline()-System.currentTimeMillis();
        // This decision has already arrived. Reserve all future decisions and mandatory turns.
        var allowed=new ArrayList<String>();
        if (left>AdaptivePolicy.RECONCILE_MS && remaining==0) allowed.add("FINISH");
        if (remaining>0 && left>AdaptivePolicy.needed(config,remaining,remaining-1)) allowed.add("ADVANCE");
        if (state.followed()==0 && AdaptivePolicy.optional(grant.plan().areas().size())>0
                && left>AdaptivePolicy.needed(config,remaining+1,remaining)) allowed.add("FOLLOW_UP");
        var choice = select(args,data,allowed,grant.plan().areas(),state.advanced(),
                config.isAdaptiveDiscovery() && AdaptiveTurn.remaining(db,grant)>0);
        if (grant.plan().catalog() && !choice.finish()) {
            if (choice.operation().equals("ADVANCE")) {
                var catalog = ChatSkills.catalog(grant.plan().skills().stream().map(StudioSkill::card).toList());
                if (!catalog.equals(object(text(data,"text",4096)).get("skillCatalog"))) throw denied();
                ChatSkills.select(grant.plan(),choice.instruction());
            } else ChatSkills.checkDirective(choice.instruction());
        }
        return choice;
    }
}
