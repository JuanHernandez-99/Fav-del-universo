package dominio

import (
	"errors"
	"slices"
	"strings"
	"testing"
)

func camposInvalidos(err error) []string {
	var ev *ErrorValidacion
	if !errors.As(err, &ev) {
		return nil
	}
	campos := make([]string, len(ev.Campos))
	for i, c := range ev.Campos {
		campos[i] = c.Campo
	}
	return campos
}

// Una reserva aparta unidades sin descontarlas. El físico puede quedar negativo por una venta del local (RN-25).
func TestStockDisponibleYACorregir(t *testing.T) {
	s := Stock{VarianteID: "var-remera-blanca-m", Online: 5, Reservado: 2, Fisico: 0}
	if s.DisponibleOnline() != 3 {
		t.Errorf("disponible %d, esperaba 3", s.DisponibleOnline())
	}
	if s.AConfirmar() {
		t.Error("con físico en 0 no hay nada que corregir")
	}
	s.Fisico = -1
	if !s.AConfirmar() {
		t.Error("con físico negativo hay que corregir")
	}
}

func TestIngresoYTransferenciaValidanLosDatos(t *testing.T) {
	casos := map[string]struct {
		clave, variante string
		canal           Canal
		cantidad        int
		campo           string // vacío: válido. En la transferencia, "canal" es "origen"
	}{
		"válido":            {"mercaderia-1", "var-remera-blanca-m", CanalFisico, 10, ""},
		"clave corta":       {"corta", "var-remera-blanca-m", CanalFisico, 10, "Idempotency-Key"},
		"sin variante":      {"mercaderia-1", "  ", CanalFisico, 10, "varianteId"},
		"variante larga":    {"mercaderia-1", strings.Repeat("v", 101), CanalFisico, 10, "varianteId"},
		"canal inventado":   {"mercaderia-1", "var-remera-blanca-m", "DEPOSITO", 10, "canal"},
		"cantidad 0":        {"mercaderia-1", "var-remera-blanca-m", CanalOnline, 0, "cantidad"},
		"cantidad negativa": {"mercaderia-1", "var-remera-blanca-m", CanalOnline, -3, "cantidad"},
	}
	for nombre, c := range casos {
		t.Run(nombre, func(t *testing.T) {
			_, errIngreso := NuevoIngreso(c.clave, c.variante, c.canal, c.cantidad, "admin")
			_, errTransferencia := NuevaTransferencia(c.clave, c.variante, c.canal, c.cantidad, "admin")
			if c.campo == "" {
				if errIngreso != nil || errTransferencia != nil {
					t.Fatalf("ingreso: %v, transferencia: %v", errIngreso, errTransferencia)
				}
				return
			}
			if !errors.Is(errIngreso, ErrPedidoInvalido) || !slices.Equal(camposInvalidos(errIngreso), []string{c.campo}) {
				t.Errorf("ingreso: %v", errIngreso)
			}
			campo := strings.Replace(c.campo, "canal", "origen", 1)
			if !errors.Is(errTransferencia, ErrPedidoInvalido) || !slices.Equal(camposInvalidos(errTransferencia), []string{campo}) {
				t.Errorf("transferencia: %v", errTransferencia)
			}
		})
	}
}

// RN-10: lo que sale de un canal entra en el otro.
func TestLaTransferenciaVaAlOtroCanal(t *testing.T) {
	for origen, destino := range map[Canal]Canal{CanalOnline: CanalFisico, CanalFisico: CanalOnline} {
		tr, err := NuevaTransferencia("pasar-al-local-1", "var-remera-blanca-m", origen, 2, "admin")
		if err != nil || tr.Destino() != destino {
			t.Errorf("desde %s va a %s, esperaba %s (%v)", origen, tr.Destino(), destino, err)
		}
	}
}

// La huella detecta una clave reutilizada: el reintento da la misma y cualquier cambio da otra.
func TestHuellaDeLosMovimientos(t *testing.T) {
	ingreso := Ingreso{VarianteID: "var-remera-blanca-m", Canal: CanalOnline, Cantidad: 3}
	transferencia := Transferencia{VarianteID: "var-remera-blanca-m", Origen: CanalOnline, Cantidad: 3}
	reposicion := Reposicion{VarianteID: "var-remera-blanca-m", Cantidad: 3}

	reintento := ingreso
	reintento.ClaveIdempotencia, reintento.Usuario = "otra-clave", "otro-admin" // no son parte del pedido
	if ingreso.Huella() != reintento.Huella() {
		t.Error("el mismo ingreso tiene que dar la misma huella")
	}

	otroCanal, otraCantidad := ingreso, transferencia
	otroCanal.Canal, otraCantidad.Cantidad = CanalFisico, 4
	vistas := map[string]string{}
	for nombre, huella := range map[string]string{
		"ingreso": ingreso.Huella(), "ingreso al local": otroCanal.Huella(), "transferencia": transferencia.Huella(),
		"transferencia de 4": otraCantidad.Huella(), "reposición": reposicion.Huella(),
	} {
		if otro, repetida := vistas[huella]; repetida {
			t.Errorf("%s y %s dan la misma huella", nombre, otro)
		}
		vistas[huella] = nombre
	}
}

// Los adaptadores deciden el código HTTP con errors.Is y muestran las variantes con errors.As.
func TestLosErroresDeNegocioSeReconocenYDetallanLasVariantes(t *testing.T) {
	sinStock := &ErrorStockInsuficiente{Faltantes: []Faltante{{VarianteID: "var-jean-mom-38", Solicitada: 2, Disponible: 1}}}
	if !errors.Is(sinStock, ErrStockInsuficiente) || errors.Is(sinStock, ErrVarianteInexistente) || sinStock.Error() != "stock insuficiente en 1 variante(s)" {
		t.Errorf("stock insuficiente: %v", sinStock)
	}
	noExiste := &ErrorVarianteInexistente{Variantes: []string{"var-capa", "var-casco"}}
	if !errors.Is(noExiste, ErrVarianteInexistente) || errors.Is(noExiste, ErrStockInsuficiente) || noExiste.Error() != "variantes inexistentes: var-capa, var-casco" {
		t.Errorf("variante inexistente: %v", noExiste)
	}
	_, invalido := NuevoIngreso("mercaderia-1", "var-remera-blanca-m", CanalOnline, 0, "admin")
	if invalido.Error() != "pedido inválido: cantidad: debe ser mayor a 0" {
		t.Errorf("pedido inválido: %v", invalido)
	}
}
