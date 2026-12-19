package api

import (
	"context"
	"errors"
	"net/http"
	"regexp"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"flowtime/backend/internal/auth"
	"flowtime/backend/internal/store"
)

// Mismo criterio que la interfaz.
var emailRe = regexp.MustCompile(`^[^\s@]+@[^\s@]+\.[^\s@]{2,}$`)

const minPassword = 6

type userJSON struct {
	ID        int64     `json:"id"`
	Name      string    `json:"name"`
	Email     string    `json:"email"`
	CreatedAt time.Time `json:"created_at"`
}

func toUser(u store.User) userJSON {
	return userJSON{ID: u.ID, Name: u.Name, Email: u.Email, CreatedAt: u.CreatedAt.Time}
}

func ts(t time.Time) pgtype.Timestamptz { return pgtype.Timestamptz{Time: t, Valid: true} }

func validName(n string) (string, string) {
	n = strings.TrimSpace(n)
	if n == "" {
		return "", "Escribe tu nombre"
	}
	if len([]rune(n)) > 100 {
		return "", "El nombre es demasiado largo"
	}
	return n, ""
}

func validEmail(e string) (string, string) {
	e = strings.TrimSpace(e)
	if len(e) > 254 || !emailRe.MatchString(e) {
		return "", "Correo no válido"
	}
	return e, ""
}

// CreateDefaultPairs crea los tres pares de la maqueta (90/30 seleccionado, 50/10, 25/5).
func CreateDefaultPairs(ctx context.Context, q *store.Queries, userID int64) error {
	for i, p := range [][2]int32{{90, 30}, {50, 10}, {25, 5}} {
		if _, err := q.CreatePair(ctx, store.CreatePairParams{
			UserID: userID, WorkMin: p[0], RestMin: p[1], Position: int32(i), IsSelected: i == 0,
		}); err != nil {
			return err
		}
	}
	return nil
}

// ---------- Registro, acceso y salida ----------

func (s *Server) signup(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Name     string `json:"name"`
		Email    string `json:"email"`
		Password string `json:"password"`
		Timezone string `json:"timezone"`
	}
	if !readJSON(w, r, &in) {
		return
	}
	name, msg := validName(in.Name)
	if msg == "" {
		in.Email, msg = validEmail(in.Email)
	}
	if msg == "" && len(in.Password) < minPassword {
		msg = "La contraseña necesita al menos 6 caracteres"
	}
	if msg != "" {
		writeError(w, http.StatusBadRequest, msg)
		return
	}
	tz := "UTC"
	if in.Timezone != "" && validTimezone(in.Timezone) {
		tz = in.Timezone
	}
	hash, err := auth.HashPassword(in.Password)
	if err != nil {
		serverError(w, r, err)
		return
	}
	var user store.User
	err = pgx.BeginFunc(r.Context(), s.pool, func(tx pgx.Tx) error {
		q := store.New(tx)
		var err error
		user, err = q.CreateUser(r.Context(), store.CreateUserParams{Name: name, Email: in.Email, PasswordHash: hash})
		if err != nil {
			return err
		}
		if _, err := q.CreateSettings(r.Context(), store.CreateSettingsParams{UserID: user.ID, Timezone: tz}); err != nil {
			return err
		}
		return CreateDefaultPairs(r.Context(), q, user.ID)
	})
	if isUniqueViolation(err) {
		writeError(w, http.StatusConflict, "Ya hay una cuenta con ese correo")
		return
	}
	if err != nil {
		serverError(w, r, err)
		return
	}
	if err := s.startSession(r.Context(), w, user.ID); err != nil {
		serverError(w, r, err)
		return
	}
	writeJSON(w, http.StatusCreated, toUser(user))
}

func (s *Server) login(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Email    string `json:"email"`
		Password string `json:"password"`
	}
	if !readJSON(w, r, &in) {
		return
	}
	email, msg := validEmail(in.Email)
	if msg != "" {
		writeError(w, http.StatusBadRequest, msg)
		return
	}
	u, err := s.q.GetUserByEmail(r.Context(), email)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		serverError(w, r, err)
		return
	}
	ok := false
	if err == nil {
		ok, err = auth.VerifyPassword(in.Password, u.PasswordHash)
		if err != nil {
			serverError(w, r, err)
			return
		}
	} else {
		// Calcula un hash igualmente para no delatar por tiempo si el correo existe.
		_, _ = auth.HashPassword(in.Password)
	}
	if !ok {
		writeError(w, http.StatusUnauthorized, "Correo o contraseña incorrectos")
		return
	}
	if err := s.startSession(r.Context(), w, u.ID); err != nil {
		serverError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, toUser(u))
}

func (s *Server) logout(w http.ResponseWriter, r *http.Request) {
	if c, err := r.Cookie(CookieName); err == nil && c.Value != "" {
		if err := s.q.DeleteUserSession(r.Context(), auth.TokenID(c.Value)); err != nil {
			serverError(w, r, err)
			return
		}
	}
	s.clearCookie(w)
	w.WriteHeader(http.StatusNoContent)
}

// ---------- Mi cuenta ----------

func (s *Server) getMe(w http.ResponseWriter, r *http.Request, u store.User) {
	writeJSON(w, http.StatusOK, toUser(u))
}

func (s *Server) patchMe(w http.ResponseWriter, r *http.Request, u store.User) {
	var in struct {
		Name  *string `json:"name"`
		Email *string `json:"email"`
	}
	if !readJSON(w, r, &in) {
		return
	}
	name, email := u.Name, u.Email
	var msg string
	if in.Name != nil {
		name, msg = validName(*in.Name)
	}
	if msg == "" && in.Email != nil {
		email, msg = validEmail(*in.Email)
	}
	if msg != "" {
		writeError(w, http.StatusBadRequest, msg)
		return
	}
	updated, err := s.q.UpdateUserProfile(r.Context(), store.UpdateUserProfileParams{ID: u.ID, Name: name, Email: email})
	if isUniqueViolation(err) {
		writeError(w, http.StatusConflict, "Ya hay una cuenta con ese correo")
		return
	}
	if err != nil {
		serverError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, toUser(updated))
}

func (s *Server) changePassword(w http.ResponseWriter, r *http.Request, u store.User) {
	var in struct {
		Current string `json:"current"`
		New     string `json:"new"`
	}
	if !readJSON(w, r, &in) {
		return
	}
	if in.Current == "" {
		writeError(w, http.StatusBadRequest, "Escribe tu contraseña actual")
		return
	}
	if len(in.New) < minPassword {
		writeError(w, http.StatusBadRequest, "La nueva contraseña necesita al menos 6 caracteres")
		return
	}
	ok, err := auth.VerifyPassword(in.Current, u.PasswordHash)
	if err != nil {
		serverError(w, r, err)
		return
	}
	if !ok {
		writeError(w, http.StatusForbidden, "La contraseña actual no es correcta")
		return
	}
	hash, err := auth.HashPassword(in.New)
	if err != nil {
		serverError(w, r, err)
		return
	}
	if err := s.q.UpdateUserPassword(r.Context(), store.UpdateUserPasswordParams{ID: u.ID, PasswordHash: hash}); err != nil {
		serverError(w, r, err)
		return
	}
	// Cierra las demás sesiones del usuario; la actual sigue abierta.
	tokenID, _ := r.Context().Value(tokenIDKey).(string)
	if err := s.q.DeleteOtherUserSessions(r.Context(), store.DeleteOtherUserSessionsParams{UserID: u.ID, ID: tokenID}); err != nil {
		serverError(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
