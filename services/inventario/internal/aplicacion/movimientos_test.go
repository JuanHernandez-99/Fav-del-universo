package aplicacion

// Casos de uso que no estaban en servicio_test.go: movimientos de stock, outbox y toma de reposiciones. Usan el mismo
// doble del repositorio, con lo que les falta.

import (
	"context"
	"errors"
	"fmt"
	"testing"
	"time"

	"github.com/JuanHernandez-99/Fav-del-universo/services/inventario/internal/dominio"
)

func (f *repoFalso) Transferir(_ context.Context, t dominio.Transferencia) (dominio.Stock, error) {
	f.escrituras++
	f.transferencia = t
	return dominio.Stock{VarianteID: t.VarianteID}, f.errBase
}

func (f *repoFalso) DescontarFisico(_ context.Context, d dominio.DescuentoFisico) ([]dominio.Stock, error) {
	f.escrituras++
	f.descuento = d
	return make([]dominio.Stock, len(d.Items)), f.errBase
}

// ReservasVencidas devuelve las activas con el plazo cumplido, como la consulta real.
func (f *repoFalso) ReservasVencidas(_ context.Context, ahora time.Time, limite int) ([]string, error) {
	var ids []string
	for id, r := range f.reservas {
		if r.Estado == dominio.ReservaActiva && !ahora.Before(r.VenceEn) && len(ids) < limite {
			ids = append(ids, id)
		}
	}
	return ids, nil
}

// PublicarEventos saca del outbox solo los que el broker aceptó.
func (f *repoFalso) PublicarEventos(ctx context.Context, limite int, publicar func(context.Context, dominio.Evento) error) (int, error) {
	publicados := 0
	for len(f.eventos) > 0 && publicados < limite {
		if err := publicar(ctx, f.eventos[0]); err != nil {
			break
		}
		f.eventos = f.eventos[1:]
		publicados++
	}
	return publicados, nil
}

// TomarReposiciones aparta las pendientes cuyo próximo intento ya llegó.
func (f *repoFalso) TomarReposiciones(_ context.Context, ahora time.Time, plazo time.Duration, limite int) ([]dominio.Reposicion, error) {
	var tomadas []dominio.Reposicion
	for clave, r := range f.reposiciones {
		if r.Estado == dominio.ReposicionPendiente && !ahora.Before(r.ProximoIntento) && len(tomadas) < limite {
			tomadas = append(tomadas, r)
			r.ProximoIntento = ahora.Add(plazo)
			f.reposiciones[clave] = r
		}
	}
	return tomadas, nil
}

// El proceso que vence reservas busca con la hora del servicio: solo salen las impagas con el plazo cumplido.
func TestReservasPorVencerSoloLasImpagasYPasadasDePlazo(t *testing.T) {
	repo := nuevoRepo()
	s, reloj := servicioDePrueba(repo, gimnasioFalso{})
	ctx := context.Background()
	impaga, _, _ := s.Reservar(ctx, pedidoRemera("compra-remera-008", 1))
	pagada, _, _ := s.Reservar(ctx, pedidoRemera("compra-remera-009", 1))
	if _, err := s.Confirmar(ctx, pagada.ID); err != nil {
		t.Fatal(err)
	}

	if ids, err := s.ReservasPorVencer(ctx, 50); err != nil || len(ids) != 0 {
		t.Fatalf("antes del plazo: %v, %v", ids, err)
	}
	*reloj = inicio.Add(15 * time.Minute)
	if ids, err := s.ReservasPorVencer(ctx, 50); err != nil || len(ids) != 1 || ids[0] != impaga.ID {
		t.Fatalf("al cumplirse el plazo: %v, %v, esperaba [%s]", ids, err, impaga.ID)
	}
}

// ---------- Movimientos de stock ----------

func TestMovimientosValidosLleganCompletosALaBase(t *testing.T) {
	repo := nuevoRepo()
	s, _ := servicioDePrueba(repo, gimnasioFalso{})
	ctx := context.Background()

	if _, err := s.Ingresar(ctx, "ingreso-0003", "var-remera-lila-m", dominio.CanalFisico, 10, "admin"); err != nil {
		t.Errorf("ingreso: %v", err)
	}
	if _, err := s.Ajustar(ctx, "ajuste-00002", "var-remera-lila-m", dominio.CanalFisico, -1, dominio.MotivoFalla, "manchada", "admin"); err != nil {
		t.Errorf("ajuste: %v", err)
	}
	if _, err := s.Transferir(ctx, "transfer-002", "var-remera-lila-m", dominio.CanalFisico, 4, "admin"); err != nil {
		t.Errorf("transferencia: %v", err)
	}
	if tr := repo.transferencia; tr.Origen != dominio.CanalFisico || tr.Cantidad != 4 || tr.Usuario != "admin" {
		t.Errorf("transferencia recibida: %+v", tr)
	}
	vendidas := []dominio.Item{{VarianteID: "var-remera-lila-m", Cantidad: 1}, {VarianteID: "var-buzo-gris-l", Cantidad: 2}}
	stocks, err := s.DescontarFisico(ctx, "venta-local-002", "venta-2", vendidas, "admin")
	if err != nil || len(stocks) != 2 || repo.descuento.Referencia != "venta-2" {
		t.Errorf("venta del local: %v, %+v, %v", stocks, repo.descuento, err)
	}
	if repo.escrituras != 4 {
		t.Errorf("llegaron %d movimientos, esperaba 4", repo.escrituras)
	}
}

func TestTransferenciaVentaLocalYReposicionInvalidasNoLleganALaBase(t *testing.T) {
	repo := nuevoRepo()
	s, _ := servicioDePrueba(repo, gimnasioFalso{})
	ctx := context.Background()

	if _, err := s.Transferir(ctx, "transfer-001", "var-remera-lila-m", "DEPOSITO", 5, "admin"); !errors.Is(err, dominio.ErrPedidoInvalido) {
		t.Errorf("transferencia desde un canal que no existe: %v", err)
	}
	if _, err := s.DescontarFisico(ctx, "venta-local-001", "venta-1", nil, "admin"); !errors.Is(err, dominio.ErrPedidoInvalido) {
		t.Errorf("venta del local sin prendas: %v", err)
	}
	if _, _, err := s.Reponer(ctx, "reposicion-gim-00", "var-remera-lila-m", 0, "admin"); !errors.Is(err, dominio.ErrPedidoInvalido) {
		t.Errorf("reposición de 0 unidades: %v", err)
	}
	if repo.escrituras != 0 || len(repo.reposiciones) != 0 {
		t.Errorf("llegaron %d movimientos y %d reposiciones", repo.escrituras, len(repo.reposiciones))
	}
}

// Si no alcanza el stock, quien llama recibe ese error tal cual: de ahí sale el 409 con las faltantes.
func TestElRechazoDeLaBaseLlegaAQuienLlama(t *testing.T) {
	repo := nuevoRepo()
	repo.errBase = &dominio.ErrorStockInsuficiente{Faltantes: []dominio.Faltante{{VarianteID: "var-remera-lila-m", Solicitada: 4, Disponible: 1}}}
	s, _ := servicioDePrueba(repo, gimnasioFalso{})

	_, err := s.Transferir(context.Background(), "transfer-003", "var-remera-lila-m", dominio.CanalOnline, 4, "admin")
	var faltan *dominio.ErrorStockInsuficiente
	if !errors.As(err, &faltan) || faltan.Faltantes[0].Disponible != 1 {
		t.Errorf("error: %v", err)
	}
}

// ---------- Eventos (ADR-005) ----------

type brokerFalso struct {
	recibidos []string
	caido     bool
}

func (b *brokerFalso) Publicar(_ context.Context, e dominio.Evento) error {
	if b.caido {
		return errors.New("RabbitMQ no responde")
	}
	b.recibidos = append(b.recibidos, e.ID)
	return nil
}

func TestConElBrokerCaidoLosEventosEsperanYSalenAlVolver(t *testing.T) {
	repo := nuevoRepo()
	repo.eventos = []dominio.Evento{{ID: "ev-1", Tipo: "ReservaVencida"}, {ID: "ev-2", Tipo: "ReservaVencida"}}
	s, _ := servicioDePrueba(repo, gimnasioFalso{})
	broker := &brokerFalso{caido: true}

	if n, err := s.PublicarEventos(context.Background(), broker, 50); err != nil || n != 0 || len(repo.eventos) != 2 {
		t.Fatalf("con el broker caído: publicó %d, quedan %d, %v", n, len(repo.eventos), err)
	}
	broker.caido = false
	if n, err := s.PublicarEventos(context.Background(), broker, 50); err != nil || n != 2 || fmt.Sprint(broker.recibidos) != "[ev-1 ev-2]" {
		t.Fatalf("al volver: publicó %d, recibió %v, %v", n, broker.recibidos, err)
	}
}

// ---------- Gimnasio (ADR-018) ----------

// Al tomarla queda apartada 30 s: la otra réplica no la envía a la vez, pero la retoma si esta se cae.
func TestUnaReposicionTomadaQuedaApartada30Segundos(t *testing.T) {
	repo := nuevoRepo()
	s, reloj := servicioDePrueba(repo, gimnasioFalso{})
	ctx := context.Background()
	if _, _, err := s.Reponer(ctx, "reposicion-gim-02", "var-calza-negra-m", 4, "admin"); err != nil {
		t.Fatal(err)
	}
	for _, paso := range []struct {
		pasaron time.Duration
		tomas   int
	}{{0, 1}, {29 * time.Second, 0}, {30 * time.Second, 1}} {
		*reloj = inicio.Add(paso.pasaron)
		if tomadas, err := s.TomarReposiciones(ctx, 50); err != nil || len(tomadas) != paso.tomas {
			t.Errorf("a los %v tomó %d, esperaba %d (%v)", paso.pasaron, len(tomadas), paso.tomas, err)
		}
	}
}

// El panel tiene que distinguir "no disponible" de "no tiene stock".
func TestElGimnasioCaidoNoEsUnaListaVacia(t *testing.T) {
	s, _ := servicioDePrueba(nuevoRepo(), gimnasioFalso{err: dominio.ErrProveedorNoDisponible})
	if _, err := s.StockEnGimnasio(context.Background()); !errors.Is(err, dominio.ErrProveedorNoDisponible) {
		t.Errorf("error: %v", err)
	}
}
