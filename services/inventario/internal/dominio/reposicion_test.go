package dominio

import (
	"errors"
	"slices"
	"testing"
	"time"
)

func TestNuevaReposicionQuedaPendienteYListaParaEnviar(t *testing.T) {
	momento := time.Date(2026, 12, 15, 7, 0, 0, 999, time.FixedZone("ART", -3*3600))
	r, err := NuevaReposicion("rep-1", "reposicion-gim-01", "var-calza-negra-m", 25, "admin", momento)
	if err != nil {
		t.Fatal(err) // 25 unidades: el contrato del gimnasio no tiene tope (ADR-018)
	}
	esperado := time.Date(2026, 12, 15, 10, 0, 0, 0, time.UTC)
	if r.Estado != ReposicionPendiente || !r.ProximoIntento.Equal(esperado) || r.CreadaEn.Location() != time.UTC {
		t.Errorf("reposición: %+v", r)
	}
}

func TestNuevaReposicionInvalida(t *testing.T) {
	_, err := NuevaReposicion("rep-1", "corta", "", 0, "admin", ahora)
	if !errors.Is(err, ErrPedidoInvalido) || !slices.Equal(camposInvalidos(err), []string{"Idempotency-Key", "varianteId", "cantidad"}) {
		t.Errorf("error: %v", err)
	}
}

// Vence justo al cumplirse el plazo y una sola vez: la segunda réplica que la procesa no hace nada.
func TestVencerAlCumplirseElPlazo(t *testing.T) {
	r := reservaValida(t)
	if !r.Vencer(r.VenceEn) || r.Estado != ReservaVencida {
		t.Fatalf("no venció: %s", r.Estado)
	}
	if r.Vencer(r.VenceEn.Add(time.Minute)) {
		t.Error("venció dos veces: se liberaría el stock dos veces")
	}
}
