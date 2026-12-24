package com.produs.scanner;

import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface ScannerRiskThreadRepository extends JpaRepository<ScannerRiskThread, UUID> {
    @org.springframework.data.jpa.repository.Lock(jakarta.persistence.LockModeType.PESSIMISTIC_WRITE)
    @org.springframework.data.jpa.repository.Query("select r from ScannerRiskThread r where r.id = :id")
    Optional<ScannerRiskThread> lockForAssignment(UUID id);

    Optional<ScannerRiskThread> findByProductProfileIdAndFingerprint(UUID productProfileId, String fingerprint);
    @EntityGraph(attributePaths = "currentFinding")
    List<ScannerRiskThread> findByProductProfileIdOrderBySeverityDescUpdatedAtDesc(UUID productProfileId);
    @EntityGraph(attributePaths = "currentFinding")
    List<ScannerRiskThread> findByWorkspaceIdOrderBySeverityDescUpdatedAtDesc(UUID workspaceId);
    List<ScannerRiskThread> findByIdIn(Collection<UUID> ids);
}
