-- +goose Up
ALTER TABLE settings ADD COLUMN clock_style text NOT NULL DEFAULT 'circular'
    CHECK (clock_style IN ('circular', 'digital', 'analog'));

-- +goose Down
ALTER TABLE settings DROP COLUMN clock_style;
