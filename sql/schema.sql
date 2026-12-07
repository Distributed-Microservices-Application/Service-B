-- The service keeps exactly one row (id = 1) holding the running total.
CREATE TABLE IF NOT EXISTS running_total (
    id         SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
    total      BIGINT NOT NULL DEFAULT 0,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Seed the row once; repeated runs are a no-op.
INSERT INTO running_total (id, total)
VALUES (1, 0)
ON CONFLICT (id) DO NOTHING;
