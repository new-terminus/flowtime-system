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

func validName(n string) (string, *fieldErr) {
	n = strings.TrimSpace(n)
	if n == "" {
		return "", &fieldErr{"name_required", "Escribe tu nombre"}
	}
	if len([]rune(n)) > 100 {
		return "", &fieldErr{"name_too_long", "El nombre es demasiado largo"}
	}
	return n, nil
}

func validEmail(e string) (string, *fieldErr) {
	e = strings.TrimSpace(e)
	if len(e) > 254 || !emailRe.MatchString(e) {
		return "", &fieldErr{"invalid_email", "Correo no válido"}
	}
	return e, nil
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

// signupLang valida el idioma opcional del registro: vacío equivale a español (el DEFAULT de
// la base); fuera de es y en es un error.
func signupLang(v string) (string, *fieldErr) {
	switch v {
	case "":
		return "es", nil
	case "es", "en":
		return v, nil
	}
	return "", &fieldErr{"invalid_lang", "Idioma no válido"}
}

func (s *Server) signup(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Name     string `json:"name"`
		Email    string `json:"email"`
		Password string `json:"password"`
		Timezone string `json:"timezone"`
		// Idioma elegido en la presentación antes de crear la cuenta (opcional).
		Lang string `json:"lang"`
	}
	if !readJSON(w, r, &in) {
		return
	}
	lang, ferr := signupLang(in.Lang)
	var name string
	if ferr == nil {
		name, ferr = validName(in.Name)
	}
	if ferr == nil {
		in.Email, ferr = validEmail(in.Email)
	}
	if ferr == nil && len(in.Password) < minPassword {
		ferr = &fieldErr{"password_too_short", "La contraseña necesita al menos 6 caracteres"}
	}
	if ferr != nil {
		badRequest(w, ferr)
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
		if _, err := q.CreateSettings(r.Context(), store.CreateSettingsParams{UserID: user.ID, Timezone: tz, Lang: lang}); err != nil {
			return err
		}
		return CreateDefaultPairs(r.Context(), q, user.ID)
	})
	if isUniqueViolation(err) {
		writeError(w, http.StatusConflict, "email_taken", "Ya hay una cuenta con ese correo")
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
	email, ferr := validEmail(in.Email)
	if ferr != nil {
		badRequest(w, ferr)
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
		writeError(w, http.StatusUnauthorized, "invalid_credentials", "Correo o contraseña incorrectos")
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
	var ferr *fieldErr
	if in.Name != nil {
		name, ferr = validName(*in.Name)
	}
	if ferr == nil && in.Email != nil {
		email, ferr = validEmail(*in.Email)
	}
	if ferr != nil {
		badRequest(w, ferr)
		return
	}
	updated, err := s.q.UpdateUserProfile(r.Context(), store.UpdateUserProfileParams{ID: u.ID, Name: name, Email: email})
	if isUniqueViolation(err) {
		writeError(w, http.StatusConflict, "email_taken", "Ya hay una cuenta con ese correo")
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
		writeError(w, http.StatusBadRequest, "current_password_required", "Escribe tu contraseña actual")
		return
	}
	if len(in.New) < minPassword {
		writeError(w, http.StatusBadRequest, "new_password_too_short", "La nueva contraseña necesita al menos 6 caracteres")
		return
	}
	ok, err := auth.VerifyPassword(in.Current, u.PasswordHash)
	if err != nil {
		serverError(w, r, err)
		return
	}
	if !ok {
		writeError(w, http.StatusForbidden, "wrong_password", "La contraseña actual no es correcta")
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
