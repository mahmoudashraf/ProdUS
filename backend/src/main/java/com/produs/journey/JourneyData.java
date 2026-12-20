package com.produs.journey;

import com.fasterxml.jackson.core.JsonParser;
import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import java.util.*;
import java.time.LocalDate;
import java.security.*;
import java.nio.charset.StandardCharsets;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

final class JourneyData {
    static final ObjectMapper JSON=new ObjectMapper().enable(JsonParser.Feature.STRICT_DUPLICATE_DETECTION)
            .enable(DeserializationFeature.FAIL_ON_TRAILING_TOKENS);
    static ObjectNode obj(Object... fields) {
        ObjectNode n=JSON.createObjectNode();
        for (int i=0;i<fields.length;i+=2) n.set((String)fields[i],JSON.valueToTree(fields[i+1]));
        return n;
    }
    static ObjectNode read(String raw) {
        try { return (ObjectNode)JSON.readTree(raw); } catch(Exception ex) {throw bad();}
    }
    static ResponseStatusException bad(){return new ResponseStatusException(HttpStatus.BAD_REQUEST,"Check the required fields and evidence.");}
    static void check(boolean ok){if(!ok) throw bad();}
    static void allow(boolean ok){if(!ok) throw new ResponseStatusException(HttpStatus.FORBIDDEN,"Not available for this account.");}
    static void current(boolean ok){if(!ok) throw new ResponseStatusException(HttpStatus.CONFLICT,"This changed. Reload and review before continuing.");}
    static String text(JsonNode n,String key,int max) {
        var v=n.path(key);
        check(v.isTextual()&&!v.asText().isBlank()&&v.asText().length()<=max&&!v.asText().contains("\0"));
        return v.asText().strip();
    }
    static String one(JsonNode n,String key,String... options){
        var v=text(n,key,90); check(List.of(options).contains(v));return v;
    }
    static UUID id(JsonNode n,String key) {
        try {return UUID.fromString(text(n,key,36));} catch(IllegalArgumentException e){throw bad();}
    }
    static int num(JsonNode n,String key,int min,int max){
        var v=n.path(key);check(v.isInt()&&v.intValue()>=min&&v.intValue()<=max); return v.intValue();
    }
    static List<String> strings(JsonNode n,String key,int count,int length){
        var a=n.path(key); check(a.isArray()&&a.size()<=count);
        var values=new ArrayList<String>();
        for(var v:a){check(v.isTextual()&&!v.asText().isBlank()&&v.asText().length()<=length&&!values.contains(v.asText()));values.add(v.asText());}
        return values;
    }
    static LocalDate day(JsonNode n,String key) {
        try{return LocalDate.parse(text(n,key,10));} catch(java.time.DateTimeException e){throw bad();}
    }
    static String hash(Object value) {
        try{return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(JSON.writeValueAsBytes(value)));}
        catch(Exception ex){throw new IllegalStateException(ex);}
    }
    static void exact(JsonNode n,String keys){
        check(n.isObject()&&n.size()==keys.split(" ").length);
        for(String k:keys.split(" "))check(n.has(k));
    }
    static long now(){return System.currentTimeMillis();}
}
