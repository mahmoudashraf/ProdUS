package com.produs.review;

import com.produs.review.OpenAiEvidenceClient.Decision;
import com.produs.review.OpenAiEvidenceClient.Signal;
import com.produs.review.ReviewGrants.Fact;
import com.produs.review.ReviewGrants.Grant;
import com.produs.scanner.ScannerProperties;
import jakarta.annotation.PostConstruct;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;

import java.util.*;
import java.util.stream.Collectors;

import static com.produs.review.ReviewJson.refs;

/** One durable call per step. Never retry an uncertain dispatch. */
@Component
@RequiredArgsConstructor
@ConditionalOnProperty(name = "produs.review.openai-enabled", havingValue = "true")
class PilotReviewWorker {
    // Full 128k input + 256 output at $0.15/$0.60 per million, with margin. No tools or retries.
    static final int RESERVATION = 25_000;
    private long leaseMillis() {
        return config.sourceReview() ? config.repositoryBudget().windowMillis() + 10_000L : 30_000;
    }
    private final ReviewProperties config;
    private final ScannerProperties scanner;
    private final JdbcTemplate db;
    private final TransactionTemplate tx;
    private final ReviewGrants grants;
    private final ReviewEvents events;
    private final OpenAiEvidenceClient provider;
    private CodexReadiness codex;
    private CodexSession connectedSession;
    private CodexSession evidenceSession;
    @Value("${server.port:8080}")
    private int serverPort;

    private record Call(String ref, String job, int step, String command, List<String> keys,
                        List<Signal> signals, long reservedAt, CodexReadiness.Task task, ReviewRepository repository,
                        SecurityDetail.Category securityCategory, String instruction, UUID ownerId, UUID productId,
                        ReviewProperties.RepositoryBudget budget) {}

    @PostConstruct
    void validateRole() {
        if (serverPort != -1 || !config.isWorkerEnabled() || !config.pilotConfigured() || config.isEnabled()
                || config.isOwnerEnabled() || config.isDeliveryEnabled() || config.isStartsEnabled() || scanner.isWorkerEnabled()
                || scanner.isSchedulerEnabled() || !provider.ready())
            throw new IllegalStateException("Evidence pilot requires an isolated, configured private worker");
        if (config.isOwnerEvidenceEnabled()) {
            evidenceSession = new CodexSession(java.nio.file.Path.of("/usr/local/bin/codex"),
                    java.nio.file.Path.of("/review/sessions"));
            if (!evidenceSession.ready()) throw new IllegalStateException("Finding review needs local Codex");
        } else if (config.isConnectedRepositories()) {
            connectedSession = new CodexSession(java.nio.file.Path.of("/usr/local/bin/codex"),
                    java.nio.file.Path.of("/review/sessions"), config.repositoryBudget().seconds + 3);
            if (!connectedSession.ready() || !java.nio.file.Files.isExecutable(java.nio.file.Path.of("/usr/bin/git")))
                throw new IllegalStateException("Repository reviewer requires Git and a private session directory");
        } else if (config.getCodexSnapshot() != null) {
            codex = new CodexReadiness(config, provider);
            if (!codex.ready()) throw new IllegalStateException("Codex runtime or approved snapshot not available");
        }
        if (config.repositoryReview()) {
            RepositoryIsolation.require(java.nio.file.Path.of("/usr/local/bin/codex"), java.nio.file.Path.of("/review/sessions"));
        }
    }

    // FINISH runs on the receiver, without another model turn to release this worker's files.
    @Scheduled(fixedDelayString = "${produs.review.checkout-cleanup-ms:15000}")
    void reapSettled() throws java.io.IOException {
        if (connectedSession==null || !config.adaptive()) return;
        RepositoryCheckout.reapTerminal(connectedSession.root(), job -> db.queryForObject("""
                select count(*) from review_grants g where g.job_id=? and g.review_mode='SOURCE'
                and g.binding_id=? and g.binding_revision=? and g.application_subject=?
                and g.specialist_release_id=? and g.specialist_id=?
                and g.job_state in ('completed','failed','cancelled','expired')
                and not exists (select 1 from review_pilot_calls c where c.job_id=g.job_id and c.state='reserved')
                """,Integer.class,job.toString(),config.getBindingId(),config.getBindingRevision(),
                config.getApplicationSubject(),config.getReleaseId(),config.getSpecialistId())==1);
    }

    @Scheduled(fixedDelayString = "${produs.review.poll-ms:2000}")
    void poll() {
        if (!provider.ready() || (config.getCodexSnapshot() != null) != (codex != null)
                || connectedSession != null && !connectedSession.ready() || codex != null && !codex.ready()
                || evidenceSession != null && !evidenceSession.ready()) return;
        long now = System.currentTimeMillis();
        String scope = config.admissionScope(config.workerMode());
        String heartbeat = config.sourceReview() ? """
                update review_pilot_budget set source_scope_hash=?,source_last_seen=?,studio_seen_at=? where singleton=1 and pilot_id=?
                and binding_id=? and (source_scope_hash is null or source_scope_hash=?)
                """ : """
                update review_pilot_budget set scope_hash=?,last_seen=? where singleton=1 and pilot_id=?
                and binding_id=? and (scope_hash is null or scope_hash=?)
                """;
        int updated = config.sourceReview()
                ? db.update(heartbeat, scope, now, config.studioEnabled() ? now : null, config.getPilotId(), config.getBindingId(), scope)
                : db.update(heartbeat, scope, now, config.getPilotId(), config.getBindingId(), scope);
        if (updated != 1) return;
        Call call = tx.execute(status -> claim());
        if (call == null) return;
        // The transaction must commit before any outbound call. Never poll from an enclosing transaction.
        if (org.springframework.transaction.support.TransactionSynchronizationManager.isActualTransactionActive())
            throw new IllegalStateException("Cannot dispatch from an open transaction");
        if (!Boolean.TRUE.equals(tx.execute(status -> {
            if (current(call) != null) return true;
            db.update("update review_pilot_calls set state='discarded' where job_id=? and step=? and state='reserved'",
                    call.job(), call.step());
            return false;
        }))) return;
        if (call.task() != null) {
            CodexReadiness reviewer;
            try {
                reviewer = call.repository() == null ? codex : new CodexReadiness(call.repository(), connectedSession,
                        provider, call.repository().access(config, call.ownerId(), call.productId()), call.budget());
            } catch (ResponseStatusException unavailable) {
                tx.executeWithoutResult(status -> finish(call, null, null));
                return;
            }
            var result = reviewer.ready() ? reviewer.review(call.task(),
                    () -> Boolean.TRUE.equals(tx.execute(status -> current(call) != null))) : Optional.<CodexReadiness.Result>empty();
            tx.executeWithoutResult(status -> finish(call, null, result.orElse(null)));
        } else {
            var response = reviewEvidence(call);
            tx.executeWithoutResult(status -> finish(call, response.orElse(null), null));
            if (call.step() == 2 && config.isOwnerEvidenceEnabled()) {
                // Publish the terminal event only after the detail transaction has committed.
                tx.executeWithoutResult(status -> {
                    var grant = grants.lock(call.ref());
                    if (grant.ownerEvidence() && call.job().equals(grant.jobId()) && grant.watermark() == 2
                            && verified(grant) != null) closeEvidence(grant);
                });
            }
        }
    }

    private Optional<Decision> reviewEvidence(Call call) {
        if (call.securityCategory() != null)
            return new SecurityDetail(evidenceSession, provider).review(UUID.fromString(call.job()),
                    call.signals().getFirst(), call.securityCategory(),
                    () -> Boolean.TRUE.equals(tx.execute(status -> current(call) != null)));
        if (call.instruction() != null)
            return provider.review(call.signals(), call.command() != null, call.instruction());
        return provider.review(call.signals(), call.command() != null);
    }

    private void closeEvidence(Grant grant) {
        var progress = grants.evidenceProgress(grant);
        if (!progress.idle()) return;
        if (grant.revision() != 2 || grant.watermark() != 2 || !progress.complete()) {
            fail(grant, "Partial review. Saved priorities are available, but the detailed check was not confirmed.");
            return;
        }
        events.append(grant, "completed", progress.prioritized()
                + " prioritized, 1 examined in detail. No new scan was performed.", grant.scope());
        events.stop(grant.grantRef(), "completed");
    }

    private Call claim() {
        long now = System.currentTimeMillis();
        var due = db.queryForList("""
                select grant_ref from review_grants where binding_id=? and application_subject=? and next_step<=?
                and review_mode=? and snapshot_ref like 'ai-%' order by next_step limit 1 for update skip locked
                """, String.class, config.getBindingId(), config.getApplicationSubject(), now, config.workerMode().name());
        if (due.isEmpty()) return null;
        var grant = grants.lock(due.getFirst());
        var snapshot = verified(grant);
        if (snapshot == null) return null;

        String command = null;
        List<String> keys = grant.scope();
        if (grant.watermark() > 0) {
            var pending = db.query("""
                    select command_id,pending_refs from review_commands where grant_ref=? and pending_refs is not null
                    order by revision limit 1
                    """, (rs, i) -> Map.entry(rs.getString(1), refs(rs.getString(2))), grant.grantRef());
            if (pending.isEmpty()) {
                if (config.adaptive()) {
                    fail(grant,"The manager did not confirm the next decision within the approved window.");
                    return null;
                }
                if (grant.ownerEvidence()) {
                    closeEvidence(grant);
                    return null;
                }
                if (grant.source() && !grants.sourceComplete(grant)) {
                    fail(grant, "Incomplete review. Not all approved checks were received.");
                    return null;
                }
                events.append(grant, "completed", config.sourceReview()
                        ? "Only the selected files and requested topics were reviewed. This is not a release verdict."
                        : codex == null ? "Evidence triage and requested follow-ups complete."
                        : "Only the requested documentation phases were reviewed. Unrequested phases remain unchecked.", keys);
                events.stop(grant.grantRef(), "completed");
                return null;
            }
            command = pending.getFirst().getKey();
            keys = pending.getFirst().getValue();
        }
        var adaptive=config.adaptive()?AdaptiveTurn.load(db,config,grant):null;
        int step = adaptive==null ? grant.watermark() + 1 : grant.revision();
        if (grant.ownerEvidence() && (grant.evidenceReservedMicros() != config.admissionReservation(grant.mode())
                || step > 2 || step != grant.revision() || step == 2 && keys.size() != 1)) {
            fail(grant, "The two-step review or its reservation could not be confirmed.");
            return null;
        }
        var prior = db.queryForList("select reserved_at from review_pilot_calls where job_id=? and step=?",
                Long.class, grant.jobId(), step);
        if (!prior.isEmpty()) {
            long until = prior.getFirst() + leaseMillis();
            if (until > now) db.update("update review_grants set next_step=? where grant_ref=?", until, grant.grantRef());
            else {
                db.update("update review_pilot_calls set state='uncertain' where job_id=? and step=?", grant.jobId(), step);
                fail(grant, "Worker response not confirmed. No automatic retry.");
            }
            return null;
        }
        SecurityDetail.Category category = grant.securityGuidance() && step == 2
                ? snapshot.facts().get(keys.getFirst()).securityCategory() : null;
        if (grant.securityGuidance() && step == 2 && category == null) {
            fail(grant, "The approved finding category could not be confirmed.");
            return null;
        }
        var budget = grant.source() ? ReviewEvents.turnBudget(grant.plan(), grant.watermark(),
                grant.deadline() - now, config.repositoryBudget()) : null;
        if (adaptive!=null) {
            int pending=grant.plan().areas().size()-adaptive.state().advanced();
            if (grant.deadline()-now<=AdaptivePolicy.needed(config,1+pending,pending)
                    || step > grant.plan().turns() + AdaptivePolicy.optional(grant.plan().areas().size())
                    || grant.trackingSession()==null && step*config.reservation(grant.mode())>grant.sourceBudgetMicros()) {
                fail(grant,"The remaining approved turns no longer fit.");
                return null;
            }
            budget=config.repositoryBudget();
            if (grant.trackingSession()!=null)
                budget=budget.track(config.getTrackedChatModel(), usage -> recordUsage(grant.jobId(), step, usage));
        }
        int requiredMillis = budget != null ? budget.windowMillis() :
                codex == null && category == null ? 16_000 : 24_000;
        if (grant.source() && budget == null || grant.deadline() - now < requiredMillis
                || !grant.scope().containsAll(keys) || keys.isEmpty()) {
            fail(grant, "Insufficient time or evidence for a review.");
            return null;
        }
        boolean useCodex = codex != null || connectedSession != null;
        List<Signal> signals = useCodex ? List.of() : keys.stream().map(key -> {
            Fact f = snapshot.facts().get(key);
            if (config.isOwnerEvidenceEnabled()) return new Signal(f.type().name(), f.severity().name(),
                    f.confidence().name(), f.state().name(), f.redaction(), f.fileBytes());
            return new Signal(f.type().name(), f.severity().name(), f.confidence().name());
        }).toList();
        CodexReadiness.Task task = null;
        ReviewGrants.ManagerTurn turn = null;
        if (grant.source() || grant.ownerEvidence()) {
            turn = grants.managerTurn(grant, step).orElse(null);
            if (turn == null || step > 1 && !turn.commandId().equals(command)
                    || (step == 1 || grant.ownerEvidence()) && turn.phase() != null) {
                fail(grant, "Review command receipt or instruction could not be confirmed.");
                return null;
            }
        }
        String instruction = turn == null ? null : turn.instruction();
        // The shared manager selects the refs and phase, but its free text can
        // contain a repository brief. It is not evidence for either security step.
        if (grant.securityGuidance()) instruction = "Prioritize only the selected saved metadata. State uncertainty.";
        if (useCodex) {
            var previous = db.query("""
                    select cli_phase,finding,step from review_pilot_calls where job_id=? and state='received' order by step
                    """, (rs,i) -> {
                if (rs.getInt(3) != i + 1) return null;
                return new CodexReadiness.Turn(rs.getString(1), rs.getString(2));
            },grant.jobId());
            String phase;
            if (command == null) phase = config.sourceReview() ? "OVERVIEW" : "README";
            else if (turn != null) phase = turn.phase();
            else phase = db.queryForObject("select cli_phase from review_commands where grant_ref=? and command_id=?",
                    String.class, grant.grantRef(), command);
            var thread = db.queryForObject("select cli_thread from review_grants where grant_ref=?", UUID.class, grant.grantRef());
            if (previous.size()!=step-1 || (step==1)!=(thread==null) || phase == null
                    || previous.stream().anyMatch(item -> item == null || adaptive==null && phase.equals(item.phase()))) {
                fail(grant, "Review thread or phase could not be confirmed.");
                return null;
            }
            if (grant.source()) {
                if (step != grant.revision() || !(adaptive==null ? grant.plan().permits(step,phase)
                        : adaptive.state().phases().getLast().equals(phase))) {
                    fail(grant, "The requested check is outside this review.");
                    return null;
                }
                for (int i = 0; i < previous.size(); i++) {
                    var priorTurn = grants.managerTurn(grant, i + 1).orElse(null);
                    var item = previous.get(i);
                    if (priorTurn == null || !item.phase().equals(i == 0 ? "OVERVIEW" : priorTurn.phase())) {
                        fail(grant, "Prior review instruction could not be confirmed.");
                        return null;
                    }
                    previous.set(i, new CodexReadiness.Turn(item.phase(), item.finding(), priorTurn.instruction()));
                }
            }
            task = new CodexReadiness.Task(UUID.fromString(grant.jobId()),thread,phase,previous,
                    grant.scope().stream().map(snapshot.ids()::get).toList(), keys.stream().map(snapshot.ids()::get).toList(),
                    instruction, grant.plan(), grant.methodDigest(),
                    grant.verificationContext()==null ? null : ReviewJson.object(grant.verificationContext()),adaptive,
                    config.isFindingValidationEnabled());
        }
        int reserve = grant.trackingSession()==null ? config.reservation(grant.mode()) : 0;
        if (grant.mode() == ReviewProperties.Mode.LEGACY && db.update("""
                update review_pilot_budget set reserved_micros=reserved_micros+?
                where singleton=1 and scope_hash=? and reserved_micros+?<=ceiling_micros
                """, reserve, config.admissionScope(grant.mode()), reserve) != 1) {
            fail(grant, "The evidence review budget has been reached.");
            return null;
        }
        db.update("""
                insert into review_pilot_calls(job_id,step,reserved_at,reserved_micros,state,cli_phase)
                values(?,?,?,?,'reserved',?)
                """, grant.jobId(), step, now, reserve, task == null ? null : task.phase());
        db.update("update review_grants set next_step=? where grant_ref=?", now + leaseMillis(), grant.grantRef());
        return new Call(grant.grantRef(), grant.jobId(), step, command, keys, signals, now, task,
                connectedSession == null ? null : grants.connectedSource(grant), category, instruction,
                grant.ownerId(), grant.productId(), budget);
    }

    // Called outside the claim/finish transactions, before interpreting the response.
    void recordUsage(String job, int step, RepositoryTurn.Usage usage) {
        if (db.update("""
                insert into review_response_usage(job_id,step,ordinal,model,input_tokens,output_tokens,
                    cached_tokens,reasoning_tokens,provider_completed,uncached_quarter_micros) values(?,?,?,?,?,?,?,?,?,?)
                """, job,step,usage.ordinal(),usage.model(),usage.input(),usage.output(),
                usage.cached(),usage.reasoning(),usage.completed(),usage.uncachedQuarterMicros())!=1)
            throw ReviewJson.conflict();
    }

    private ReviewGrants.Snapshot verified(Grant grant) {
        if (!grant.active()) return null;
        if (grant.deadline() <= System.currentTimeMillis()) {
            events.stop(grant.grantRef(), "expired");
            return null;
        }
        try {
            grants.requireCurrentMethod(grant);
            if (grant.trackingSession()!=null)
                ReviewTracking.find(db,config,grant.trackingSession()).requireActive(grant.deadline());
            return grants.verify(grant);
        } catch (ResponseStatusException blocked) {
            events.stop(grant.grantRef(), "failed");
            return null;
        }
    }

    private Grant current(Call call) {
        Grant grant = grants.lock(call.ref());
        if (!call.job().equals(grant.jobId()) || (config.adaptive()?grant.revision():grant.watermark()+1) != call.step()
                || System.currentTimeMillis() >= call.reservedAt() + leaseMillis() || verified(grant) == null)
            return null;
        return grant;
    }

    private void finish(Call call, Decision decision, CodexReadiness.Result result) {
        Grant grant = current(call);
        boolean failed = result == null && decision == null;
        String state = grant == null ? "discarded" : failed ? "unconfirmed" : "received";
        Integer input = decision == null ? null : decision.inputTokens();
        Integer output = decision == null ? null : decision.outputTokens();
        if (result != null) {
            input = result.inputTokens();
            output = result.outputTokens();
        }
        String finding = result == null ? null : result.finding();
        if (config.isOwnerEvidenceEnabled() && decision != null) {
            var saved = new LinkedHashMap<String,Object>();
            saved.put("focus",call.keys().get(decision.focus()-1));
            saved.put("reason",decision.reason());
            saved.put("check",decision.check().description);
            if (decision.advice() != null) saved.put("advice",decision.advice());
            finding = ReviewJson.json(saved);
        }
        var method = result == null || grant == null || !grant.source() ? null : call.task().deliveredMethod();
        int updated = db.update("""
                update review_pilot_calls set state=?,input_tokens=?,output_tokens=?,finding=?,delivered_method=?
                where job_id=? and step=? and state='reserved'
                """, state, input, output, grant == null ? null : finding, method, call.job(), call.step());
        if (grant == null || updated != 1) return;
        if (failed) {
            fail(grant, call.securityCategory() == null
                    ? "AI evidence review failed or returned an invalid result. No automatic retry."
                    : "The security review could not be confirmed. No fix was suggested or applied.");
            return;
        }
        if (result != null) {
            if (db.update("""
                    update review_grants set cli_thread=? where grant_ref=? and (cli_thread is null or cli_thread=?)
                    """, result.thread(), grant.grantRef(), result.thread()) != 1) throw ReviewJson.conflict();
        }
        if (!observe(grant, call, result == null ? details(call, decision) : result.finding())) return;
        if (call.command() != null) db.update("update review_commands set pending_refs=null where grant_ref=? and command_id=?",
                grant.grantRef(), call.command());
        if (config.adaptive()) {
            // Terminal decisions were committed by observe. Never schedule a second completion.
            db.update("""
                    update review_grants set next_step=? where grant_ref=? and job_state='running'
                    """, System.currentTimeMillis()+AdaptivePolicy.DECISION_MS,grant.grantRef());
            return;
        }
        if (grant.source() && config.repositoryReview() && call.step() == grant.plan().turns()) {
            events.stop(grant.grantRef(), "completed");
            return;
        }
        events.scheduleNext(grant, System.currentTimeMillis());
    }

    private record Receipt(String commandId, String status, int revision) {}

    // Rejected and stale commands can share a revision with the command that actually ran.
    private Receipt receipt(Grant grant, Call call) {
        String status = call.step() == 1 ? "accepted" : "applied";
        var matches = db.query("""
                select command_id,receipt,cli_phase from review_commands where grant_ref=? and revision=?
                """, (rs, i) -> {
            String id = rs.getString(1);
            var saved = ReviewJson.object(rs.getString(2));
            if (!status.equals(saved.get("status")) || !id.equals(saved.get("commandId"))
                    || !grant.runId().equals(saved.get("runId")) || !grant.delegationId().equals(saved.get("delegationId"))
                    || !call.job().equals(saved.get("jobId")) || !Integer.valueOf(call.step()).equals(saved.get("jobRevision")))
                return null;
            if (call.step() > 1 && (!id.equals(call.command())
                    || call.task() != null && !call.task().phase().equals(rs.getString(3))))
                return null;
            return new Receipt(id, status, call.step());
        }, call.ref(), call.step()).stream().filter(Objects::nonNull).toList();
        return matches.size() == 1 ? matches.getFirst() : null;
    }

    private boolean observe(Grant grant, Call call, String text) {
        if (!grant.source() && !grant.ownerEvidence()) {
            events.append(grant, "observation", text, call.keys());
            return true;
        }
        var receipt = receipt(grant, call);
        if (receipt == null || receipt.revision() != grant.revision()) {
            db.update("update review_pilot_calls set state='discarded',finding=null where job_id=? and step=?",
                    call.job(), call.step());
            fail(grant, "Review command receipt could not be confirmed.");
            return false;
        }
        if (grant.ownerEvidence()) {
            if (call.step() == 1) events.decisionNeeded(grant, text, call.keys(), receipt.commandId());
            else events.append(grant, "observation", text, call.keys());
            return true;
        }
        // Only the signed event gets steering context. Never rewrite the CLI's exact transcript.
        var remaining = new ArrayList<>(grant.plan().areas());
        for (var turn : call.task().previous()) remaining.remove(turn.phase());
        remaining.remove(call.task().phase());
        var adaptive=call.task().adaptive();
        if (remaining.size() != grant.plan().turns()-call.step()+(adaptive==null?0:adaptive.state().followed()))
            throw ReviewJson.conflict();
        var data = ReviewJson.object(text);
        // Keep the phase and approved remainder ahead of the deliberately empty findings.
        if (call.repository() != null && call.task().verification() == null && RepositorySession.orientationOnly(call.task())) {
            var priority = List.of("coveragePhase", "remainingTopics", "findingsExpected", "completedTopics", "nextOperation");
            var orientation = new TreeMap<String,Object>(Comparator.<String>comparingInt(key -> {
                int rank = priority.indexOf(key);
                return rank < 0 ? priority.size() : rank;
            }).thenComparing(Comparator.naturalOrder()));
            orientation.putAll(data);
            data = orientation;
            data.put("coveragePhase", "ORIENTATION");
            data.put("findingsExpected", false);
            data.put("completedTopics", List.of());
            data.put("nextOperation", "STEER");
            if (call.task().plan().catalog()) {
                data.put("skillCatalog", ChatSkills.catalog(call.task().plan().skills().stream()
                        .map(StudioSkill::card).toList()));
            }
        }
        data.put("remainingTopics", remaining);
        data.put("lastReceipt", Map.of("status", receipt.status(), "jobRevision", receipt.revision()));
        String observation = adaptive!=null && adaptive.discovery() && call.step()>1
                ? AdaptiveTurn.projection(data,text) : ReviewJson.json(data);
        if (observation.length() > 4096) {
            if (adaptive==null) throw ReviewJson.conflict();
            fail(grant,"Review exceeds the approved observation limit.");
            return false;
        }
        // One wake for the last check: a separate terminal event could overtake
        // the manager's final decision and leave it without reconciled coverage.
        String event;
        if (adaptive!=null) {
            var results=adaptive.results(call.job(),call.step(),data);
            long left=grant.deadline()-System.currentTimeMillis();
            if (left<=AdaptivePolicy.needed(config,remaining.size(),remaining.size())) {
                fail(grant,"Not enough time remains to confirm the approved review.");
                return false;
            }
            var choices=adaptive.state().options(config,grant.plan().areas().size(),adaptive.canInvestigate(results),left);
            if (choices.isEmpty() && (!remaining.isEmpty() || !grants.sourceCallsComplete(grant))) {
                fail(grant,"The approved coverage could not be confirmed.");
                return false;
            }
            var signed=new LinkedHashMap<String,Object>();
            signed.put("text",observation);
            signed.put("evidenceRefs",call.keys());
            signed.put("decisionRequired",!choices.isEmpty());
            signed.put("jobRevision",receipt.revision());
            signed.put("respondingToCommandId",receipt.commandId());
            signed.put("results",results);
            if (!choices.isEmpty()) signed.put("decisionOptions",choices);
            var appended=events.appendWithin(grant,choices.isEmpty()?"completed":"observation",signed,
                    config.getAdaptiveMaxEventBytes());
            if (appended.isEmpty()) {
                fail(grant,"Review exceeds the approved event size.");
                return false;
            }
            event=appended.get();
            if (choices.isEmpty()) events.stop(grant.grantRef(),"completed");
        } else if (remaining.isEmpty() && config.repositoryReview()) {
            if (!grants.sourceCallsComplete(grant)) {
                fail(grant, "The final check could not be confirmed.");
                return false;
            }
            if (grant.plan().areas().size() > 2)
                observation = RepositoryRecap.terminal(data, call.task().previous());
            event = events.append(grant, "completed", observation, call.keys());
        } else if (remaining.isEmpty()) {
            events.append(grant, "observation", observation, call.keys());
            return true;
        } else event = events.decisionNeeded(grant, observation, call.keys(), receipt.commandId());
        if (call.repository() != null && call.step() > 1 && call.task().verification() == null) {
            db.update("""
                    insert into review_finding_handoff(grant_ref,step,job_id,command_id,event_id,observation_digest,created_ms)
                    values(?,?,?,?,?,?,?)
                    """, grant.grantRef(), call.step(), call.job(), receipt.commandId(), event,
                    ReviewJson.hash(text), System.currentTimeMillis());
        }
        return true;
    }

    private String details(Call call, Decision decision) {
        boolean detail = call.command() != null;
        var rows = java.util.stream.IntStream.range(0, call.keys().size()).mapToObj(i -> {
            var signal = call.signals().get(i);
            return call.keys().get(i) + ": " + (detail ? "severity=" + signal.severity()
                    + ", confidence=" + signal.confidence() + ", redaction=" + Objects.requireNonNullElse(signal.redaction(),"REDACTED")
                    : signal.type() + (signal.state() == null ? "" : ", status=" + signal.state()))
                    + (signal.fileBytes() == null ? "" : ", file size=" + signal.fileBytes() + " bytes");
        }).collect(Collectors.joining("; "));
        var advice = decision.advice();
        return rows + ". AI priority: " + call.keys().get(decision.focus() - 1)
                + " (" + decision.reason() + "). " + decision.check().description
                + (advice == null ? "" : " Saved category: " + call.securityCategory()
                + ". Unconfirmed, metadata only. Conditional fix and verification: " + ReviewJson.json(advice));
    }

    private void fail(Grant grant, String message) {
        events.append(grant, "failed", message, List.of());
        events.stop(grant.grantRef(), "failed");
    }
}
