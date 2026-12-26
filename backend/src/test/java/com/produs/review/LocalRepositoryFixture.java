package com.produs.review;

import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.beans.factory.annotation.Autowired;
import static org.mockito.Mockito.*;

/** Only GitHub's network response is simulated. Setup and one-use verification still go through ProdUS. */
public abstract class LocalRepositoryFixture {
    @MockBean ConnectedGitHub github;
    @Autowired ReviewProperties reviews;

    protected void localRepository() {
        reviews.setEnabled(true);
        reviews.setOwnerEnabled(true);
        reviews.setConnectedRepositories(true);
        when(github.details(any(),isNull())).thenReturn(new ConnectedGitHub.Details(
            new ConnectedGitHub.Head("team/studio","main","a".repeat(40)),"Bookings","Java",""));
    }
}
