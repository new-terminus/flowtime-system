// Comando flowtime: servidor HTTP de la API y tareas de base de datos.
//
//	flowtime serve    aplica migraciones pendientes y sirve la API (por defecto)
//	flowtime migrate  aplica migraciones pendientes y termina
//	flowtime seed     crea el usuario de ejemplo con el historial de la maqueta
package main

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"strconv"
	"syscall"
	"time"
	_ "time/tzdata"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/jackc/pgx/v5/stdlib"
	"github.com/pressly/goose/v3"

	"flowtime/backend/internal/api"
	"flowtime/backend/internal/auth"
	"flowtime/backend/internal/store"
)

func main() {
	slog.SetDefault(slog.New(slog.NewTextHandler(os.Stdout, nil)))
	cmd := "serve"
	if len(os.Args) > 1 {
		cmd = os.Args[1]
	}
	var err error
	switch cmd {
	case "serve":
		err = serve()
	case "migrate":
		err = withPool(func(ctx context.Context, pool *pgxpool.Pool) error { return migrate(pool) })
	case "seed":
		err = withPool(func(ctx context.Context, pool *pgxpool.Pool) error {
			if err := migrate(pool); err != nil {
				return err
			}
			return seed(ctx, pool)
		})
	default:
		err = fmt.Errorf("comando desconocido %q (usa serve, migrate o seed)", cmd)
	}
	if err != nil {
		slog.Error("error", "err", err)
		os.Exit(1)
	}
}

func env(key, def string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return def
}

func openPool(ctx context.Context) (*pgxpool.Pool, error) {
	url := os.Getenv("DATABASE_URL")
	if url == "" {
		return nil, errors.New("falta DATABASE_URL")
	}
	pool, err := pgxpool.New(ctx, url)
	if err != nil {
		return nil, err
	}
	// Espera a que la base acepte conexiones (útil al arrancar con Compose).
	for i := 0; ; i++ {
		if err = pool.Ping(ctx); err == nil {
			return pool, nil
		}
		if i == 30 {
			pool.Close()
			return nil, fmt.Errorf("no se pudo conectar a la base: %w", err)
		}
		time.Sleep(time.Second)
	}
}

func withPool(fn func(context.Context, *pgxpool.Pool) error) error {
	ctx := context.Background()
	pool, err := openPool(ctx)
	if err != nil {
		return err
	}
	defer pool.Close()
	return fn(ctx, pool)
}

// migrate aplica con goose las migraciones SQL de MIGRATIONS_DIR (db/migrations en la imagen).
func migrate(pool *pgxpool.Pool) error {
	db := stdlib.OpenDBFromPool(pool)
	defer db.Close()
	if err := goose.SetDialect("postgres"); err != nil {
		return err
	}
	goose.SetBaseFS(os.DirFS(env("MIGRATIONS_DIR", "/app/db/migrations")))
	return goose.Up(db, ".")
}

const (
	demoEmail    = "nora@ejemplo.com"
	demoPassword = "flowtime"
)

// seed crea el usuario de ejemplo y carga db/seed/demo.sql. Si ya existe, no hace nada.
func seed(ctx context.Context, pool *pgxpool.Pool) error {
	q := store.New(pool)
	if _, err := q.GetUserByEmail(ctx, demoEmail); err == nil {
		slog.Info("datos de ejemplo ya cargados", "email", demoEmail)
		return nil
	} else if !errors.Is(err, pgx.ErrNoRows) {
		return err
	}
	sqlBytes, err := os.ReadFile(env("SEED_FILE", "/app/db/seed/demo.sql"))
	if err != nil {
		return err
	}
	hash, err := auth.HashPassword(demoPassword)
	if err != nil {
		return err
	}
	tz := env("SEED_TIMEZONE", "UTC")
	return pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		q := store.New(tx)
		u, err := q.CreateUser(ctx, store.CreateUserParams{Name: "Nora Vega", Email: demoEmail, PasswordHash: hash})
		if err != nil {
			return err
		}
		if _, err := q.CreateSettings(ctx, store.CreateSettingsParams{UserID: u.ID, Timezone: tz, Lang: "es"}); err != nil {
			return err
		}
		if err := api.CreateDefaultPairs(ctx, q, u.ID); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, "SELECT set_config('flowtime.seed_user', $1, true)", strconv.FormatInt(u.ID, 10)); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, string(sqlBytes)); err != nil {
			return err
		}
		slog.Info("datos de ejemplo cargados", "email", demoEmail, "password", demoPassword)
		return nil
	})
}

func serve() error {
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	pool, err := openPool(ctx)
	if err != nil {
		return err
	}
	defer pool.Close()

	if env("MIGRATE_ON_START", "true") == "true" {
		if err := migrate(pool); err != nil {
			return fmt.Errorf("migraciones: %w", err)
		}
	}
	if env("SEED_DEMO", "false") == "true" {
		if err := seed(ctx, pool); err != nil {
			return fmt.Errorf("datos de ejemplo: %w", err)
		}
	}

	days, err := strconv.Atoi(env("SESSION_DAYS", "30"))
	if err != nil || days < 1 {
		days = 30
	}
	srv := api.New(pool, api.Config{
		SessionTTL:   time.Duration(days) * 24 * time.Hour,
		CookieSecure: env("COOKIE_SECURE", "false") == "true",
	})

	// Limpieza periódica de sesiones caducadas.
	go func() {
		t := time.NewTicker(time.Hour)
		defer t.Stop()
		for {
			if n, err := store.New(pool).DeleteExpiredSessions(ctx); err == nil && n > 0 {
				slog.Info("sesiones caducadas borradas", "n", n)
			}
			select {
			case <-ctx.Done():
				return
			case <-t.C:
			}
		}
	}()

	httpSrv := &http.Server{
		Addr:              ":" + env("PORT", "8080"),
		Handler:           srv.Handler(),
		ReadHeaderTimeout: 10 * time.Second,
	}
	go func() {
		<-ctx.Done()
		shutdown, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		_ = httpSrv.Shutdown(shutdown)
	}()
	slog.Info("API escuchando", "addr", httpSrv.Addr)
	if err := httpSrv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
		return err
	}
	return nil
}
