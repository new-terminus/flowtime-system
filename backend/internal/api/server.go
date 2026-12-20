// Package api expone la API JSON de Flowtime bajo /api.
package api

import (
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"mime"
	"net/http"
	"strconv"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"

	"flowtime/backend/internal/auth"
	"flowtime/backend/internal/store"
)

// CookieName es el nombre de la cookie httpOnly que lleva el token de sesión.
const CookieName = "flowtime_session"

// Config agrupa las opciones del servidor.
type Config struct {
	SessionTTL   time.Duration
	CookieSecure bool
}

// Server contiene las dependencias de los manejadores.
type Server struct {
	pool *pgxpool.Pool
	q    *store.Queries
	cfg  Config
}

// New crea el servidor de la API.
func New(pool *pgxpool.Pool, cfg Config) *Server {
	return &Server{pool: pool, q: store.New(pool), cfg: cfg}
}

type ctxKey int

const (
	tokenIDKey ctxKey = iota
)

// Handler devuelve el enrutador con todas las rutas.
func (s *Server) Handler() http.Handler {
	mux := http.NewServeMux()

	mux.HandleFunc("GET /api/health", s.health)
	mux.HandleFunc("POST /api/auth/signup", s.signup)
	mux.HandleFunc("POST /api/auth/login", s.login)
	mux.HandleFunc("POST /api/auth/logout", s.logout)

	mux.Handle("GET /api/me", s.authed(s.getMe))
	mux.Handle("PATCH /api/me", s.authed(s.patchMe))
	mux.Handle("POST /api/me/password", s.authed(s.changePassword))

	mux.Handle("GET /api/settings", s.authed(s.getSettings))
	mux.Handle("PATCH /api/settings", s.authed(s.patchSettings))

	mux.Handle("GET /api/pairs", s.authed(s.listPairs))
	mux.Handle("GET /api/pomo-presets", s.authed(s.listPresets))
	mux.Handle("POST /api/pomo-presets", s.authed(s.savePreset))
	mux.Handle("DELETE /api/pomo-presets/{id}", s.authed(s.deletePreset))
	mux.Handle("POST /api/pairs", s.authed(s.createPair))
	mux.Handle("PATCH /api/pairs/{id}", s.authed(s.patchPair))
	mux.Handle("DELETE /api/pairs/{id}", s.authed(s.deletePair))

	mux.Handle("GET /api/sessions", s.authed(s.listSessions))
	mux.Handle("GET /api/sessions/week", s.authed(s.weekSessions))
	mux.Handle("GET /api/sessions/export", s.authed(s.exportSessions))
	mux.Handle("POST /api/sessions", s.authed(s.createSession))
	mux.Handle("DELETE /api/sessions", s.authed(s.deleteSessions))

	mux.HandleFunc("/api/", func(w http.ResponseWriter, r *http.Request) {
		writeError(w, http.StatusNotFound, "not_found", "Ruta no encontrada")
	})

	return s.recoverer(s.requireJSON(mux))
}

func (s *Server) health(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), 2*time.Second)
	defer cancel()
	if err := s.pool.Ping(ctx); err != nil {
		writeError(w, http.StatusServiceUnavailable, "db_unavailable", "Base de datos no disponible")
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
}

// ---------- Middleware ----------

func (s *Server) recoverer(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		defer func() {
			if v := recover(); v != nil {
				slog.Error("panic", "err", v, "path", r.URL.Path)
				writeError(w, http.StatusInternalServerError, "internal", "Error interno")
			}
		}()
		next.ServeHTTP(w, r)
	})
}

// requireJSON exige Content-Type JSON en las peticiones con cuerpo. Junto con la cookie
// SameSite=Lax evita que otro sitio envíe formularios contra la API.
func (s *Server) requireJSON(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodPost || r.Method == http.MethodPatch || r.Method == http.MethodPut {
			if r.ContentLength != 0 {
				mt, _, _ := mime.ParseMediaType(r.Header.Get("Content-Type"))
				if mt != "application/json" {
					writeError(w, http.StatusUnsupportedMediaType, "json_required", "El cuerpo debe ser JSON")
					return
				}
			}
		}
		next.ServeHTTP(w, r)
	})
}

// authed exige una sesión válida y deja el usuario en el contexto.
func (s *Server) authed(fn func(http.ResponseWriter, *http.Request, store.User)) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		c, err := r.Cookie(CookieName)
		if err != nil || c.Value == "" {
			writeError(w, http.StatusUnauthorized, "unauthorized", "Inicia sesión para continuar")
			return
		}
		id := auth.TokenID(c.Value)
		u, err := s.q.GetSessionUser(r.Context(), id)
		if errors.Is(err, pgx.ErrNoRows) {
			s.clearCookie(w)
			writeError(w, http.StatusUnauthorized, "session_expired", "Tu sesión ha caducado")
			return
		}
		if err != nil {
			serverError(w, r, err)
			return
		}
		ctx := context.WithValue(r.Context(), tokenIDKey, id)
		fn(w, r.WithContext(ctx), u)
	})
}

// ---------- Cookies ----------

func (s *Server) setCookie(w http.ResponseWriter, token string, expires time.Time) {
	http.SetCookie(w, &http.Cookie{
		Name:     CookieName,
		Value:    token,
		Path:     "/",
		Expires:  expires,
		MaxAge:   int(time.Until(expires).Seconds()),
		HttpOnly: true,
		Secure:   s.cfg.CookieSecure,
		SameSite: http.SameSiteLaxMode,
	})
}

func (s *Server) clearCookie(w http.ResponseWriter) {
	http.SetCookie(w, &http.Cookie{
		Name:     CookieName,
		Value:    "",
		Path:     "/",
		MaxAge:   -1,
		HttpOnly: true,
		Secure:   s.cfg.CookieSecure,
		SameSite: http.SameSiteLaxMode,
	})
}

// startSession crea la fila en user_sessions y envía la cookie.
func (s *Server) startSession(ctx context.Context, w http.ResponseWriter, userID int64) error {
	token, err := auth.NewToken()
	if err != nil {
		return err
	}
	expires := time.Now().Add(s.cfg.SessionTTL)
	if err := s.q.CreateUserSession(ctx, store.CreateUserSessionParams{
		ID: auth.TokenID(token), UserID: userID, ExpiresAt: ts(expires),
	}); err != nil {
		return err
	}
	s.setCookie(w, token, expires)
	return nil
}

// ---------- Utilidades JSON ----------

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	if v != nil {
		_ = json.NewEncoder(w).Encode(v)
	}
}

// writeError responde {"error": mensaje, "code": código}. El código es estable (p. ej.
// email_taken) para que la interfaz muestre el texto en el idioma del usuario; el mensaje en
// español queda para quien use la API directamente.
func writeError(w http.ResponseWriter, status int, code, msg string) {
	writeJSON(w, status, map[string]string{"error": msg, "code": code})
}

// fieldErr es un error de validación con su código y su mensaje.
type fieldErr struct{ code, msg string }

func badRequest(w http.ResponseWriter, e *fieldErr) {
	writeError(w, http.StatusBadRequest, e.code, e.msg)
}

func serverError(w http.ResponseWriter, r *http.Request, err error) {
	slog.Error("error interno", "err", err, "method", r.Method, "path", r.URL.Path)
	writeError(w, http.StatusInternalServerError, "internal", "Error interno")
}

// readJSON decodifica el cuerpo (máx. 64 KiB) rechazando campos desconocidos.
func readJSON(w http.ResponseWriter, r *http.Request, dst any) bool {
	dec := json.NewDecoder(http.MaxBytesReader(w, r.Body, 64<<10))
	dec.DisallowUnknownFields()
	if err := dec.Decode(dst); err != nil {
		writeError(w, http.StatusBadRequest, "invalid_json", "JSON no válido: "+err.Error())
		return false
	}
	return true
}

func pathID(w http.ResponseWriter, r *http.Request) (int64, bool) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil || id <= 0 {
		writeError(w, http.StatusBadRequest, "invalid_id", "Identificador no válido")
		return 0, false
	}
	return id, true
}

func isUniqueViolation(err error) bool {
	var pgErr *pgconn.PgError
	return errors.As(err, &pgErr) && pgErr.Code == "23505"
}
