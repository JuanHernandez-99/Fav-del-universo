package service

import (
	"bytes"
	"context"
	"log/slog"
	"strings"
	"testing"
)

// Los inicios de sesión dejan rastro con el email, para encontrarlos en Grafana (ADR-021). La contraseña nunca.
func TestInicioDeSesionQuedaEnLosLogsConElEmail(t *testing.T) {
	var salida bytes.Buffer
	anterior := slog.Default()
	slog.SetDefault(slog.New(slog.NewJSONHandler(&salida, nil)))
	t.Cleanup(func() { slog.SetDefault(anterior) })

	s, _ := armar(t)
	ctx := context.Background()
	if _, err := s.Registrar(ctx, "raul@example.com", "remera-saturno"); err != nil {
		t.Fatal(err)
	}
	_, _ = s.IniciarSesion(ctx, "Raul@Example.com", "remera-saturno")
	_, _ = s.IniciarSesion(ctx, "raul@example.com", "contraseña-mal")
	_, _ = s.IniciarSesion(ctx, "nadie@example.com", "remera-saturno")

	log := salida.String()
	for _, esperado := range []string{
		`"msg":"sesión iniciada"`,
		`"msg":"inicio de sesión fallido","email":"raul@example.com"`,
		`"motivo":"contraseña incorrecta"`,
		`"msg":"inicio de sesión fallido","email":"nadie@example.com","motivo":"no existe la cuenta"`,
	} {
		if !strings.Contains(log, esperado) {
			t.Errorf("falta %s en los logs:\n%s", esperado, log)
		}
	}
	if strings.Count(log, `"email":"raul@example.com"`) < 3 {
		t.Errorf("registro, sesión y fallo tienen que llevar el email normalizado:\n%s", log)
	}
	if strings.Contains(log, "remera-saturno") || strings.Contains(log, "contraseña-mal") {
		t.Errorf("una contraseña quedó en los logs:\n%s", log)
	}
}
