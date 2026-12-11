package modelo

import (
	"errors"
	"fmt"
	"testing"
)

// El administrador corrige el formulario una sola vez: el error trae todos los campos, no solo el primero.
func TestErrorValidacionJuntaTodosLosCampos(t *testing.T) {
	v := &ErrorValidacion{}
	v.Agregar("nombre", "es obligatorio")
	v.Agregar("variantes[1].talle", "%q no pertenece al sistema %s", "42", "LETRAS")

	err := fmt.Errorf("creando la remera: %w", v.ComoError()) // se reconoce aunque venga envuelto
	var obtenido *ErrorValidacion
	if !errors.As(err, &obtenido) || len(obtenido.Campos) != 2 {
		t.Fatalf("error: %v", err)
	}
	if esperado := `pedido inválido: nombre: es obligatorio; variantes[1].talle: "42" no pertenece al sistema LETRAS`; v.Error() != esperado {
		t.Errorf("mensaje: %s", v.Error())
	}
}

// Sin problemas tiene que dar un nil de verdad: un puntero nulo dentro de error haría fallar todas las altas válidas.
func TestErrorValidacionSinCamposEsNil(t *testing.T) {
	if err := (&ErrorValidacion{}).ComoError(); err != nil {
		t.Errorf("esperaba nil, dio %v", err)
	}
}

func TestErrVariantesInexistentesNombraLasQueFaltan(t *testing.T) {
	err := &ErrVariantesInexistentes{IDs: []string{"var-capa-roja-m", "var-casco-u"}}
	if err.Error() != "variantes inexistentes: var-capa-roja-m, var-casco-u" {
		t.Errorf("mensaje: %s", err)
	}
}

func TestIDPromocion(t *testing.T) {
	if id := IDPromocion("¡Verano en remeras!", 1); id != "promo-verano-en-remeras" {
		t.Errorf("intento 1 = %q", id)
	}
	if id := IDPromocion("Verano en remeras", 3); id != "promo-verano-en-remeras-3" {
		t.Errorf("intento 3 = %q", id)
	}
}
