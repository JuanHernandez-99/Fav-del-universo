package main

import (
	"net/http"
	"net/http/httptest"
	"sync/atomic"
	"testing"
	"time"
)

func TestReintentaElAvisoHastaQueVentasResponde(t *testing.T) {
	var avisos atomic.Int32
	ventas := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		if avisos.Add(1) < 3 { // Ventas caído en los dos primeros intentos
			w.WriteHeader(http.StatusServiceUnavailable)
			return
		}
		w.WriteHeader(http.StatusOK)
	}))
	defer ventas.Close()

	s := &simulador{cliente: ventas.Client(), reintentos: []time.Duration{time.Millisecond, time.Millisecond, time.Millisecond, time.Millisecond}}
	if exitoso(s.avisar(t.Context(), ventas.URL, 1, 0)) {
		t.Fatal("el primer aviso debía fallar")
	}
	s.reintentarAviso(ventas.URL, 1)

	if got := avisos.Load(); got != 3 { // el primero y dos reintentos; al responder 200 deja de reintentar
		t.Fatalf("avisos enviados = %d, se esperaban 3", got)
	}
}

func TestLeerReintentos(t *testing.T) {
	por, err := leerReintentos("")
	if err != nil || len(por) != 5 || por[0] != 10*time.Second {
		t.Fatalf("por defecto = %v, %v", por, err)
	}
	if _, err := leerReintentos("10s,abc"); err == nil {
		t.Fatal("un valor inválido debía dar error")
	}
	if _, err := leerReintentos("0s"); err == nil {
		t.Fatal("una espera de 0 debía dar error")
	}
}
