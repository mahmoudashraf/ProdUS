package com.produs.network;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface TrialCollaborationRepository extends JpaRepository<TrialCollaboration, UUID> {
    @org.springframework.data.jpa.repository.Query("""
        select t from TrialCollaboration t left join t.team team
        where :admin = true or t.initiatedBy.id = :actor or team.manager.id = :actor
        order by t.createdAt desc, t.id desc
        """)
    List<TrialCollaboration> visibleTo(UUID actor, boolean admin, org.springframework.data.domain.Pageable limit);
    Optional<TrialCollaboration> findByTitleAndInitiatedById(String title, UUID initiatedById);
}
