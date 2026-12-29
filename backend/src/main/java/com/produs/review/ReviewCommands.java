package com.produs.review;

import com.produs.review.ReviewGrants.Grant;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.time.format.DateTimeParseException;
import java.util.*;

import static com.produs.review.ReviewJson.*;

@Service
@RequiredArgsConstructor
public class ReviewCommands {
    private static final int MAX_STEERS = 8;
    private final JdbcTemplate db;
    private final ReviewGrants grants;
    private final ReviewEvents events;
    private final ReviewProperties config;
    private final EngageApprovals approvals;

    @Transactional
    public Map<String, Object> execute(ReviewTool tool, Map<String, Object> args) {
        boolean adaptive = config.adaptive();
        envelope(args, tool.fields(adaptive));
        var checked = grants.authorized(args);
        Grant grant = checked.grant();
        String ref = grant.grantRef();
        String run = id(args, "runId");
        String delegation = id(args, "delegationId");
        String command = id(args, "commandId");
        long deadline;
        try {
            deadline = Instant.parse(text(args, "deadline", 128)).toEpochMilli();
        } catch (DateTimeParseException | ArithmeticException ex) {
            throw invalid();
        }
        if (deadline > grant.expiresAt() || grant.runId() != null && !run.equals(grant.runId())
                || grant.jobId() != null && (!delegation.equals(grant.delegationId()) || deadline != grant.deadline()))
            throw denied();
        if (args.containsKey("jobId") && !id(args, "jobId").equals(grant.jobId())) throw denied();

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("version", 1);
        result.put("runId", run);
        result.put("delegationId", delegation);
        result.put("commandId", command);
        if (tool == ReviewTool.STATUS) return status(grant, args, result);

        String digest = hash(json(List.of(tool, args)));
        var prior = db.query("""
                select request_hash,receipt from review_commands where grant_ref=? and command_id=?
                """, (rs, i) -> {
            if (!digest.equals(rs.getString(1))) throw conflict();
            return object(rs.getString(2));
        }, ref, command);
        if (!prior.isEmpty()) return prior.getFirst();
        boolean tracking = grant.trackingSession() != null;
        boolean chat = (tool == ReviewTool.START || tool == ReviewTool.STEER) && grants.checkCommand(grant,deadline);
        if (grant.plan().catalog() && (tool == ReviewTool.START || tool == ReviewTool.STEER) && !chat) throw denied();
        if (deadline <= System.currentTimeMillis()) throw denied();
        if (grant.jobId() == null && tool != ReviewTool.START) throw conflict();

        int revision = grant.revision();
        String jobId = grant.jobId();
        String pendingRefs = null;
        String phase = null;
        String brief = null;
        AdaptiveSteering.Choice choice = null;
        String status;
        switch (tool) {
            case START -> {
                grants.requireAdmission(grant.mode(), grant.plan(), tracking);
                long remaining=deadline-System.currentTimeMillis();
                if (adaptive && (remaining>config.getAdaptiveDeadlineSeconds()*1000L
                        || remaining<=AdaptivePolicy.needed(config,grant.plan().areas().size())
                        || db.update("""
                        update product_review_admissions set run_id=?,delegation_id=?
                        where review_id=(select review_id from product_review_runs where grant_ref=?)
                        and authority_hash=? and profile_hash=? and reserved_micros=? and run_id is null
                        """,run,delegation,ref,config.authority(),AdaptivePolicy.pin(config),grant.sourceBudgetMicros())!=1))
                    throw conflict();
                if (grant.source() && config.isConnectedRepositories()) {
                    var pin = grants.connectedSource(grant);
                    if (chat) approvals.checkPrivateCommand(grant,pin);
                    else pin.access(config, grant.ownerId(), grant.productId());
                }
                if (jobId != null || grant.outcome() != null) throw conflict();
                String instruction = instruction(args);
                if (grant.source() || grant.ownerEvidence()) brief = instruction;
                var approved = checked.scope();
                var selected = evidence(args.get("evidenceScope"), approved);
                if (selected.isEmpty()) throw invalid();
                int prepaid = 0;
                if (grant.source() || grant.ownerEvidence()) {
                    if (!selected.equals(approved)) throw denied();
                    // Commit the whole allowance with the job and its immutable start receipt.
                    int budget = config.admissionReservation(grant.mode(), grant.plan());
                    String scopeColumn = grant.source() ? "source_scope_hash" : "scope_hash";
                    if (!tracking && db.update("""
                            update review_pilot_budget set reserved_micros=reserved_micros+?
                            where singleton=1 and pilot_id=? and binding_id=? and %s=? and reserved_micros+?<=ceiling_micros
                            """.formatted(scopeColumn), budget, config.getPilotId(), grant.bindingId(),
                            config.admissionScope(grant.mode()), budget) != 1) throw conflict();
                    if (grant.ownerEvidence()) prepaid = budget;
                }
                jobId = UUID.randomUUID().toString();
                if (adaptive && db.update("""
                        update product_review_admissions set job_id=? where authority_hash=? and run_id=?
                        and delegation_id=? and job_id is null
                        """,jobId,config.authority(),run,delegation)!=1) throw conflict();
                revision = 1;
                db.update("""
                        update review_grants set run_id=?,delegation_id=?,job_id=?,deadline=?,job_state='running',
                        revision=1,scope_refs=?,evidence_reserved_micros=?,next_step=? where grant_ref=?
                        """, run, delegation, jobId, deadline, json(selected), prepaid, System.currentTimeMillis(), ref);
                status = "accepted";
            }
            case STEER -> {
                id(args, "jobId");
                String instruction = adaptive ? null : instruction(args);
                var requested = evidence(args.get("evidenceRefs"), grant.scope());
                if (requested.isEmpty()) throw invalid();
                int expected = positive(args, "expectedJobRevision");
                if (!grant.active() || revision > MAX_STEERS) status = "rejected";
                else if (expected != revision) status = "stale";
                else if (adaptive) {
                    choice=AdaptiveSteering.check(db,config,grants,grant,args);
                    String directive = choice.instruction();
                    if (grant.plan().catalog() && !choice.finish()) {
                        approvals.checkPrivateCommand(grant,grants.connectedSource(grant));
                        var plan = grant.plan();
                        var original = choice.operation().equals("FOLLOW_UP") ? grants.selection(grant) : null;
                        try {
                            if (original == null) ChatSkills.select(plan,directive);
                            else directive = ChatSkills.followUp(plan,original,directive);
                        } catch (ResponseStatusException invalidSelection) {
                            // Only a fully correlated, authorized decision can be definitively rejected.
                            // Commit the receipt and terminal event together, with no applied steer.
                            choice = null;
                            status = "rejected";
                            events.append(grant,"failed","The specialist selection did not match the approved review catalog.",
                                    grant.scope());
                            events.stop(ref,"failed");
                            break;
                        }
                    }
                    revision++;
                    status="applied";
                    if (!choice.finish()) {
                        phase=choice.phase();
                        brief=directive;
                        pendingRefs=json(requested);
                    }
                    // A delayed scheduler cannot extend the manager's decision window.
                    long now=System.currentTimeMillis();
                    if (db.update("""
                            update review_grants set revision=?,next_step=?
                            where grant_ref=? and next_step>? and deadline>? and job_state='running'
                            """,revision,choice.finish()?null:now,ref,now,now)!=1) throw conflict();
                }
                else if (grant.source() && config.repositoryReview() && grant.watermark() != revision)
                    status = "rejected";
                else if (grant.ownerEvidence() && (revision != 1 || grant.watermark() != 1
                        || requested.size() != 1 || !grants.evidenceProgress(grant).canSteer())) status = "rejected";
                else {
                    if (grant.source()) {
                        phase = sourcePhase(grant, instruction);
                    } else if (config.synthetic() && config.getCodexSnapshot() != null) {
                        phase = CodexReadiness.phase(instruction);
                    }
                    var missing = phase == null ? missingDetails(grant, requested)
                            : db.queryForObject("select count(*) from review_commands where grant_ref=? and cli_phase=?",
                                    Integer.class, ref, phase) == 0 ? requested : List.<String>of();
                    if (missing.isEmpty()) status = "already_applied";
                    else if (grant.source() && (revision >= grant.plan().turns() || grant.watermark() < revision)) status = "rejected";
                    else {
                        revision++;
                        pendingRefs = json(missing);
                        if (grant.source() || grant.ownerEvidence()) brief = instruction;
                        db.update("update review_grants set revision=?,next_step=? where grant_ref=?",
                                revision, System.currentTimeMillis(), ref);
                        status = "applied";
                    }
                }
            }
            case CANCEL -> {
                text(args, "reason", 2048);
                if (grant.active()) {
                    revision++;
                    events.append(grant, "cancelled", "Review cancelled.", List.of());
                    db.update("update review_grants set job_state='cancelled',revision=?,next_step=null where grant_ref=?",
                            revision, ref);
                    status = "cancelled";
                } else status = "already_terminal";
            }
            default -> throw invalid();
        }
        if (chat && tool == ReviewTool.STEER && pendingRefs != null && grant.source() && config.isConnectedRepositories()
                && !grant.plan().catalog())
            approvals.checkPrivateCommand(grant,grants.connectedSource(grant));
        result.put("jobId", jobId);
        result.put("jobRevision", revision);
        result.put("status", status);
        if (!"cancelled".equals(status) && db.queryForObject(
                "select count(*) from review_commands where grant_ref=?", Integer.class, ref) >= 32) throw conflict();
        db.update("""
                insert into review_commands(grant_ref,command_id,request_hash,receipt,pending_refs,revision,cli_phase,manager_instruction)
                values(?,?,?,?,?,?,?,?)
                """, ref, command, digest, json(result), pendingRefs, revision, pendingRefs == null ? null : phase, brief);
        if (choice!=null) {
            db.update("""
                    insert into review_steers(grant_ref,command_id,event_id,event_seq,revision,operation,targets)
                    values(?,?,?,?,?,?,?)
                    """,ref,command,args.get("eventId"),args.get("eventSeq"),revision,choice.operation(),
                    json(Map.of("resultRefs",choice.targets())));
            if (choice.finish()) {
                // Same transaction as the receipt and consumed decision. No worker queue or model call.
                events.append(grant,"completed",Map.of("text","Approved checks complete.",
                        "decisionRequired",false,"evidenceRefs",grant.scope(),"respondingToCommandId",command,
                        "jobRevision",revision,"results",List.of()));
                events.stop(ref,"completed");
            }
        }
        return result;
    }

    static String instruction(Map<String,Object> args) {
        String value = text(args, "instruction", 2048);
        if (value.indexOf(0) >= 0 || !java.nio.charset.StandardCharsets.UTF_8.newEncoder().canEncode(value))
            throw invalid();
        return value;
    }

    private String sourcePhase(Grant grant, String instruction) {
        boolean repository = config.repositoryReview();
        if (!repository && (grant.revision() != 2 || grant.watermark() != 2)) return SourceReadiness.phase(instruction);
        var plan = grant.plan();
        if (grant.revision() >= plan.turns()) throw conflict();
        var turn = grants.managerTurn(grant, grant.revision()).orElseThrow(ReviewJson::conflict);
        // A steer can only consume the decision belonging to the latest completed call.
        var rows = db.query("""
                select p.cli_phase,e.payload from review_commands c
                join review_pilot_calls p on p.job_id=? and p.step=c.revision
                join review_events e on e.grant_ref=c.grant_ref and e.seq=p.step
                where c.grant_ref=? and c.revision=? and c.command_id=? and c.pending_refs is null
                  and ((p.step=1 and p.cli_phase='OVERVIEW' and c.cli_phase is null)
                       or (p.step>1 and p.cli_phase=c.cli_phase))
                  and p.state='received' and p.finding is not null
                """, (rs,i) -> {
            var event = object(rs.getString(2));
            if (!plan.permits(grant.revision(), rs.getString(1))
                    || !grant.jobId().equals(event.get("jobId")) || !Integer.valueOf(grant.revision()).equals(event.get("sequence"))
                    || !grant.runId().equals(event.get("runId")) || !grant.snapshotRef().equals(event.get("snapshotRef"))
                    || !grant.delegationId().equals(event.get("delegationId"))
                    || !"observation".equals(event.get("type"))
                    || !(event.get("data") instanceof Map<?,?> data) || !Boolean.TRUE.equals(data.get("decisionRequired"))
                    || !turn.commandId().equals(data.get("respondingToCommandId"))) return null;
            return rs.getString(1);
        }, grant.jobId(), grant.grantRef(), grant.revision(), turn.commandId()).stream().filter(Objects::nonNull).toList();
        if (rows.size() != 1) throw conflict();
        String area = instruction.strip().toUpperCase(Locale.ROOT);
        boolean explicit = ReviewPlan.SUPPORTED.contains(area) || StudioSkill.topic(area);
        if (explicit && !plan.areas().contains(area)) throw conflict();
        if (plan.ordered()) {
            String next = plan.areas().get(grant.revision() - 1);
            if (explicit && !area.equals(next)) throw conflict();
            return next;
        }
        // Only an exact legacy topic can change the order. Prose guides the turn, not its permissions.
        if (grant.revision() == 1) return "RELIABILITY".equals(area) ? "RELIABILITY" : "PERFORMANCE";
        return SourceReadiness.finalPhase(instruction, rows.getFirst());
    }

    // The locked grant fixes the snapshot. Inventory is event 1, and every subsequent
    // observation returns the full detail set for its refs, independent of phrasing.
    private Set<String> missingDetails(Grant grant, List<String> requested) {
        var missing = new LinkedHashSet<>(requested);
        for (var queued : db.queryForList("""
                select pending_refs from review_commands where grant_ref=? and pending_refs is not null
                """, String.class, grant.grantRef())) {
            missing.removeAll(refs(queued));
        }
        for (var payload : db.queryForList("""
                select payload from review_events where grant_ref=? and seq>1
                """, String.class, grant.grantRef())) {
            var event = object(payload);
            if ("observation".equals(event.get("type")) && event.get("data") instanceof Map<?, ?> data)
                missing.removeAll(evidence(data.get("evidenceRefs"), grant.scope()));
        }
        return missing;
    }

    private Map<String, Object> status(Grant grant, Map<String, Object> args, Map<String, Object> result) {
        if (grant.jobId() == null) {
            result.put("status", "unknown");
            return result;
        }
        String state = grant.active() && grant.deadline() <= System.currentTimeMillis() ? "expired" : grant.jobState();
        if ("completed".equals(state) && grant.source() && !grants.sourceComplete(grant)) state = "failed";
        result.put("jobId", grant.jobId());
        result.put("jobRevision", grant.revision());
        result.put("status", state);
        result.put("jobState", state);
        result.put("eventWatermark", grant.watermark());
        // Coverage here is the inventory, not a claim of a detailed check for every item.
        boolean complete = "completed".equals(state) && (!grant.ownerEvidence() || grants.evidenceComplete(grant));
        result.put("coverage", complete ? grant.scope() : List.of());
        String lookup = args.containsKey("lookupCommandId") ? id(args, "lookupCommandId") : null;
        var receipts = db.query("""
                select receipt from review_commands where grant_ref=? order by revision,command_id
                """, (rs, i) -> object(rs.getString(1)), grant.grantRef());
        result.put("receipts", receipts.stream().filter(r -> lookup == null || lookup.equals(r.get("commandId"))).toList());
        int from = args.containsKey("fromSequence") ? positive(args, "fromSequence") : 1;
        var replay = db.query("""
                select payload from review_events where grant_ref=? and seq>=? order by seq limit 16
                """, (rs, i) -> rs.getString(1), grant.grantRef(), from);
        if (config.adaptive()) {
            result.put("events",List.of());
            result.put("eventBodies",replay);
        } else result.put("events",replay.stream().map(ReviewJson::object).toList());
        result.put("replayAvailable", from <= grant.watermark() + 1 && from + replay.size() > grant.watermark());
        return result;
    }
}
