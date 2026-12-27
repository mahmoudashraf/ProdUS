package com.produs.talent;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.nimbusds.jwt.SignedJWT;
import com.produs.entity.User;
import jakarta.servlet.http.HttpServletRequest;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import java.net.URI;
import java.net.http.*;
import java.time.*;

/** Only called on explicit enrollment. Both tokens are transient; neither goes in an application or audit log. */
@Service
@RequiredArgsConstructor
@Slf4j
class LinkedInEnrollment {
    private final ObjectMapper mapper;
    private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5))
            .followRedirects(HttpClient.Redirect.NEVER).build();
    @Value("${supabase.url}") private String supabase;
    @Value("${supabase.api-key}") private String key;

    String verify(User user, HttpServletRequest request, String providerToken) {
        String stage = "session";
        try {
            var auth = request.getHeader("Authorization");
            if (auth == null || !auth.startsWith("Bearer ") || providerToken == null || providerToken.isBlank()
                    || providerToken.length() > 4096 || !supabase.startsWith("https://")) throw denied();
            var jwt = SignedJWT.parse(auth.substring(7)).getJWTClaimsSet();
            if (!jwt.getIssuer().equals(supabase+"/auth/v1") || !jwt.getSubject().equals(user.getSupabaseId())
                    || !jwt.getExpirationTime().toInstant().isAfter(Instant.now())) throw denied();
            // Revalidate this exact bearer with the project, not user-editable OAuth metadata.
            stage = "supabase-account";
            var account = fetch(supabase+"/auth/v1/user", auth, true);
            stage = "linkedin-userinfo";
            var linkedIn = fetch("https://api.linkedin.com/v2/userinfo", "Bearer " + providerToken, false);
            stage = "identity-match";
            return subject(user, mapper.valueToTree(jwt.getClaim("amr")),account,linkedIn,Instant.now());
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw denied();
        } catch (Exception e) {
            log.warn("LinkedIn enrollment rejected at stage={}", stage);
            throw denied();
        }
    }

    private JsonNode fetch(String url,String auth,boolean project) throws Exception {
        var builder = HttpRequest.newBuilder(URI.create(url)).timeout(Duration.ofSeconds(8)).header("Authorization",auth);
        if (project) builder.header("apikey",key);
        var result = http.send(builder.GET().build(),HttpResponse.BodyHandlers.ofString());
        if (result.statusCode()!=200) throw denied();
        return mapper.readTree(result.body());
    }

    static String subject(User user, JsonNode amr, JsonNode account, JsonNode identity, Instant now) {
        String sub=identity.path("sub").asText("");
        if (!identity.path("sub").isTextual() || sub.isBlank() || sub.length()>255
                || !user.getSupabaseId().equals(account.path("id").asText())
                || !amr.isArray() || !account.path("identities").isArray()) throw denied();
        var login=timestamp(account.path("last_sign_in_at"));
        if (login.isBefore(now.minusSeconds(600)) || login.isAfter(now.plusSeconds(5))) throw denied();
        boolean oauth=false, linkedin=false;
        for (var method:amr) {
            var issued=method.path("timestamp");
            if ("oauth".equals(method.path("method").asText()) && issued.isIntegralNumber() && issued.canConvertToLong()
                    && issued.longValue() >= login.getEpochSecond()-5 && issued.longValue() <= login.getEpochSecond()+5) {
                if (method.has("provider") && !"linkedin_oidc".equals(method.path("provider").asText())) throw denied();
                oauth=true;
            }
        }
        for (var id:account.path("identities")) {
            // Supabase can retain the first sign-in on the identity, updating only
            // updated_at on repeat OAuth. Neither timestamp is proof of login by itself.
            boolean signedIn=nearLogin(id.path("last_sign_in_at"),login);
            if (!signedIn && !nearLogin(id.path("updated_at"),login)) continue;
            if (linkedin || !"linkedin_oidc".equals(id.path("provider").asText())
                    || !sub.equals(id.path("identity_data").path("sub").textValue())
                    || ((!signedIn || id.has("id")) && !sub.equals(id.path("id").textValue()))) throw denied();
            linkedin=true;
        }
        if (!oauth || !linkedin) throw denied();
        return sub;
    }

    private static boolean nearLogin(JsonNode value, Instant login) {
        return !value.isMissingNode() && !value.isNull()
                && Duration.between(timestamp(value),login).abs().compareTo(Duration.ofSeconds(5))<=0;
    }

    private static Instant timestamp(JsonNode value) {
        try {
            return Instant.parse(value.asText(""));
        } catch (java.time.format.DateTimeParseException e) {
            throw denied();
        }
    }

    private static ResponseStatusException denied(){
        return new ResponseStatusException(HttpStatus.FORBIDDEN,"Sign in again with LinkedIn to apply.");
    }
}
