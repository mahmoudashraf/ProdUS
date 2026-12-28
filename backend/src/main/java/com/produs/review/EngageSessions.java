package com.produs.review;

import com.produs.entity.User;
import com.produs.repository.UserRepository;
import jakarta.servlet.*;
import jakarta.servlet.http.*;
import lombok.RequiredArgsConstructor;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.ResponseCookie;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.security.MessageDigest;
import java.util.*;

import static com.produs.review.ReviewJson.*;
import static java.nio.charset.StandardCharsets.UTF_8;

@Service
@RequiredArgsConstructor
@ConditionalOnProperty(name = "produs.engage.enabled", havingValue = "true")
public class EngageSessions {
    static final String COOKIE = "__Host-produs-engage";
    static final String SESSION = "/api/engage/session";
    private final JdbcTemplate db;
    private final EngageProperties settings;
    private final ReviewProperties review;
    private final UserRepository users;
    private final EngageHistory history;

    private void owner(User user) {
        if (user == null || user.getRole() != User.UserRole.PRODUCT_OWNER || !settings.getOwnerId().equals(user.getId()))
            throw denied();
    }

    private String sign(String value) {
        return ReviewSignatures.hmac(review.getAssertionSigningKey(), "produs-engage-session-v1:" + value);
    }

    @Transactional
    public void open(User user, HttpServletRequest req, HttpServletResponse res) {
        String target = settings.target(review);
        owner(user);
        long now = System.currentTimeMillis();
        if (!(req.getAttribute("verifiedLogin") instanceof String login) || !validId(login)
                || !(req.getAttribute("verifiedExpiry") instanceof Date expiry) || expiry.getTime() <= now) throw denied();
        long end = Math.min(now + 1800000, expiry.getTime());
        String loginHash = hash(json(List.of(user.getId(), login, target)));
        db.queryForObject("select id from users where id=? for update", UUID.class, user.getId());
        history.indexPrevious(target);
        if (req.getCookies() != null) {
            for (var previous : req.getCookies()) {
                if (COOKIE.equals(previous.getName())) db.update("""
                        update engage_conversations set expires_at=0,login_hash=conversation_id
                        where cookie_hash=? and login_hash<>?
                        """,hash(previous.getValue()),loginHash);
            }
        }
        var existing = db.queryForList("select conversation_id from engage_conversations where login_hash=? for update",
                String.class, loginHash);
        String id = existing.isEmpty() ? UUID.randomUUID().toString() : existing.getFirst();
        String cookie = sign(id + ":" + loginHash);
        if (existing.isEmpty()) {
            db.update("delete from engage_conversations where owner_id=? and expires_at<=? and pending_key is null and work_id is null",
                    user.getId(), now);
            db.update("insert into engage_conversations(conversation_id,owner_id,login_hash,cookie_hash,expires_at,target_hash) values(?,?,?,?,?,?)",
                    id, user.getId(), loginHash, hash(cookie), end, target);
        } else db.update("update engage_conversations set expires_at=? where conversation_id=?", end, id);
        setCookie(res, cookie, (end - now) / 1000);
    }

    private void setCookie(HttpServletResponse res, String value, long seconds) {
        res.addHeader("Set-Cookie", ResponseCookie.from(COOKIE, value).secure(true).httpOnly(true)
                .sameSite("Strict").path("/").maxAge(seconds).build().toString());
    }

    void close(String id, HttpServletResponse res) {
        db.update("update engage_conversations set expires_at=0,login_hash=conversation_id where conversation_id=?", id);
        setCookie(res, "", 0);
    }

    public OncePerRequestFilter filter() {
        return new OncePerRequestFilter() {
            @Override protected boolean shouldNotFilter(HttpServletRequest req) {
                return !req.getRequestURI().startsWith("/api/engage/");
            }

            @Override protected void doFilterInternal(HttpServletRequest req, HttpServletResponse res, FilterChain chain)
                    throws IOException, ServletException {
                res.setHeader("Cache-Control", "no-store");
                try {
                    String path = req.getRequestURI();
                    boolean get = "GET".equals(req.getMethod());
                    if (req.getQueryString() != null || (!get && !"POST".equals(req.getMethod()))
                            || (!get && !Objects.equals(settings.getOrigin(), req.getHeader("Origin")))
                            || get && !"same-origin".equals(req.getHeader("Sec-Fetch-Site"))
                            || (!get && (req.getContentType() == null ||
                                !"application/json".equalsIgnoreCase(req.getContentType().split(";")[0].strip()))))
                        throw denied();
                    if (!SESSION.equals(path)) authenticate(req);
                } catch (org.springframework.web.server.ResponseStatusException rejected) {
                    res.setStatus(403);
                    return;
                }
                chain.doFilter(req, res);
            }
        };
    }

    private void authenticate(HttpServletRequest req) {
        if (req.getHeader("Authorization") != null || req.getCookies() == null) throw denied();
        var cookies = Arrays.stream(req.getCookies()).filter(c -> COOKIE.equals(c.getName())).toList();
        if (cookies.size() != 1) throw denied();
        String cookie = cookies.getFirst().getValue();
        String csrf = sign("csrf:" + cookie);
        if (!"/api/engage/bootstrap".equals(req.getRequestURI()) && !MessageDigest.isEqual(csrf.getBytes(UTF_8),
                Objects.toString(req.getHeader("X-CSRF-Token"), "").getBytes(UTF_8))) throw denied();
        var id = db.queryForList("""
                select conversation_id from engage_conversations where cookie_hash=? and expires_at>?
                and target_hash=? and owner_id=?
                """, String.class, hash(cookie), System.currentTimeMillis(), settings.target(review), settings.getOwnerId());
        if (id.size() != 1) throw denied();
        User user = users.findById(settings.getOwnerId()).orElseThrow(ReviewJson::denied);
        owner(user);
        req.setAttribute("engageId", id.getFirst());
        req.setAttribute("engageCsrf", csrf);
        SecurityContextHolder.getContext().setAuthentication(
                UsernamePasswordAuthenticationToken.authenticated(user, null, List.of()));
    }
}
