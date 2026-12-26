package com.produs.product;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface ProductProfileRepository extends JpaRepository<ProductProfile, UUID> {
    @org.springframework.data.jpa.repository.Lock(jakarta.persistence.LockModeType.PESSIMISTIC_WRITE)
    @org.springframework.data.jpa.repository.Query("select p from ProductProfile p where p.id=:id")
    java.util.Optional<ProductProfile> lockForUpdate(UUID id);

    List<ProductProfile> findByOwnerIdOrderByCreatedAtDesc(UUID ownerId);
}
