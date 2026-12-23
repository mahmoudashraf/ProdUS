package com.produs.network;

import com.produs.entity.User;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;
import java.util.UUID;

@RestController
@RequiredArgsConstructor
@RequestMapping("/api/expert-network")
class MyWorkController {
    private final NamedParameterJdbcTemplate db;

    record Assignment(UUID workspace, String name, String kind, UUID id, String title, String status) {}
    record Page(List<Assignment> items, boolean more) {}

    @GetMapping("/assignments")
    Page mine(@AuthenticationPrincipal User actor, @RequestParam(defaultValue="0") int page) {
        if (page < 0 || page > 100000) throw new IllegalArgumentException("Invalid page");
        var items = db.query("""
                with active_work as (
                    select w.id,w.name,w.package_instance_id from project_workspaces w
                    where w.status not in ('CLOSED','DELIVERED')
                    and (w.owner_id=:actor or exists(select 1 from workspace_participants p
                        where p.workspace_id=w.id and p.user_id=:actor and p.active))
                )
                select w.id workspace_id,w.name,'finding' kind,r.id,r.title,r.current_state,r.updated_at
                  from active_work w join scanner_risk_threads r on r.workspace_id=w.id
                 where r.owner_id=:actor and r.current_state not in ('FIXED_BY_LATEST_SCAN','ACCEPTED_RISK','FALSE_POSITIVE')
                union all
                select w.id,w.name,'service',m.id,s.name,m.status,m.updated_at
                  from active_work w join package_modules m on m.package_instance_id=w.package_instance_id
                  join service_modules s on s.id=m.service_module_id
                 where m.owner_id=:actor and m.status<>'ACCEPTED'
                 order by updated_at desc,workspace_id,kind,id limit 13 offset :offset
                """, Map.of("actor",actor.getId(),"offset",page*12),
                (r,i)->new Assignment(r.getObject(1,UUID.class), r.getString(2),r.getString(3),
                        r.getObject(4,UUID.class),r.getString(5),r.getString(6)));
        return new Page(items.stream().limit(12).toList(),items.size()>12);
    }
}
