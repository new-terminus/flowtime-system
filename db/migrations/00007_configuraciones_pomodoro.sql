-- +goose Up
CREATE TABLE pomo_presets (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id bigint NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    work_min integer NOT NULL CHECK (work_min BETWEEN 5 AND 120),
    rest_min integer NOT NULL CHECK (rest_min BETWEEN 1 AND 30),
    cycles integer NOT NULL CHECK (cycles BETWEEN 1 AND 8),
    UNIQUE (user_id, work_min, rest_min, cycles)
);

-- +goose Down
DROP TABLE pomo_presets;
