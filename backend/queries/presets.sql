-- name: ListPresets :many
SELECT * FROM pomo_presets WHERE user_id = $1 ORDER BY id DESC;

-- name: SavePreset :exec
INSERT INTO pomo_presets (user_id, work_min, rest_min, cycles)
VALUES ($1, $2, $3, $4)
ON CONFLICT (user_id, work_min, rest_min, cycles) DO NOTHING;

-- name: DeletePreset :exec
DELETE FROM pomo_presets WHERE user_id = $1 AND id = $2;
