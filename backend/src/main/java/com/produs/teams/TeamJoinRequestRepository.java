package com.produs.teams;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface TeamJoinRequestRepository extends JpaRepository<TeamJoinRequest, UUID> {
    @org.springframework.data.jpa.repository.Lock(jakarta.persistence.LockModeType.PESSIMISTIC_WRITE)
    @org.springframework.data.jpa.repository.Query("select r from TeamJoinRequest r where r.id = :id")
    Optional<TeamJoinRequest> findForReview(UUID id);

    List<TeamJoinRequest> findByTeamIdOrderByCreatedAtDesc(UUID teamId);
    List<TeamJoinRequest> findByRequesterIdOrderByCreatedAtDesc(UUID requesterId);
    Optional<TeamJoinRequest> findByTeamIdAndRequesterId(UUID teamId, UUID requesterId);
}
