package com.produs.journey;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import java.nio.file.*;
import java.util.List;
import java.util.UUID;
import static org.junit.jupiter.api.Assertions.*;

class WalkthroughTunnelTest {
    @Test void anInterruptedRequestCannotBeSubmittedAgain(@TempDir Path dir) throws Exception {
        var marker=dir.resolve("owner-walkthrough.started");
        var id=UUID.randomUUID();
        WalkthroughTunnel.reserve(marker);
        WalkthroughTunnel.receipt(marker,"journey-next",id,false);
        assertThrows(FileAlreadyExistsException.class,()->WalkthroughTunnel.reserve(marker));
        assertEquals(List.of("journey-next "+id+" attempt"),Files.readAllLines(marker));
        WalkthroughTunnel.receipt(marker,"journey-next",id,true);
        assertEquals(List.of("journey-next "+id+" attempt","journey-next "+id+" draft"),Files.readAllLines(marker));
    }
}
