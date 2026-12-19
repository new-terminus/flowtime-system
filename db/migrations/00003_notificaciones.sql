-- +goose Up
-- Preferencias de notificaciones. Las del sistema empiezan desactivadas porque necesitan el
-- permiso del navegador; el sonido y los avisos de Pomodoro y Flowtime, activados; el
-- recordatorio de pausa, desactivado (0).
ALTER TABLE settings
    ADD COLUMN notify_system      boolean NOT NULL DEFAULT false,
    ADD COLUMN notify_sound       boolean NOT NULL DEFAULT true,
    ADD COLUMN sound_volume       integer NOT NULL DEFAULT 60
        CONSTRAINT settings_sound_volume_check CHECK (sound_volume BETWEEN 0 AND 100),
    ADD COLUMN notify_pomo        boolean NOT NULL DEFAULT true,
    ADD COLUMN notify_flow        boolean NOT NULL DEFAULT true,
    ADD COLUMN break_reminder_min integer NOT NULL DEFAULT 0
        CONSTRAINT settings_break_reminder_check CHECK (break_reminder_min IN (0, 25, 50, 90));

-- +goose Down
ALTER TABLE settings
    DROP COLUMN notify_system,
    DROP COLUMN notify_sound,
    DROP COLUMN sound_volume,
    DROP COLUMN notify_pomo,
    DROP COLUMN notify_flow,
    DROP COLUMN break_reminder_min;
