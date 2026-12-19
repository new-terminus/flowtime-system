-- name: ListPairs :many
SELECT * FROM flow_pairs WHERE user_id = $1 ORDER BY position, id;

-- name: GetPair :one
SELECT * FROM flow_pairs WHERE id = $1 AND user_id = $2;

-- name: CountPairs :one
SELECT count(*) FROM flow_pairs WHERE user_id = $1;

-- name: NextPairPosition :one
SELECT (coalesce(max(position), -1) + 1)::integer FROM flow_pairs WHERE user_id = $1;

-- name: CreatePair :one
INSERT INTO flow_pairs (user_id, work_min, rest_min, position, is_selected)
VALUES ($1, $2, $3, $4, $5)
RETURNING *;

-- name: UpdatePair :one
UPDATE flow_pairs SET work_min = $3, rest_min = $4, position = $5, is_selected = $6
WHERE id = $1 AND user_id = $2
RETURNING *;

-- name: ClearSelectedPair :exec
UPDATE flow_pairs SET is_selected = false WHERE user_id = $1 AND is_selected;

-- name: SelectPair :exec
UPDATE flow_pairs SET is_selected = true WHERE id = $1 AND user_id = $2;

-- name: DeletePair :exec
DELETE FROM flow_pairs WHERE id = $1 AND user_id = $2;
