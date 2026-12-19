-- +goose Up
-- Esquema inicial de Flowtime: usuarios, sesiones de acceso, ajustes, pares y sesiones de trabajo.

CREATE TABLE users (
    id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name          text        NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 100),
    email         text        NOT NULL CHECK (length(email) BETWEEN 3 AND 254),
    password_hash text        NOT NULL,
    created_at    timestamptz NOT NULL DEFAULT now()
);

-- Correo único sin distinguir mayúsculas.
CREATE UNIQUE INDEX users_email_lower_key ON users (lower(email));

-- Sesiones de acceso: el id es el SHA-256 (hex) del token que viaja en la cookie.
CREATE TABLE user_sessions (
    id         text        PRIMARY KEY,
    user_id    bigint      NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL DEFAULT now(),
    expires_at timestamptz NOT NULL
);

CREATE INDEX user_sessions_user_id_idx ON user_sessions (user_id);
CREATE INDEX user_sessions_expires_at_idx ON user_sessions (expires_at);

-- Una fila de ajustes por usuario.
CREATE TABLE settings (
    user_id       bigint  PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
    lang          text    NOT NULL DEFAULT 'es'   CHECK (lang IN ('es', 'en', 'pt', 'ca')),
    start_view    text    NOT NULL DEFAULT 'home' CHECK (start_view IN ('home', 'flow', 'pomo')),
    week_start    text    NOT NULL DEFAULT 'mon'  CHECK (week_start IN ('mon', 'sun')),
    h12           boolean NOT NULL DEFAULT false,
    show_seconds  boolean NOT NULL DEFAULT true,
    chain_phases  boolean NOT NULL DEFAULT true,
    timezone      text    NOT NULL DEFAULT 'UTC',
    pomo_work_min integer NOT NULL DEFAULT 25 CHECK (pomo_work_min BETWEEN 5 AND 120),
    pomo_rest_min integer NOT NULL DEFAULT 5  CHECK (pomo_rest_min BETWEEN 1 AND 30),
    pomo_cycles   integer NOT NULL DEFAULT 4  CHECK (pomo_cycles BETWEEN 1 AND 8)
);

-- Pares de trabajo y descanso de Flowtime (minutos guía).
CREATE TABLE flow_pairs (
    id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id     bigint  NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    work_min    integer NOT NULL CHECK (work_min BETWEEN 1 AND 600),
    rest_min    integer NOT NULL CHECK (rest_min BETWEEN 1 AND 600),
    position    integer NOT NULL DEFAULT 0,
    is_selected boolean NOT NULL DEFAULT false
);

CREATE INDEX flow_pairs_user_id_idx ON flow_pairs (user_id, position);
-- Como mucho un par seleccionado por usuario.
CREATE UNIQUE INDEX flow_pairs_one_selected_idx ON flow_pairs (user_id) WHERE is_selected;

-- Sesiones de trabajo terminadas (historial).
CREATE TABLE sessions (
    id               bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id          bigint      NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    mode             text        NOT NULL CHECK (mode IN ('flowtime', 'pomodoro')),
    started_at       timestamptz NOT NULL,
    ended_at         timestamptz NOT NULL,
    work_seconds     integer     NOT NULL DEFAULT 0 CHECK (work_seconds >= 0),
    rest_seconds     integer     NOT NULL DEFAULT 0 CHECK (rest_seconds >= 0),
    cycles_completed integer     NOT NULL DEFAULT 0 CHECK (cycles_completed >= 0),
    CHECK (ended_at >= started_at)
);

CREATE INDEX sessions_user_started_idx ON sessions (user_id, started_at DESC);

-- +goose Down
DROP TABLE sessions;
DROP TABLE flow_pairs;
DROP TABLE settings;
DROP TABLE user_sessions;
DROP TABLE users;
