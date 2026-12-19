-- name: CreateSession :one
INSERT INTO sessions (user_id, mode, started_at, ended_at, work_seconds, rest_seconds, cycles_completed)
VALUES ($1, $2, $3, $4, $5, $6, $7)
RETURNING *;

-- name: ListSessions :many
SELECT * FROM sessions
WHERE user_id = $1
ORDER BY started_at DESC, id DESC
LIMIT $2;

-- name: ListAllSessions :many
SELECT * FROM sessions
WHERE user_id = $1
ORDER BY started_at, id;

-- name: CountSessions :one
SELECT count(*) FROM sessions WHERE user_id = $1;

-- name: DeleteSessions :execrows
DELETE FROM sessions WHERE user_id = $1;

-- name: WeekWork :many
-- Segundos de trabajo por día de los últimos 7 días (hoy incluido) en la zona horaria dada.
WITH days AS (
    SELECT generate_series(
        (now() AT TIME ZONE sqlc.arg(tz)::text)::date - 6,
        (now() AT TIME ZONE sqlc.arg(tz)::text)::date,
        interval '1 day'
    )::date AS day
)
SELECT d.day::date AS day,
       coalesce(sum(s.work_seconds), 0)::bigint AS work_seconds
FROM days d
LEFT JOIN sessions s
       ON s.user_id = sqlc.arg(user_id)
      AND (s.started_at AT TIME ZONE sqlc.arg(tz)::text)::date = d.day
GROUP BY d.day
ORDER BY d.day;
