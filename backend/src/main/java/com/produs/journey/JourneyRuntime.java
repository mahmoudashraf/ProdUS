package com.produs.journey;

import com.fasterxml.jackson.databind.node.ObjectNode;
import com.produs.review.ReviewProperties;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import java.net.http.*;
import java.time.*;
import java.util.*;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import static java.nio.charset.StandardCharsets.UTF_8;
import static com.produs.journey.JourneyData.*;

@Service @RequiredArgsConstructor @Slf4j
class JourneyRuntime {
    private final JourneySettings config;
    private final ReviewProperties reviews;
    private final HttpClient client=HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5))
            .followRedirects(HttpClient.Redirect.NEVER).build();

    boolean ready(){
        var origin=config.getOrigin();
        if(!config.isRecommendations()||origin==null||!"https".equals(origin.getScheme())||origin.getHost()==null
                ||origin.getUserInfo()!=null||config.getMaxDailyStarts()<1||config.getTimeoutSeconds()<1||config.getTimeoutSeconds()>130)return false;
        for(var value:Arrays.asList(config.getSigningKey(),config.getApiKey(),config.getSubject(),config.getRelease(),
                config.getIssuer(),config.getAudience(),config.getTenantId(),config.getCustomerId(),config.getDeploymentId(),config.getTaskHash()))
            if(value==null||value.isBlank())return false;
        return config.getRelease().matches("[A-Za-z0-9._:-]{1,160}")&&config.getSigningKey().length()>=32
                &&config.getApiKey().length()>=32&&!config.getApiKey().equals(config.getSigningKey())
                &&!config.getSubject().equals(reviews.getApplicationSubject())
                &&Collections.disjoint(List.of(config.getApiKey(),config.getSigningKey()),
                        Arrays.asList(reviews.getBackendApiKey(),reviews.getAssertionSigningKey()));
    }
    HttpRequest request(String code,ObjectNode input,UUID trigger) throws Exception {
        allow(ready()&&Set.of("journey-next","journey-plan","journey-assess","journey-experiment","journey-interpret").contains(code));
        allow(!code.equals("journey-assess")||config.isAssessment());
        var claims=obj("sub",config.getSubject(),"subjectType","TRUSTED_BACKEND","callerType","TRUSTED_BACKEND",
                "authMode","PRIVATE_RUNTIME_BACKEND_MEDIATED","tenantId",config.getTenantId(),"deploymentId",config.getDeploymentId(),
                "customerId",config.getCustomerId(),"iss",config.getIssuer(),"aud",config.getAudience(),
                "scopes",List.of("task:"+code+":execute"),"exp",Instant.now().plusSeconds(160).toString());
        var enc=Base64.getUrlEncoder().withoutPadding();
        String segment=enc.encodeToString(claims.toString().getBytes(UTF_8));
        Mac mac=Mac.getInstance("HmacSHA256");
        mac.init(new SecretKeySpec(config.getSigningKey().getBytes(UTF_8),"HmacSHA256"));
        var body=obj("input",input,"correlationId",trigger).toString().getBytes(UTF_8);
        check(body.length<65536);
        return HttpRequest.newBuilder(config.getOrigin().resolve("/api/tasks/v1/tasks/"+code+"/execute"))
                .header("X-AIFABRIC-RUNTIME-API-KEY",config.getApiKey())
                .header("X-AIFABRIC-RUNTIME-AUTHORIZATION","Bearer rpa1."+segment+"."+enc.encodeToString(mac.doFinal(segment.getBytes(UTF_8))))
                .header("If-Match","\""+config.getRelease()+"\"").header("Content-Type","application/json")
                .timeout(Duration.ofSeconds(config.getTimeoutSeconds())).POST(HttpRequest.BodyPublishers.ofByteArray(body)).build();
    }
    ObjectNode execute(String code,ObjectNode input,UUID trigger){
        // Legacy contracts remain readable by the offline compatibility test only.
        allow(Set.of("journey-next","journey-plan","journey-assess").contains(code));
        if(code.equals("journey-assess"))one(input,"topic","demand","alternative");
        long started=System.nanoTime();
        String stage="transport";
        int http=0;
        try{
            var response=client.send(request(code,input,trigger),HttpResponse.BodyHandlers.ofInputStream());
            http=response.statusCode();
            try(var stream=response.body()){
                stage="http-status";
                check(http==200);
                stage="body";
                byte[] bytes=stream.readNBytes(65537);check(bytes.length<=65536);
                var body=read(new String(bytes,UTF_8));
                stage="result";
                try {return parse(code,body);}
                catch(RuntimeException rejected){
                    if(!publicationMatches(code,body))stage="publication";
                    else if(!noEffects(body))stage="side-effects";
                    throw rejected;
                }
            }
        }catch(Exception ex){
            if(ex instanceof InterruptedException)Thread.currentThread().interrupt();
            // Never log a remote body, exception text, headers, or user-supplied evidence.
            log.warn("Unconfirmed journey task={} command={} stage={} http={} elapsedMs={}",
                    code,trigger,ex instanceof HttpTimeoutException ? "timeout" : stage,http,
                    (System.nanoTime()-started)/1_000_000);
            return obj("status","unconfirmed");
        }
    }
    ObjectNode parse(String code,ObjectNode body){
        check(publicationMatches(code,body)&&noEffects(body));
        var result=obj("run",text(body,"runId",160),"configuration",config.getTaskHash(),"contract","journey.v1");
        if("INPUT_REQUIRED".equals(body.path("status").asText()))
            return result.put("status","input-required").put("question",text(body.path("inputRequirement"),"message",2000));
        check("SUCCEEDED".equals(body.path("status").asText())&&body.path("output").isObject());
        result.set("output",body.get("output"));
        return result.put("status","draft");
    }
    private boolean publicationMatches(String code,ObjectNode body){
        return code.equals(body.path("taskCode").asText())&&config.getRelease().equals(body.path("configurationVersion").asText())
                &&config.getTaskHash().equals(body.path("taskConfigurationHash").asText())&&"1".equals(body.path("outputSchemaVersion").asText());
    }
    private boolean noEffects(ObjectNode body){
        return body.path("sideEffectsExecuted").isBoolean()&&!body.path("sideEffectsExecuted").asBoolean()
                &&"NONE".equals(body.path("sideEffectsStatus").asText())&&!body.hasNonNull("review")&&!body.hasNonNull("actionProposal")
                &&!body.hasNonNull("failure")&&body.path("actionExecutions").isEmpty();
    }
}
