package com.produs.teams;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface TeamInvitationRepository extends JpaRepository<TeamInvitation, UUID> {
    @org.springframework.data.jpa.repository.Lock(jakarta.persistence.LockModeType.PESSIMISTIC_WRITE)
    @org.springframework.data.jpa.repository.Query("select r from TeamInvitation r where r.id = :id")
    Optional<TeamInvitation> findForReview(UUID id);

    List<TeamInvitation> findByTeamIdOrderByCreatedAtDesc(UUID teamId);
    List<TeamInvitation> findByRecipientIdOrderByCreatedAtDesc(UUID recipientId);
    Optional<TeamInvitation> findByTeamIdAndEmail(UUID teamId, String email);
}
