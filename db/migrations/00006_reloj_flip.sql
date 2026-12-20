-- +goose Up
ALTER TABLE settings DROP CONSTRAINT settings_clock_style_check,
    ADD CONSTRAINT settings_clock_style_check
    CHECK (clock_style IN ('circular', 'digital', 'analog', 'flip'));

-- +goose Down
UPDATE settings SET clock_style = 'circular' WHERE clock_style = 'flip';
ALTER TABLE settings DROP CONSTRAINT settings_clock_style_check,
    ADD CONSTRAINT settings_clock_style_check
    CHECK (clock_style IN ('circular', 'digital', 'analog'));
