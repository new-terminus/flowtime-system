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

-- name: WorkByDay :many
-- Segundos de trabajo por día (en la zona horaria dada) entre dos fechas locales, ambas
-- incluidas. Los días sin sesiones no aparecen; el manejador completa la semana.
SELECT (s.started_at AT TIME ZONE sqlc.arg(tz)::text)::date AS day,
       sum(s.work_seconds)::bigint AS work_seconds
FROM sessions s
WHERE s.user_id = sqlc.arg(user_id)
  AND s.started_at >= (sqlc.arg(from_day)::date - 1)::timestamp AT TIME ZONE 'UTC'
  AND s.started_at <  (sqlc.arg(to_day)::date + 2)::timestamp AT TIME ZONE 'UTC'
  AND (s.started_at AT TIME ZONE sqlc.arg(tz)::text)::date BETWEEN sqlc.arg(from_day)::date AND sqlc.arg(to_day)::date
GROUP BY 1
ORDER BY 1;
