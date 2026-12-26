package com.produs.talent;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.nimbusds.jwt.SignedJWT;
import com.produs.entity.User;
import jakarta.servlet.http.HttpServletRequest;
import lombok.RequiredArgsConstructor;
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
class LinkedInEnrollment {
    private final ObjectMapper mapper;
    private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5))
            .followRedirects(HttpClient.Redirect.NEVER).build();
    @Value("${supabase.url}") private String supabase;
    @Value("${supabase.api-key}") private String key;

    String verify(User user, HttpServletRequest request, String providerToken) {
        try {
            var auth = request.getHeader("Authorization");
            if (auth == null || !auth.startsWith("Bearer ") || providerToken == null || providerToken.isBlank()
                    || providerToken.length() > 4096 || !supabase.startsWith("https://")) throw denied();
            var jwt = SignedJWT.parse(auth.substring(7)).getJWTClaimsSet();
            if (!jwt.getIssuer().equals(supabase+"/auth/v1") || !jwt.getSubject().equals(user.getSupabaseId())
                    || !jwt.getExpirationTime().toInstant().isAfter(Instant.now())) throw denied();
            // Revalidate this exact bearer with the project, not user-editable OAuth metadata.
            var account = fetch(supabase+"/auth/v1/user", auth, true);
            var linkedIn = fetch("https://api.linkedin.com/v2/userinfo", "Bearer " + providerToken, false);
            return subject(user, mapper.valueToTree(jwt.getClaim("amr")),account,linkedIn,Instant.now());
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw denied();
        } catch (Exception e) {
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
        if (sub.isBlank() || sub.length()>255 || !user.getSupabaseId().equals(account.path("id").asText())) throw denied();
        var login=Instant.parse(account.path("last_sign_in_at").asText());
        if (login.isBefore(now.minusSeconds(600)) || login.isAfter(now.plusSeconds(5))) throw denied();
        boolean oauth=false, linkedin=false;
        for (var method:amr) {
            if ("oauth".equals(method.path("method").asText())
                    && Math.abs(login.getEpochSecond()-method.path("timestamp").asLong())<=5) oauth=true;
        }
        for (var id:account.path("identities")) {
            if (!id.hasNonNull("last_sign_in_at")) continue;
            var time=Instant.parse(id.get("last_sign_in_at").asText());
            if (Math.abs(Duration.between(time,login).toSeconds())>5) continue;
            if (!"linkedin_oidc".equals(id.path("provider").asText()) ||
                    !sub.equals(id.path("identity_data").path("sub").asText())) throw denied();
            linkedin=true;
        }
        if (!oauth || !linkedin) throw denied();
        return sub;
    }

    private static ResponseStatusException denied(){
        return new ResponseStatusException(HttpStatus.FORBIDDEN,"Sign in again with LinkedIn to apply.");
    }
}
