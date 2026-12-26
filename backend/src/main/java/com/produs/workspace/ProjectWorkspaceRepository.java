package com.produs.workspace;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface ProjectWorkspaceRepository extends JpaRepository<ProjectWorkspace, UUID> {
    @org.springframework.data.jpa.repository.Lock(jakarta.persistence.LockModeType.PESSIMISTIC_WRITE)
    @org.springframework.data.jpa.repository.Query("select w from ProjectWorkspace w where w.id = :id")
    Optional<ProjectWorkspace> lockForAssignment(UUID id);

    @org.springframework.data.jpa.repository.Query("""
        select count(w)>0 from ProjectWorkspace w where w.id=:id and (w.owner.id=:actor or
          exists (select p.id from WorkspaceParticipant p where p.workspace=w and p.user.id=:actor and p.active=true))
        """)
    boolean canRead(UUID id, UUID actor);

    List<ProjectWorkspace> findByOwnerIdOrderByCreatedAtDesc(UUID ownerId);

    List<ProjectWorkspace> findByPackageInstanceProductProfileId(UUID productProfileId);

    Optional<ProjectWorkspace> findFirstByPackageInstanceIdOrderByCreatedAtDesc(UUID packageInstanceId);
}
