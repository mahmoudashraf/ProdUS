package com.produs.review;

import java.nio.file.Path;

/** Offline preflight for the final repository worker image; needs no customer data or credentials. */
public final class RepositoryWorkerSmoke {
    public static void main(String[] args) {
        RepositoryIsolation.require(Path.of("/usr/local/bin/codex"), Path.of("/review/sessions"));
        System.out.println("PASS: native checkout readable; sibling access and changes denied");
    }
}
