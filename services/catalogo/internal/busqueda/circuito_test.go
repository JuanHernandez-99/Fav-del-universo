package busqueda

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"sync/atomic"
	"testing"
	"time"

	"github.com/sony/gobreaker/v2"
)

// Tests del circuit breaker de la búsqueda, contra un Elasticsearch falso: no necesitan uno real.

// elasticFalso responde con el código que tenga en ese momento y cuenta las búsquedas que recibe.
type elasticFalso struct {
	codigo   atomic.Int32
	llamadas atomic.Int32
}

func nuevoElasticFalso(t *testing.T, codigo int) (*elasticFalso, *Cliente) {
	t.Helper()
	e := &elasticFalso{}
	e.codigo.Store(int32(codigo))
	servidor := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		e.llamadas.Add(1)
		w.WriteHeader(int(e.codigo.Load()))
		_, _ = w.Write([]byte(`{"hits":{"total":{"value":0},"hits":[]}}`))
	}))
	t.Cleanup(servidor.Close)
	return e, Nuevo(servidor.URL)
}

func buscarRemera(c *Cliente) error {
	_, _, err := c.Buscar(context.Background(), filtro("remera"))
	return err
}

func TestConTresFallasSeguidasNoConsultaMasAElasticsearch(t *testing.T) {
	e, c := nuevoElasticFalso(t, http.StatusServiceUnavailable)
	for n := 0; n < fallasParaAbrir+3; n++ {
		if err := buscarRemera(c); !errors.Is(err, ErrNoDisponible) {
			t.Fatalf("búsqueda %d: error %v", n+1, err)
		}
	}
	if got := e.llamadas.Load(); got != fallasParaAbrir {
		t.Fatalf("Elasticsearch recibió %d búsquedas; con el circuito abierto tendrían que ser %d", got, fallasParaAbrir)
	}
}

func TestLasFallasTienenQueSerSeguidas(t *testing.T) {
	e, c := nuevoElasticFalso(t, http.StatusServiceUnavailable)
	for n := 0; n < fallasParaAbrir-1; n++ {
		_ = buscarRemera(c)
	}
	e.codigo.Store(http.StatusOK)
	if err := buscarRemera(c); err != nil {
		t.Fatalf("con Elasticsearch respondiendo: %v", err)
	}
	e.codigo.Store(http.StatusServiceUnavailable)
	for n := 0; n < fallasParaAbrir-1; n++ {
		_ = buscarRemera(c)
	}
	antes := e.llamadas.Load()
	_ = buscarRemera(c)
	if e.llamadas.Load() == antes {
		t.Fatal("se abrió sin 3 fallas seguidas")
	}
}

func TestPasadoElTiempoPruebaYSeCierraSiAnda(t *testing.T) {
	e, c := nuevoElasticFalso(t, http.StatusServiceUnavailable)
	c.circuito = nuevoCircuito(100 * time.Millisecond)
	for n := 0; n < fallasParaAbrir; n++ {
		_ = buscarRemera(c)
	}
	// Sigue caído: la prueba falla y se abre otra vez.
	time.Sleep(150 * time.Millisecond)
	_ = buscarRemera(c)
	if got := e.llamadas.Load(); got != fallasParaAbrir+1 {
		t.Fatalf("tendría que haber hecho una sola búsqueda de prueba; Elasticsearch recibió %d", got)
	}
	if err := buscarRemera(c); !errors.Is(err, ErrNoDisponible) || e.llamadas.Load() != fallasParaAbrir+1 {
		t.Fatalf("tras la prueba fallida tendría que seguir abierto (error %v)", err)
	}
	// Volvió: la prueba anda y se cierra.
	e.codigo.Store(http.StatusOK)
	time.Sleep(150 * time.Millisecond)
	for n := 0; n < 3; n++ {
		if err := buscarRemera(c); err != nil {
			t.Fatalf("búsqueda %d tras volver: %v", n+1, err)
		}
	}
}

func TestBusquedaCanceladaPorElClienteNoCuenta(t *testing.T) {
	liberar := make(chan struct{})
	servidor := httptest.NewServer(http.HandlerFunc(func(_ http.ResponseWriter, r *http.Request) {
		select { // el servidor no siempre se entera del corte: se lo libera al terminar
		case <-r.Context().Done():
		case <-liberar:
		}
	}))
	defer servidor.Close()
	defer close(liberar)
	c := Nuevo(servidor.URL)

	for n := 0; n < fallasParaAbrir+1; n++ {
		ctx, cancelar := context.WithTimeout(context.Background(), 20*time.Millisecond)
		_, _, err := c.Buscar(ctx, filtro("remera"))
		cancelar()
		if !errors.Is(err, ErrNoDisponible) {
			t.Fatalf("búsqueda %d: error %v", n+1, err)
		}
	}
	if estado := c.circuito.State(); estado != gobreaker.StateClosed {
		t.Fatalf("las búsquedas canceladas abrieron el circuito: %v", estado)
	}
}
