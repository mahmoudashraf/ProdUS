package com.produs.workspace;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface WorkspaceParticipantRepository extends JpaRepository<WorkspaceParticipant, UUID> {
    List<WorkspaceParticipant> findByWorkspaceIdOrderByCreatedAtAsc(UUID workspaceId);
    List<WorkspaceParticipant> findByUserIdAndActiveTrueOrderByCreatedAtDesc(UUID userId);
    Optional<WorkspaceParticipant> findByWorkspaceIdAndUserId(UUID workspaceId, UUID userId);
    Optional<WorkspaceParticipant> findByWorkspaceIdAndUserIdAndActiveTrue(UUID workspaceId, UUID userId);
    @org.springframework.data.jpa.repository.Query("select count(distinct p.user.id) from WorkspaceParticipant p " +
            "where p.workspace.packageInstance.productProfile.id = :productId and p.active = true")
    long countProductParticipants(UUID productId);
    long countByWorkspaceIdAndActiveTrue(UUID workspaceId);
    boolean existsByWorkspaceIdAndUserIdAndActiveTrue(UUID workspaceId, UUID userId);
}
