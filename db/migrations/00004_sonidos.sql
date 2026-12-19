-- +goose Up
-- Sonido de los avisos: un solo tono para todos los eventos (fin del foco, fin del descanso,
-- ciclo completo, aviso de descanso de Flowtime y recordatorio de pausa), repetido 1, 2 o 3
-- veces. Los tonos se sintetizan en el navegador; aquí solo se guarda su nombre.
ALTER TABLE settings
    ADD COLUMN sound_tone   text    NOT NULL DEFAULT 'bell'
        CONSTRAINT settings_sound_tone_check CHECK (sound_tone IN (
            'bell', 'soft', 'digital', 'wood', 'glass', 'gong',
            'bubble', 'harp', 'marimba', 'pulse', 'breeze', 'zen')),
    ADD COLUMN sound_repeat integer NOT NULL DEFAULT 1
        CONSTRAINT settings_sound_repeat_check CHECK (sound_repeat BETWEEN 1 AND 3);

-- +goose Down
ALTER TABLE settings
    DROP COLUMN sound_tone,
    DROP COLUMN sound_repeat;
