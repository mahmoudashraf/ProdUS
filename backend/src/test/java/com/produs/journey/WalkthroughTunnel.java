package com.produs.journey;

import java.io.IOException;
import java.net.URI;
import java.nio.file.*;
import java.nio.file.attribute.PosixFilePermissions;
import java.security.KeyStore;
import java.util.Collections;
import java.util.UUID;

import static com.produs.journey.JourneyData.*;
import static java.nio.file.LinkOption.NOFOLLOW_LINKS;

/** Test JVM only. A private trust store, never a trust-all client or a remote URL override. */
final class WalkthroughTunnel {
    static final String ORIGIN = "https://127.0.0.1:18684";

    static Path configure(JourneySettings settings) throws Exception {
        check("four-synthetic-tasks".equals(System.getProperty("journey.confirm")));
        check(System.getProperty("jdk.internal.httpclient.disableHostnameVerification")==null);
        check("PKCS12".equalsIgnoreCase(System.getProperty("javax.net.ssl.trustStoreType")));
        check(System.getProperty("jdk.httpclient.HttpClient.log")==null && System.getProperty("javax.net.debug")==null);
        check(System.getProperty("https.proxyHost")==null && System.getProperty("socksProxyHost")==null);
        var dir=Path.of(System.getProperty("journey.privateDir")).toRealPath();
        var trust=dir.resolve("trust.p12");
        check(trust.toString().equals(System.getProperty("javax.net.ssl.trustStore")));
        check(Files.isRegularFile(trust,NOFOLLOW_LINKS));
        var store=KeyStore.getInstance("PKCS12");
        try(var in=Files.newInputStream(trust,NOFOLLOW_LINKS)){store.load(in,"changeit".toCharArray());}
        check(store.size()>0);
        for(var alias: Collections.list(store.aliases()))check(store.isCertificateEntry(alias));

        var file=dir.resolve("settings.json");
        check(Files.isRegularFile(file,NOFOLLOW_LINKS) && Files.size(file)<=16384);
        var self=Files.getOwner(Path.of(System.getProperty("user.home")));
        check(Files.getOwner(file,NOFOLLOW_LINKS).equals(self) && Files.getOwner(dir).equals(self));
        check(Files.getPosixFilePermissions(file,NOFOLLOW_LINKS).equals(PosixFilePermissions.fromString("rw-------")));
        check(Collections.disjoint(Files.getPosixFilePermissions(dir),PosixFilePermissions.fromString("----w--w-")));
        var config=read(Files.readString(file));
        exact(config,"origin signingKey apiKey subject release issuer audience tenantId customerId deploymentId taskHash");
        check(ORIGIN.equals(text(config,"origin",100)));
        settings.setOrigin(URI.create(ORIGIN));
        settings.setSigningKey(text(config,"signingKey",4096));
        settings.setApiKey(text(config,"apiKey",4096));
        settings.setSubject(text(config,"subject",256));
        settings.setRelease(text(config,"release",160));
        settings.setIssuer(text(config,"issuer",256));
        settings.setAudience(text(config,"audience",256));
        settings.setTenantId(text(config,"tenantId",256));
        settings.setCustomerId(text(config,"customerId",256));
        settings.setDeploymentId(text(config,"deploymentId",256));
        settings.setTaskHash(text(config,"taskHash",256));
        settings.setRecommendations(true);
        return dir.resolve("owner-walkthrough.started");
    }

    static void reserve(Path marker) throws IOException {
        Files.createFile(marker,PosixFilePermissions.asFileAttribute(PosixFilePermissions.fromString("rw-------")));
    }

    static void receipt(Path marker,String code,UUID trigger,boolean completed) throws IOException {
        if(marker==null)return;
        String state=completed?"draft":"attempt";
        Files.writeString(marker,code+" "+trigger+" "+state+"\n",StandardOpenOption.APPEND,NOFOLLOW_LINKS);
    }
}
