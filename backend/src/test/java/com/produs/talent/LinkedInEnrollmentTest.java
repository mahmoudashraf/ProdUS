package com.produs.talent;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.produs.entity.User;
import org.junit.jupiter.api.Test;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class LinkedInEnrollmentTest {
    private final ObjectMapper json = new ObjectMapper();
    private final Instant login = Instant.parse("2026-12-27T08:55:59.869322Z");
    private final User owner = User.builder().supabaseId("same-account").build();
    private final ObjectNode account = json.createObjectNode().put("id", owner.getSupabaseId())
            .put("last_sign_in_at", login.toString());
    private final ArrayNode identities = account.putArray("identities");
    private final ObjectNode linkedin = identities.addObject().put("provider", "linkedin_oidc")
            .put("id", "member").put("last_sign_in_at", login.minusSeconds(19).toString())
            .put("updated_at", login.toString());
    private final ObjectNode userInfo = json.createObjectNode().put("sub", "member");
    private final ArrayNode amr = json.createArrayNode();
    private final ObjectNode method = amr.addObject().put("method", "oauth").put("timestamp", login.getEpochSecond());

    LinkedInEnrollmentTest() {
        linkedin.putObject("identity_data").put("sub", "member");
        identities.addObject().put("provider", "email").put("last_sign_in_at", login.minusSeconds(7291).toString())
                .put("updated_at", login.minusSeconds(7291).toString());
    }

    private String verify() {
        return LinkedInEnrollment.subject(owner, amr, account, userInfo, login.plusSeconds(212));
    }

    private void denied() {
        assertThatThrownBy(this::verify).isInstanceOf(ResponseStatusException.class)
                .hasMessageContaining("403");
    }

    @Test void repeatedOAuthOnMagicLinkAccountMatchesCurrentSession() {
        assertThat(verify()).isEqualTo("member");
        method.put("provider", "linkedin_oidc");
        assertThat(verify()).isEqualTo("member");
        assertThatThrownBy(() -> LinkedInEnrollment.subject(owner, amr, account, userInfo, login.plusSeconds(601)))
                .isInstanceOf(ResponseStatusException.class);
    }

    @Test void updatedIdentityIsNotProofOfOAuth() {
        method.put("method", "otp");
        denied();
        method.put("method", "oauth").put("timestamp", login.minusSeconds(18).getEpochSecond());
        denied();
        method.put("timestamp", login.getEpochSecond()).put("provider", "github");
        denied();
    }

    @Test void requiresSameAccountAndProviderSubject() {
        userInfo.put("sub", "other");
        denied();
        userInfo.put("sub", "member");
        linkedin.remove("id");
        denied();
        linkedin.put("id", "different");
        denied();
        linkedin.put("id", "member");
        account.put("id", "different");
        denied();
    }

    @Test void refusesStaleOrAmbiguousIdentity() {
        linkedin.put("updated_at", login.minusSeconds(6).toString());
        denied();
        linkedin.put("updated_at", "not-a-time");
        denied();
        linkedin.put("updated_at", login.toString());
        identities.addObject().put("provider", "github").put("updated_at", login.toString());
        denied();
    }
}
