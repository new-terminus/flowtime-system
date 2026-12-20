-- name: CreateSettings :one
INSERT INTO settings (user_id, timezone, lang)
VALUES ($1, $2, $3)
RETURNING *;

-- name: GetSettings :one
SELECT * FROM settings WHERE user_id = $1;

-- name: GetSettingsForUpdate :one
-- Bloquea la fila hasta el final de la transacción: dos PATCH /settings seguidos no se pisan.
SELECT * FROM settings WHERE user_id = $1 FOR UPDATE;

-- name: UpdateSettings :one
UPDATE settings SET
    lang = $2,
    start_view = $3,
    week_start = $4,
    h12 = $5,
    show_seconds = $6,
    chain_phases = $7,
    timezone = $8,
    pomo_work_min = $9,
    pomo_rest_min = $10,
    pomo_cycles = $11,
    notify_system = $12,
    notify_sound = $13,
    sound_volume = $14,
    notify_pomo = $15,
    notify_flow = $16,
    break_reminder_min = $17,
    sound_tone = $18,
    sound_repeat = $19,
    clock_style = $20
WHERE user_id = $1
RETURNING *;
