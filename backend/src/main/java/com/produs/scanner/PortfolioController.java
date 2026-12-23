package com.produs.scanner;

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
@RequestMapping("/api/scanner")
class PortfolioController {
    private final NamedParameterJdbcTemplate db;

    record Priority(UUID product, UUID finding, String title, int blockers, boolean legacy) {}

    @GetMapping("/portfolio")
    List<Priority> portfolio(@AuthenticationPrincipal User user, @RequestParam List<UUID> products) {
        if (products.isEmpty() || products.size() > 6) throw new IllegalArgumentException("Select up to six products.");
        // Never load full evidence into Home. Only legacy imports without threads need reconciliation.
        return db.query("""
                with owned as (
                    select id from product_profiles where owner_id=:owner and id in (:ids)
                ), ranked as (
                    select r.product_profile_id, r.id, r.title,
                        count(*) over (partition by r.product_profile_id) as total,
                        row_number() over (partition by r.product_profile_id order by
                            case when r.severity='CRITICAL' then 0 else 1 end, r.updated_at desc, r.id) as position_in_product
                    from scanner_risk_threads r join owned p on p.id=r.product_profile_id
                    where r.severity in ('HIGH','CRITICAL')
                      and r.current_state not in ('ACCEPTED_RISK','FALSE_POSITIVE','FIXED_BY_LATEST_SCAN')
                )
                select p.id, r.id, r.title, coalesce(r.total,0),
                    not exists(select 1 from scanner_risk_threads a where a.product_profile_id=p.id)
                    and exists(select 1 from normalized_findings f where f.product_profile_id=p.id)
                from owned p left join ranked r on r.product_profile_id=p.id and r.position_in_product=1
                """, Map.of("owner", user.getId(), "ids", products),
                (rs, i) -> new Priority(rs.getObject(1, UUID.class), rs.getObject(2, UUID.class),
                        rs.getString(3), rs.getInt(4), rs.getBoolean(5)));
    }
}
