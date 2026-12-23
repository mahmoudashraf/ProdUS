package com.produs.share;

import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface ProductShareLinkRepository extends JpaRepository<ProductShareLink, UUID> {
    List<ProductShareLink> findByProductProfileIdAndOwnerIdOrderByCreatedAtDesc(UUID productProfileId, UUID ownerId);
    Optional<ProductShareLink> findByIdAndProductProfileIdAndOwnerId(UUID id, UUID productProfileId, UUID ownerId);
    // Serialize public view counts and revocation so a concurrent open cannot revive a link.
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    Optional<ProductShareLink> findForUpdateByIdAndProductProfileIdAndOwnerId(UUID id, UUID product, UUID owner);
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    Optional<ProductShareLink> findByShareToken(String shareToken);
    boolean existsByShareToken(String shareToken);
}
