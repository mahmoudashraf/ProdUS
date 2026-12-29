package com.produs.review;

import com.produs.entity.User;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.*;

import static com.produs.review.ReviewJson.*;
import static com.produs.review.ReviewRuntimeClient.unavailable;

@Service
@RequiredArgsConstructor
public class EngageHistory {
    private final JdbcTemplate db;
    private final EngageProperties settings;
    private final ReviewProperties review;
    private final EngageRuntime runtime;
    private final EngageApprovals approvals;

    // A software release or a fresh login changes execution authority, not the history's owner.
    private String brain() {
        return hash(json(List.of(review.getTenantId(), review.getCustomerId(), review.getDeploymentId(),
                settings.getInstallationId(), settings.getOrigin())));
    }

    // Before retiring a login, adopt only its already projected result on the exact current binding.
    void indexPrevious(String target) {
        db.query("""
                select conversation_id,last_result from engage_conversations c
                where owner_id=? and target_hash=? and last_result is not null
                and not exists (select 1 from engage_history h
                    where h.conversation_id=c.conversation_id and h.work_id=c.last_work_id)
                for update
                """, (org.springframework.jdbc.core.RowCallbackHandler) rs ->
                record(rs.getString(1), object(rs.getString(2))), settings.getOwnerId(), target);
    }

    void record(String conversation, Map<String,Object> response) {
        if (!conversation.equals(response.get("conversationId")) || !(response.get("goal") instanceof Map<?,?> goal)
                || !Boolean.TRUE.equals(goal.get("terminal")) || !Boolean.TRUE.equals(goal.get("reviewedByManager"))
                || !"COMPLETE".equals(goal.get("state")) || !(goal.get("answer") instanceof String answer)) return;
        String work = id(response,"workId");
        var requests = db.query("""
                select request_key,reply from engage_requests where conversation_id=? and reply is not null
                """, (rs,n) -> {
            var reply = object(rs.getString(2));
            return "WORK_ACCEPTED".equals(reply.get("type")) && conversation.equals(reply.get("conversationId"))
                    && work.equals(reply.get("workId")) ? rs.getString(1) : null;
        },conversation).stream().filter(Objects::nonNull).toList();
        if (requests.size() != 1) return;
        db.update("""
                insert into engage_history(owner_id,product_id,brain_hash,conversation_id,work_id,request_key,answer_hash,completed_at)
                values(?,?,?,?,?,?,?,?)
                """,settings.getOwnerId(),settings.getProductId(),brain(),conversation,work,requests.getFirst(),
                hash(answer),System.currentTimeMillis());
    }

    record Turn(String question, String answer, Instant askedAt, Instant answeredAt) {}
    private record Link(String work, String request, String digest) {}

    private boolean installed(User user, UUID product) {
        if (!settings.isEnabled() || user == null || user.getRole()!=User.UserRole.PRODUCT_OWNER
                || product==null || !product.equals(settings.getProductId())
                || !user.getId().equals(settings.getOwnerId())) return false;
        try {
            settings.target(review);
            return true;
        } catch (org.springframework.web.server.ResponseStatusException disabled) {
            return false;
        }
    }

    public boolean available(User user, UUID product) {
        if (!installed(user,product)) return false;
        return db.queryForObject("""
                select exists(select 1 from engage_history h join product_profiles p
                    on p.id=h.product_id and p.owner_id=h.owner_id
                    where h.owner_id=? and h.product_id=? and h.brain_hash=?)
                """, Boolean.class, user.getId(), product, brain());
    }

    public boolean repositoryChat(User user, UUID product) {
        return installed(user,product) && review.repositoryChat();
    }

    Map<String,Object> read(String session) {
        var owner = settings.getOwnerId();
        var product = settings.getProductId();
        var rooms = db.queryForList("""
                select p.name,c.work_id,c.pending_key,c.expires_at,c.repository_binding
                from product_profiles p join engage_conversations c on p.owner_id=c.owner_id
                where p.owner_id=? and p.id=? and c.conversation_id=? and c.target_hash=? and c.expires_at>?
                """,owner,product,session,settings.target(review),System.currentTimeMillis());
        if (rooms.size()!=1) throw denied();
        var room = rooms.getFirst();
        var history = db.queryForList("""
                select conversation_id from engage_history where owner_id=? and product_id=? and brain_hash=?
                order by completed_at desc,conversation_id desc limit 1
                """,String.class,owner,product,brain());
        var turns = history.isEmpty() ? List.of() : transcript(history.getFirst());
        boolean connected = review.repositoryChat();
        return Map.of("productName",room.get("name"),"active",room.get("work_id")!=null,
                "repositoryChat",connected,"canStart",canStart(session,room),"turns",turns);
    }

    private boolean canStart(String session, Map<String,Object> room) {
        if (!review.isStartsEnabled()) return false;
        if (review.repositoryChat()) {
            try {
                if (room.get("pending_key")!=null) return false;
                approvals.access((String)room.get("repository_binding"),((Number)room.get("expires_at")).longValue());
                return true;
            } catch (org.springframework.web.server.ResponseStatusException unavailable) {
                return false;
            }
        }
        if (!review.isTrackOnlyChat()) return true;
        try {
            ReviewTracking.available(db, review, session);
            return true;
        } catch (org.springframework.web.server.ResponseStatusException unavailable) {
            return false;
        }
    }

    private List<Turn> transcript(String conversation) {
        var links = db.query("""
                select work_id,request_key,answer_hash from engage_history
                where owner_id=? and product_id=? and brain_hash=? and conversation_id=?
                order by completed_at desc limit 50
                """,(rs,n) -> new Link(rs.getString(1),rs.getString(2),rs.getString(3)),
                settings.getOwnerId(),settings.getProductId(),brain(),conversation);
        var messages = runtime.history(conversation);
        var turns = new ArrayList<Turn>();
        for (var link : links.reversed()) {
            var user = message(messages,"USER",link.request());
            var ai = message(messages,"AI","goal-final:"+link.work());
            if (!(user.get("content") instanceof String question) || question.isBlank() || question.length()>8000
                    || !(ai.get("content") instanceof String answer) || !hash(answer).equals(link.digest())
                    || !(user.get("sequence") instanceof Number before) || !(ai.get("sequence") instanceof Number after)
                    || before.longValue()>=after.longValue()) throw unavailable();
            turns.add(new Turn(question,answer,Instant.parse(user.get("createdAt").toString()),
                    Instant.parse(ai.get("createdAt").toString())));
        }
        return turns;
    }

    private Map<?,?> message(List<?> messages, String role, String key) {
        var matches = messages.stream().filter(m -> m instanceof Map<?,?> row && role.equals(row.get("role"))
                && key.equals(row.get("clientMessageId"))).toList();
        if (matches.size()!=1) throw unavailable();
        return (Map<?,?>)matches.getFirst();
    }
}
