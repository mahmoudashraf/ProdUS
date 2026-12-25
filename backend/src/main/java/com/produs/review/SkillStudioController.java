package com.produs.review;

import com.produs.entity.User;
import com.produs.service.AuditService;
import lombok.RequiredArgsConstructor;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.*;

@RestController
@RequestMapping("/api/admin/review-skills")
@RequiredArgsConstructor
@PreAuthorize("hasRole('ADMIN')")
public class SkillStudioController {
    private final JdbcTemplate db;
    private final ReviewProperties config;
    private final AuditService audit;

    record Edit(String markdown, String area, UUID token) {}
    record Entry(StudioSkill.Card card, String markdown, StudioSkill.Card published, UUID token, Instant editedAt) {}
    record Library(boolean enabled, boolean workerReady, List<Entry> entries) {}
    record Check(StudioSkill.Card card, String prompt) {}

    @GetMapping
    public Library list() {
        return new Library(config.studioEnabled(), StudioCatalog.ready(db, config),
                db.query("select * from review_skill_studio order by edited_at desc,area", (rs, i) -> {
                    var draft = StudioSkill.parse(rs.getString("draft"));
                    var published = rs.getString("published");
                    return new Entry(draft.card(), draft.markdown(),
                            published == null ? null : StudioSkill.parse(published).card(),
                            rs.getObject("edit_token", UUID.class), rs.getTimestamp("edited_at").toInstant());
                }));
    }

    @PostMapping("/validate")
    public Check validate(@RequestBody Edit edit) {
        return new Check(checked(edit).card(), null);
    }

    @PostMapping("/test")
    public Check preview(@RequestBody Edit edit) {
        var skill = checked(edit);
        return new Check(skill.card(), skill.preview());
    }

    private StudioSkill checked(Edit edit) {
        var skill = StudioSkill.parse(edit.markdown());
        if (edit.token() != null && !skill.card().area().equals(edit.area()))
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "The ID is fixed. Create a new skill to change it.");
        if (edit.token() == null && !db.queryForList("select area from review_skill_studio where area=?",
                skill.card().area()).isEmpty()) throw stale();
        return skill;
    }

    @PostMapping("/{action:draft|publish}")
    @Transactional
    public Library write(@AuthenticationPrincipal User admin, @PathVariable String action, @RequestBody Edit edit) {
        var skill = checked(edit);
        var area = skill.card().area();
        boolean publish = "publish".equals(action);
        if (publish) skill.preview();
        var next = UUID.randomUUID();
        if (edit.token() == null) {
            try {
                db.update("""
                        insert into review_skill_studio(area,draft,published,edit_token,edited_by,edited_at)
                        values(?,?,?,?,?,current_timestamp)
                        """, area, skill.markdown(), publish ? skill.markdown() : null, next, admin.getId());
            } catch (DuplicateKeyException race) {
                throw stale();
            }
        } else if (db.update("""
                update review_skill_studio set draft=?, published=case when ? then ? else published end,
                    edit_token=?, edited_by=?, edited_at=current_timestamp where area=? and edit_token=?
                """, skill.markdown(), publish, skill.markdown(), next, admin.getId(), area, edit.token()) != 1)
            throw stale();
        audit.logAdminAction(admin.getId(), publish ? "PUBLISH_REVIEW_SKILL" : "SAVE_REVIEW_SKILL",
                area + ":" + skill.card().digest());
        return list();
    }

    @PostMapping("/disable")
    @Transactional
    public Library disable(@AuthenticationPrincipal User admin, @RequestBody Edit edit) {
        if (db.update("""
                update review_skill_studio set published=null,edit_token=?,edited_by=?,edited_at=current_timestamp
                where area=? and edit_token=? and published is not null
                """, UUID.randomUUID(), admin.getId(), edit.area(), edit.token()) != 1) throw stale();
        audit.logAdminAction(admin.getId(), "DISABLE_REVIEW_SKILL", edit.area());
        return list();
    }

    private static ResponseStatusException stale() {
        return new ResponseStatusException(HttpStatus.CONFLICT, "That ID already exists or changed. Reload the library.");
    }
}
