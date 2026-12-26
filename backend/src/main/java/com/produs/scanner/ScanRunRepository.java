package com.produs.scanner;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Collection;
import java.util.List;
import java.util.UUID;

public interface ScanRunRepository extends JpaRepository<ScanRun, UUID> {
    List<ScanRun> findTop8ByProductProfileIdOrderByCreatedAtDesc(UUID productProfileId);
    List<ScanRun> findByProductProfileIdOrderByCreatedAtDesc(UUID productProfileId);
    List<ScanRun> findByWorkspaceIdOrderByCreatedAtDesc(UUID workspaceId);
    List<ScanRun> findByScanSourceIdOrderByCreatedAtDesc(UUID scanSourceId);
    boolean existsByProductProfileIdAndDepthAndStatusIn(UUID productProfileId, ScanRun.ScanDepth depth, Collection<ScanRun.RunStatus> statuses);
}
