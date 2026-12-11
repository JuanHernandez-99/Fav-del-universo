package observabilidad

import (
	"net/http"
	"net/http/httptest"
	"testing"
)

// El middleware pasa al contexto la identidad que manda el gateway, para que las líneas de log la lleven (ADR-021).
func TestMiddlewarePoneElUsuarioDelGatewayEnElContexto(t *testing.T) {
	var visto usuarioDelPedido
	h := Middleware(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { visto = usuarioDe(r.Context()) }))

	conToken := httptest.NewRequest(http.MethodGet, "/v1/mis-compras", nil)
	conToken.Header.Set("X-User-Id", "usr-raul")
	conToken.Header.Set("X-User-Email", "raul@fav.example")
	h.ServeHTTP(httptest.NewRecorder(), conToken)
	if visto.id != "usr-raul" || visto.email != "raul@fav.example" {
		t.Errorf("con token: usuario = %+v", visto)
	}

	h.ServeHTTP(httptest.NewRecorder(), httptest.NewRequest(http.MethodGet, "/v1/productos", nil))
	if visto != (usuarioDelPedido{}) {
		t.Errorf("sin token no tiene que haber usuario: %+v", visto)
	}
}
