package com.produs.security;

import com.produs.entity.User;
import com.produs.repository.UserRepository;
import com.nimbusds.jwt.SignedJWT;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.annotation.PreDestroy;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.authentication.WebAuthenticationDetailsSource;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.Collections;
import java.util.Optional;
import java.util.concurrent.Executors;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Semaphore;
import java.util.concurrent.TimeUnit;

@Slf4j
@Component
@RequiredArgsConstructor
public class SupabaseJwtAuthenticationFilter extends OncePerRequestFilter {

    private static final String LOOMAI_KNOWLEDGE_EXPORT_PATH = "/api/ai/loomai/knowledge-export";

    private final UserRepository userRepository;
    private static final Duration TIMEOUT = Duration.ofSeconds(10);
    // Reuse the transport only. Credentials, responses and identities stay request-local.
    private final Semaphore validationSlots = new Semaphore(12);
    private final ExecutorService authPool = Executors.newFixedThreadPool(4,
            Thread.ofPlatform().daemon().name("produs-auth-", 0).factory());
    private final HttpClient authClient = HttpClient.newBuilder()
            .executor(authPool)
            .connectTimeout(TIMEOUT)
            .followRedirects(HttpClient.Redirect.NEVER)
            .build();

    @PreDestroy
    void closeClient() {
        authClient.shutdownNow();
        authPool.shutdownNow();
    }
    
    @Value("${supabase.url}")
    private String supabaseUrl;
    
    @Value("${supabase.api-key}")
    private String supabaseApiKey;
    
    @Override
    protected boolean shouldNotFilter(HttpServletRequest request) {
        return LOOMAI_KNOWLEDGE_EXPORT_PATH.equals(request.getRequestURI());
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain filterChain)
            throws ServletException, IOException {
        if (SecurityContextHolder.getContext().getAuthentication() != null) {
            filterChain.doFilter(request, response);
            return;
        }
        
        String authHeader = request.getHeader("Authorization");
        
        if (authHeader != null && authHeader.startsWith("Bearer ")) {
            String token = authHeader.substring(7);

            if (token.startsWith("mock-token-")) {
                filterChain.doFilter(request, response);
                return;
            }
            
            try {
                SignedJWT signedJWT = SignedJWT.parse(token);
                
                if (verifyToken(signedJWT, token)) {
                    String supabaseId = signedJWT.getJWTClaimsSet().getSubject();
                    String email = signedJWT.getJWTClaimsSet().getStringClaim("email");
                    
                    if (supabaseId == null || email == null) {
                        log.warn("JWT token missing required claims (sub or email)");
                        return;
                    }
                    
                    // Find or create user
                    Optional<User> userOpt = userRepository.findBySupabaseId(supabaseId);
                    User user;
                    
                    if (userOpt.isPresent()) {
                        user = userOpt.get();
                        log.debug("Found existing user: {}", email);
                    } else {
                        // Create new user from JWT claims
                        user = User.builder()
                                .supabaseId(supabaseId)
                                .email(email)
                                .role(User.UserRole.PRODUCT_OWNER)
                                .build();
                        user = userRepository.save(user);
                        log.info("Created new user: {}", email);
                    }
                    
                    // Set authentication
                    UsernamePasswordAuthenticationToken authentication = 
                            new UsernamePasswordAuthenticationToken(
                                    user,
                                    null,
                                    Collections.singletonList(new SimpleGrantedAuthority("ROLE_" + user.getRole().name()))
                            );
                    authentication.setDetails(new WebAuthenticationDetailsSource().buildDetails(request));
                    if ("/api/engage/session".equals(request.getRequestURI())) {
                        request.setAttribute("verifiedLogin", signedJWT.getJWTClaimsSet().getStringClaim("session_id"));
                        request.setAttribute("verifiedExpiry", signedJWT.getJWTClaimsSet().getExpirationTime());
                    }
                    SecurityContextHolder.getContext().setAuthentication(authentication);
                    log.debug("Authentication set for user: {}", email);
                } else {
                    log.warn("JWT token verification failed");
                }
            } catch (Exception e) {
                log.warn("Error processing JWT token: {}", e.getMessage());
            }
        }
        
        filterChain.doFilter(request, response);
    }

    private boolean verifyToken(SignedJWT signedJWT, String token) throws Exception {
        try {
            // Check if token is not expired
            java.util.Date now = new java.util.Date();
            java.util.Date exp = signedJWT.getJWTClaimsSet().getExpirationTime();
            if (exp != null && exp.before(now)) {
                log.warn("JWT token has expired");
                return false;
            }
            
            // Check if token is issued by our Supabase instance
            String issuer = signedJWT.getJWTClaimsSet().getIssuer();
            if (issuer == null || !issuer.equals(supabaseUrl + "/auth/v1")) {
                log.warn("JWT token issuer not recognized: {}", issuer);
                return false;
            }
            
            // Verify token with Supabase's auth endpoint - PROPER VALIDATION
            if (!verifyTokenWithSupabase(token)) {
                log.warn("Token verification failed with Supabase");
                return false;
            }
            
            // Additional security checks
            String sub = signedJWT.getJWTClaimsSet().getSubject();
            String email = signedJWT.getJWTClaimsSet().getStringClaim("email");
            
            if (sub == null || email == null) {
                log.warn("JWT token missing required claims (sub or email)");
                return false;
            }
            
            log.debug("JWT token verified successfully with Supabase validation");
            return true;
            
        } catch (Exception e) {
            log.error("Error verifying JWT token", e);
            return false;
        }
    }

    private boolean verifyTokenWithSupabase(String token) {
        boolean acquired = false;
        try {
            acquired = validationSlots.tryAcquire(2, TimeUnit.SECONDS);
            if (!acquired) return false;
            HttpRequest request = HttpRequest.newBuilder()
                .uri(URI.create(supabaseUrl + "/auth/v1/user"))
                .timeout(TIMEOUT)
                .header("apikey", supabaseApiKey)
                .header("Authorization", "Bearer " + token)
                .GET()
                .build();
            
            var response = authClient.send(request, HttpResponse.BodyHandlers.discarding());
            
            if (response.statusCode() == 200) {
                log.debug("Token verified successfully with Supabase");
                return true;
            } else {
                log.warn("Token verification failed with Supabase: HTTP {}", response.statusCode());
                return false;
            }
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            return false;
        } catch (Exception e) {
            log.warn("Supabase verification unavailable");
            return false;
        } finally {
            if (acquired) validationSlots.release();
        }
    }
}
