package auth

import "testing"

func TestHashAndVerify(t *testing.T) {
	h, err := HashPassword("secreto1")
	if err != nil {
		t.Fatal(err)
	}
	if ok, err := VerifyPassword("secreto1", h); err != nil || !ok {
		t.Fatalf("la contraseña correcta no verifica: %v", err)
	}
	if ok, _ := VerifyPassword("otra", h); ok {
		t.Fatal("una contraseña incorrecta verifica")
	}
	if _, err := VerifyPassword("x", "basura"); err == nil {
		t.Fatal("se esperaba error con un hash mal formado")
	}
}

func TestTokenID(t *testing.T) {
	a, _ := NewToken()
	b, _ := NewToken()
	if a == b || TokenID(a) == TokenID(b) || len(TokenID(a)) != 64 {
		t.Fatal("tokens o identificadores no válidos")
	}
}
