package com.produs.security;

import com.produs.entity.User;
import com.produs.repository.UserRepository;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.util.ReflectionTestUtils;

import java.net.InetSocketAddress;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicInteger;

import static java.nio.charset.StandardCharsets.UTF_8;
import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.*;

class SupabaseJwtAuthenticationFilterTest {
    @Test
    void concurrentRequestsRevalidateEveryIdentityWithBoundedTransportAndNoRedirects() throws Exception {
        var server = HttpServer.create(new InetSocketAddress("127.0.0.1",0),32);
        var requests = new AtomicInteger();
        var redirects = new AtomicInteger();
        var active = new AtomicInteger();
        var max = new AtomicInteger();
        var users = mock(UserRepository.class);
        var filter = new SupabaseJwtAuthenticationFilter(users);
        var origin = "http://127.0.0.1:" + server.getAddress().getPort();
        ReflectionTestUtils.setField(filter, "supabaseUrl",origin);
        ReflectionTestUtils.setField(filter, "supabaseApiKey","fixture");
        var tokens = new HashMap<String,String>();
        var encoder = Base64.getUrlEncoder().withoutPadding();
        for (String id : List.of("one","two","rejected","redirect")) {
            var claims = "{\"sub\":\""+id+"\",\"email\":\""+id+"@example.invalid\",\"iss\":\""+origin+"/auth/v1\"}";
            tokens.put(id,"Bearer eyJhbGciOiJIUzI1NiJ9."+encoder.encodeToString(claims.getBytes(UTF_8))+".Zml4dHVyZQ");
            when(users.findBySupabaseId(id)).thenReturn(Optional.of(User.builder().supabaseId(id)
                    .email(id+"@example.invalid").role(User.UserRole.PRODUCT_OWNER).build()));
        }
        server.createContext("/auth/v1/user", exchange -> {
            try (exchange) {
                requests.incrementAndGet();
                max.accumulateAndGet(active.incrementAndGet(),Math::max);
                var auth = exchange.getRequestHeaders().getFirst("Authorization");
                if (tokens.get("redirect").equals(auth)) {
                    exchange.getResponseHeaders().set("Location",origin+"/other");
                    exchange.sendResponseHeaders(302,-1);
                } else {
                    boolean valid = (tokens.get("one").equals(auth) || tokens.get("two").equals(auth))
                            && "fixture".equals(exchange.getRequestHeaders().getFirst("apikey"));
                    exchange.sendResponseHeaders(valid ? 200 : 401,-1);
                }
            } finally { active.decrementAndGet(); }
        });
        server.createContext("/other", exchange -> {
            redirects.incrementAndGet();
            exchange.sendResponseHeaders(200,-1);
            exchange.close();
        });
        try (var handlers = Executors.newVirtualThreadPerTaskExecutor(); var callers = Executors.newFixedThreadPool(20)) {
            server.setExecutor(handlers);
            server.start();
            var pending = new ArrayList<Future<?>>();
            for (int i=0;i<12;i++) for (var entry : tokens.entrySet()) {
                pending.add(callers.submit(() -> {
                    try {
                        var request = new MockHttpServletRequest();
                        request.addHeader("Authorization",entry.getValue());
                        filter.doFilter(request, new MockHttpServletResponse(), (req,res) -> {});
                        var auth = SecurityContextHolder.getContext().getAuthentication();
                        if (Set.of("one","two").contains(entry.getKey()))
                            assertThat(((User)auth.getPrincipal()).getSupabaseId()).isEqualTo(entry.getKey());
                        else assertThat(auth).isNull();
                    } finally { SecurityContextHolder.clearContext(); }
                    return null;
                }));
            }
            for (var future : pending) future.get(15,TimeUnit.SECONDS);
            assertThat(requests.get()).isEqualTo(48);
            assertThat(redirects.get()).isZero();
            assertThat(max.get()).isBetween(1,12);
            verify(users,never()).findBySupabaseId("rejected");
        } finally {
            server.stop(0);
            filter.closeClient();
        }
    }
}
