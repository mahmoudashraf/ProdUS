package com.produs.review;

import com.produs.entity.User;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.*;

import static com.produs.review.ReviewJson.*;
import static java.nio.charset.StandardCharsets.UTF_8;

@Service
@RequiredArgsConstructor
class EngageMessages {
    private final EngageApprovals approvals;
    private final EngageRuntime runtime;
    private final EngageHistory history;
    private final ReviewProperties review;
    private final TransactionTemplate tx;
    private final JdbcTemplate db;

    record Pending(EngageRuntime.Call call, Map<String,Object> replay, EngageApprovals.Access renewal) {
        Pending(EngageRuntime.Call call, Map<String,Object> replay) { this(call,replay,null); }
    }

    static String query(Map<String,Object> body) {
        String question = text(body,"query",8000);
        if (!UTF_8.newEncoder().canEncode(question) || question.indexOf(0)>=0) throw invalid();
        return question;
    }

    Map<String,Object> restore(String id) {
        return tx.execute(status -> {
            var room = approvals.lock(id);
            if (room.workId() != null) return Map.of("conversationId",id,"workId",room.workId());
            if (review.adaptive() && room.pendingKey()!=null && room.workGrant()!=null) {
                var recovered=approvals.recoverTerminal(room);
                if (recovered!=null) {
                    db.update("update engage_conversations set work_id=?,pending_key=null where conversation_id=?",recovered,id);
                    return Map.of("conversationId",id,"workId",recovered);
                }
            }
            return Map.of("conversationId",id);
        });
    }

    private void control(Map<String,Object> body) {
        positive(body,"requestRevision");
        if (!Set.of("CANCEL","RESUME").contains(id(body,"command"))) throw invalid();
        if (body.keySet().equals(Set.of("command","requestRevision"))) return;
        if (!"RESUME".equals(body.get("command")) || body.size() != 3
                || !(body.get("directive") instanceof Map<?,?> directive) || !directive.keySet().equals(Set.of("query")))
            throw invalid();
        query(object(json(directive)));
    }

    private Pending claim(User owner, String id, String work, String key, Map<String,Object> body,
                          EngageApprovals.Access prepared) {
        var room = approvals.lock(id);
        String fingerprint = hash(json(List.of(work == null ? "messages" : "control:" + work, body)));
        var prior = db.queryForList("select body_hash,reply from engage_requests where conversation_id=? and request_key=?",id,key);
        if (!prior.isEmpty()) {
            var row = prior.getFirst();
            if (!fingerprint.equals(row.get("body_hash")) || row.get("reply") == null) throw conflict();
            return new Pending(null,object((String)row.get("reply")));
        }
        if (room.pendingKey() != null || !Objects.equals(work,room.workId())) throw conflict();
        String grant = room.workGrant();
        if (work == null) {
            if (!review.isStartsEnabled()) throw denied();
            String question = query(body);
            if (review.repositoryChat()) {
                if (!body.keySet().equals(Set.of("query"))) throw invalid();
                var access = prepared == null ? approvals.access(room) : prepared;
                if (prepared == null && access.target().link() != null) return new Pending(null,null,access);
                grant = approvals.authorizeMessage(owner,room,key,access);
            } else if (body.keySet().equals(Set.of("query","specialistApprovalHandle"))) {
                String handle = id(body,"specialistApprovalHandle");
                if (prepared == null) {
                    var target = approvals.reservePrivate(id,key,question,handle);
                    if (target != null) return new Pending(null,null,new EngageApprovals.Access(target,null));
                }
                grant = approvals.redeem(owner,id,key,question,handle,prepared == null ? null : prepared.target());
            } else {
                if (review.isTrackOnlyChat()) throw denied();
                if (!body.keySet().equals(Set.of("query"))) throw invalid();
                grant = null;
                db.update("delete from engage_approvals where conversation_id=?", id);
            }
        } else {
            control(body);
            if (!review.isStartsEnabled() && !"CANCEL".equals(body.get("command"))) throw denied();
            if ("RESUME".equals(body.get("command"))) approvals.checkResume(room);
        }
        var approval = work==null ? approvals.assignment(grant,query(body)) : approvals.assignment(grant);
        var call = new EngageRuntime.Call(id,work,key,body,approval,room.assignmentScope());
        if (call.approval() != null && call.approval().objective().length() > 2048) throw invalid();
        db.update("insert into engage_requests(conversation_id,request_key,body_hash) values(?,?,?)",id,key,fingerprint);
        db.update("update engage_conversations set pending_key=?,work_grant=?,assignment_scope=? where conversation_id=?",
                key,grant,runtime.assignment(call),id);
        return new Pending(call,null);
    }

    Map<String,Object> dispatch(User owner, String id, String work, String key, Map<String,Object> body) {
        if (key == null || !key.matches("[A-Za-z0-9][A-Za-z0-9._:-]{0,119}")) throw invalid();
        // Commit admission before the synchronous signed worker callback. An ambiguous send stays
        // locked for reconciliation. Never issue a second grant or retry a timed-out request.
        var pending = tx.execute(status -> claim(owner,id,work,key,body,null));
        var renewal = pending.renewal();
        if (renewal != null) {
            // Never hold the admission transaction across GitHub; recheck the full scope after renewal.
            approvals.renew(renewal.target());
            pending = tx.execute(status -> claim(owner,id,work,key,body,renewal));
        }
        if (pending.replay() != null) return pending.replay();
        var response = runtime.invoke(pending.call());
        tx.executeWithoutResult(status -> {
            var room = approvals.lock(id);
            if (!key.equals(room.pendingKey())) throw conflict();
            if (review.adaptive() && work==null && room.workGrant()!=null && db.update("""
                    update product_review_admissions set parent_goal=?
                    where route='chat' and conversation_digest=? and request_digest=? and (parent_goal is null or parent_goal=?)
                    and review_id=(select review_id from product_review_runs where grant_ref=?)
                    """,id(response,"workId"), hash(id), hash(json(List.of(id,key))),id(response,"workId"),room.workGrant())!=1)
                throw conflict();
            db.update("update engage_requests set reply=? where conversation_id=? and request_key=?",json(response),id,key);
            if (terminal(response)) finish(id,response);
            else db.update("update engage_conversations set pending_key=null,work_id=? where conversation_id=?",response.get("workId"),id);
        });
        return response;
    }

    private boolean terminal(Map<String,Object> response) {
        return response.get("goal") instanceof Map<?,?> goal && Boolean.TRUE.equals(goal.get("terminal"));
    }

    private void finish(String id, Map<String,Object> response) {
        history.record(id,response);
        var goal = (Map<?,?>) response.get("goal");
        boolean complete = "COMPLETE".equals(goal.get("state")) && Boolean.TRUE.equals(goal.get("reviewedByManager"))
                && goal.containsKey("answer") && goal.get("assignments") instanceof List<?> assignments
                && assignments.stream().anyMatch(item -> item instanceof Map<?,?> step
                    && review.getSpecialistId().equals(step.get("profile")) && "EXTERNAL".equals(step.get("execution"))
                    && "COMPLETE".equals(step.get("state")));
        db.update("""
                update product_review_runs set result=? where origin='chat' and result='pending'
                and grant_ref=(select work_grant from engage_conversations where conversation_id=?)
                """, complete ? "complete" : "incomplete",id);
        // Mark the parent only. Keep child authorization and its real receipts for late delivery
        // and cleanup. An authorization without a corresponding START remains ambiguous.
        db.update("""
                update review_grants set owner_target=case when owner_target='engage:claimed' and job_id is null
                    then 'engage:uncertain' else 'engage:terminal' end
                where grant_ref=(select work_grant from engage_conversations where conversation_id=?)
                and owner_target in ('engage','engage:claimed')
                """,id);
        db.update("""
                update engage_conversations set pending_key=null,work_id=null,work_grant=null,assignment_scope=null,
                last_work_id=?,last_result=? where conversation_id=?
                """, response.get("workId"),json(response),id);
    }

    Map<String,Object> poll(String id, String work) {
        var pending = tx.execute(status -> {
            var room = approvals.lock(id);
            var recent = db.queryForList("select last_result from engage_conversations where conversation_id=? and last_work_id=?",
                    String.class,id,work);
            if (!recent.isEmpty()) return new Pending(null,object(recent.getFirst()));
            if (!work.equals(room.workId())) throw denied();
            return new Pending(new EngageRuntime.Call(id,work,null,null,approvals.assignment(room.workGrant()),room.assignmentScope()),null);
        });
        if (pending.replay() != null) return pending.replay();
        var response = progress(pending.call(),runtime.invoke(pending.call()));
        if (terminal(response)) tx.executeWithoutResult(status -> {
            var room = approvals.lock(id);
            if (work.equals(room.workId()) && room.pendingKey() == null) finish(id,response);
        });
        return response;
    }

    // The parent can still be settling an unconfirmed command after the worker has stopped.
    private Map<String,Object> progress(EngageRuntime.Call call, Map<String,Object> response) {
        var approval = call.approval();
        if (approval==null || !review.catalogChat()) return response;
        boolean stopped = Boolean.TRUE.equals(db.queryForObject("""
                select exists(select 1 from engage_conversations c join review_grants g on g.grant_ref=c.work_grant
                    where c.conversation_id=? and c.work_id=? and c.work_grant=? and g.owner_id=c.owner_id
                    and g.job_state='failed' and g.next_step is null)
                """,Boolean.class,call.conversation(),call.work(),approval.reviewGrantRef()));
        if (!stopped) return response;
        var copy = new LinkedHashMap<>(response);
        copy.put("reviewStopped",true);
        return copy;
    }
}
