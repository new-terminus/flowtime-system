-- name: CreateSettings :one
INSERT INTO settings (user_id, timezone)
VALUES ($1, $2)
RETURNING *;

-- name: GetSettings :one
SELECT * FROM settings WHERE user_id = $1;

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
    pomo_cycles = $11
WHERE user_id = $1
RETURNING *;
