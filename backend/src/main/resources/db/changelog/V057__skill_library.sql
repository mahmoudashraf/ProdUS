--liquibase formatted sql
--changeset produs:5700
CREATE TABLE review_skill_studio (
    area VARCHAR(31) PRIMARY KEY,
    draft TEXT NOT NULL,
    published TEXT,
    edit_token UUID NOT NULL,
    edited_by UUID NOT NULL,
    edited_at TIMESTAMP WITH TIME ZONE NOT NULL,
    CHECK (area ~ '^SK_[A-Z]+(_[A-Z]+)*$')
);
