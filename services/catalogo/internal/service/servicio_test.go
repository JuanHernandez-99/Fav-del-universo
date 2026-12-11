package service

import (
	"context"
	"errors"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/JuanHernandez-99/Fav-del-universo/services/catalogo/internal/modelo"
)

// repoProductos guarda en memoria lo que necesitan el alta y la edición. Que "agregar si no existe" o "cambiar si la
// versión es la leída" sean atómicos lo prueba repository contra MongoDB real: acá se prueban las reglas del servicio.
type repoProductos struct {
	Repositorio
	productos  map[string]modelo.Producto
	escrituras int
	err        error // falla de la base
}

func nuevoRepoProductos(productos ...modelo.Producto) *repoProductos {
	r := &repoProductos{productos: map[string]modelo.Producto{}}
	for _, p := range productos {
		r.productos[p.ID] = p
	}
	return r
}

func (r *repoProductos) Ping(context.Context) error { return r.err }

func (r *repoProductos) ExisteCategoria(_ context.Context, id string) (bool, error) {
	return id == "remeras" || id == "jeans", r.err
}

func (r *repoProductos) ObtenerProducto(_ context.Context, id string) (modelo.Producto, error) {
	p, ok := r.productos[id]
	if !ok {
		return modelo.Producto{}, modelo.ErrProductoNoEncontrado
	}
	return p, nil
}

func (r *repoProductos) InsertarProducto(_ context.Context, p modelo.Producto) error {
	if _, existe := r.productos[p.ID]; existe {
		return modelo.ErrIDProductoEnUso
	}
	r.escrituras++
	r.productos[p.ID] = p
	return nil
}

func (r *repoProductos) AgregarVariante(_ context.Context, id string, v modelo.Variante, _ time.Time) error {
	p := r.productos[id]
	if slices.ContainsFunc(p.Variantes, func(x modelo.Variante) bool { return x.ID == v.ID }) {
		return modelo.ErrVarianteDuplicada
	}
	r.escrituras++
	p.Variantes = append(p.Variantes, v)
	r.productos[id] = p
	return nil
}

func (r *repoProductos) ActualizarProducto(_ context.Context, id string, version int, d modelo.DatosProducto, _ time.Time) (modelo.Producto, error) {
	p, ok := r.productos[id]
	if !ok {
		return modelo.Producto{}, modelo.ErrProductoNoEncontrado
	}
	if p.Version != version {
		return modelo.Producto{}, modelo.ErrConflictoDeVersion
	}
	r.escrituras++
	p.Nombre, p.Categoria, p.PrecioBase, p.Version = d.Nombre, d.Categoria, d.PrecioBase, version+1
	r.productos[id] = p
	return p, nil
}

func (r *repoProductos) Despublicar(_ context.Context, id string, _ time.Time) error {
	p, ok := r.productos[id]
	if !ok {
		return modelo.ErrProductoNoEncontrado
	}
	p.Publicado = false
	r.productos[id] = p
	return nil
}

func nuevaRemera() NuevoProducto {
	return NuevoProducto{
		DatosProducto: modelo.DatosProducto{Nombre: "Remera nebulosa", Categoria: "remeras", PrecioBase: modelo.Precio{Monto: 1_500_000, Moneda: "ARS"}},
		SistemaTalles: "LETRAS",
		Variantes:     []NuevaVariante{{Talle: "M", Color: "Azul"}, {Talle: "L", Color: "Azul"}},
	}
}

func jeanMom() modelo.Producto {
	return modelo.Producto{ID: "prod-jean-mom", Nombre: "Jean mom", Categoria: "jeans", SistemaTalles: "NUMERICO_PAR", Publicado: true, Version: 3,
		PrecioBase: modelo.Precio{Monto: 4_200_000, Moneda: "ARS"},
		Variantes:  []modelo.Variante{{ID: "var-jean-mom-celeste-38", Talle: "38", Color: "Celeste"}}}
}

// camposInvalidos devuelve los campos rechazados, en orden, o nil si err no es de validación.
func camposInvalidos(err error) []string {
	var v *modelo.ErrorValidacion
	if !errors.As(err, &v) {
		return nil
	}
	campos := make([]string, len(v.Campos))
	for i, c := range v.Campos {
		campos[i] = c.Campo
	}
	return campos
}

// ---------- Crear ----------

// HU-03.1: la prenda nace sin publicar, con los ids que arma el servidor.
func TestCrearProductoNaceSinPublicarYConIDs(t *testing.T) {
	repo := nuevoRepoProductos()
	n := nuevaRemera()
	n.Nombre = "  Remera nebulosa "
	n.PrecioBase.Moneda = ""                                             // por defecto, pesos
	n.Variantes[0] = NuevaVariante{Talle: " m ", Color: " Azul marino "} // se limpia y el talle va en mayúscula

	p, err := Nuevo(repo).CrearProducto(context.Background(), n)
	if err != nil {
		t.Fatal(err)
	}
	if p.ID != "prod-remera-nebulosa" || p.Nombre != "Remera nebulosa" || p.Publicado || p.Version != 1 || p.PrecioBase.Moneda != "ARS" {
		t.Errorf("producto: %+v", p)
	}
	esperada := modelo.Variante{ID: "var-remera-nebulosa-azul-marino-m", Talle: "M", Color: "Azul marino"}
	if len(p.Variantes) != 2 || p.Variantes[0] != esperada {
		t.Errorf("variantes: %+v", p.Variantes)
	}
	if guardado := repo.productos[p.ID]; guardado.Nombre != p.Nombre {
		t.Errorf("no se guardó: %+v", guardado)
	}
}

func TestCrearDosPrendasConElMismoNombreLesDaIDsDistintos(t *testing.T) {
	s := Nuevo(nuevoRepoProductos())
	primera, err := s.CrearProducto(context.Background(), nuevaRemera())
	if err != nil {
		t.Fatal(err)
	}
	segunda, err := s.CrearProducto(context.Background(), nuevaRemera())
	if err != nil {
		t.Fatal(err)
	}
	if segunda.ID != "prod-remera-nebulosa-2" {
		t.Errorf("id de la segunda: %q", segunda.ID)
	}
	// El id de la variante es el que usa Inventario: si se repitiera, las dos prendas compartirían stock.
	if primera.Variantes[0].ID == segunda.Variantes[0].ID {
		t.Errorf("las dos prendas comparten la variante %q", segunda.Variantes[0].ID)
	}
}

func TestCrearProductoDejaDeProbarIDsEnUnLimite(t *testing.T) {
	repo := nuevoRepoProductos()
	for intento := 1; intento <= intentosDeID; intento++ {
		repo.productos[modelo.IDProducto("Remera nebulosa", intento)] = modelo.Producto{}
	}
	if _, err := Nuevo(repo).CrearProducto(context.Background(), nuevaRemera()); err == nil || repo.escrituras != 0 {
		t.Fatalf("esperaba un error sin guardar nada: %v, %d escrituras", err, repo.escrituras)
	}
}

func TestCrearProductoInvalidoInformaElCampoYNoGuarda(t *testing.T) {
	casos := map[string]struct {
		cambiar func(*NuevoProducto)
		campos  []string
	}{
		"sin nombre":              {func(n *NuevoProducto) { n.Nombre = "  " }, []string{"nombre"}},
		"nombre solo de símbolos": {func(n *NuevoProducto) { n.Nombre = "★ !!" }, []string{"nombre"}},
		"nombre demasiado largo":  {func(n *NuevoProducto) { n.Nombre = strings.Repeat("a", 120) }, []string{"nombre"}},
		"sin categoría":           {func(n *NuevoProducto) { n.Categoria = "" }, []string{"categoria"}},
		"categoría que no existe": {func(n *NuevoProducto) { n.Categoria = "naves" }, []string{"categoria"}},
		"precio 0":                {func(n *NuevoProducto) { n.PrecioBase.Monto = 0 }, []string{"precioBase.monto"}},
		"otra moneda":             {func(n *NuevoProducto) { n.PrecioBase.Moneda = "USD" }, []string{"precioBase.moneda"}},
		"foto sin dirección": {func(n *NuevoProducto) {
			n.Fotos = []modelo.Foto{{URL: "https://fav.example/a.jpg"}, {URL: " "}}
		}, []string{"fotos[1].url"}},
		"sistema de talles inventado":   {func(n *NuevoProducto) { n.SistemaTalles = "GALACTICO" }, []string{"sistemaTalles"}},
		"sin variantes (RN-01)":         {func(n *NuevoProducto) { n.Variantes = nil }, []string{"variantes"}},
		"talle de otro sistema (RN-02)": {func(n *NuevoProducto) { n.Variantes[1].Talle = "42" }, []string{"variantes[1].talle"}},
		"variante sin color":            {func(n *NuevoProducto) { n.Variantes[0].Color = "" }, []string{"variantes[0].color"}},
		// "Azul" y "AZUL" darían el mismo id de variante (HU-03.4).
		"talle y color repetidos": {func(n *NuevoProducto) { n.Variantes[1] = NuevaVariante{Talle: "m", Color: "AZUL"} }, []string{"variantes[1]"}},
		"varios errores juntos": {func(n *NuevoProducto) { n.Nombre, n.PrecioBase.Monto, n.Variantes = "", -1, nil },
			[]string{"nombre", "precioBase.monto", "variantes"}},
	}
	for nombre, c := range casos {
		t.Run(nombre, func(t *testing.T) {
			repo := nuevoRepoProductos()
			n := nuevaRemera()
			c.cambiar(&n)
			_, err := Nuevo(repo).CrearProducto(context.Background(), n)
			if campos := camposInvalidos(err); !slices.Equal(campos, c.campos) {
				t.Errorf("campos %v, esperaba %v (error: %v)", campos, c.campos, err)
			}
			if repo.escrituras != 0 {
				t.Error("se guardó un producto inválido")
			}
		})
	}
}

// Si MongoDB no responde, no es un error del administrador: no se informa como dato inválido.
func TestConLaBaseCaidaNoSeInformaUnDatoInvalido(t *testing.T) {
	repo := nuevoRepoProductos()
	repo.err = errors.New("sin conexión")
	s := Nuevo(repo)
	if _, err := s.CrearProducto(context.Background(), nuevaRemera()); !errors.Is(err, repo.err) {
		t.Errorf("crear: %v", err)
	}
	if _, err := s.ActualizarProducto(context.Background(), "prod-remera-nebulosa", 1, nuevaRemera().DatosProducto); !errors.Is(err, repo.err) {
		t.Errorf("actualizar: %v", err)
	}
	if err := s.Listo(context.Background()); !errors.Is(err, repo.err) {
		t.Errorf("readyz: %v", err)
	}
}

// ---------- Variantes ----------

func TestAgregarVariante(t *testing.T) {
	casos := map[string]struct {
		producto string
		nueva    NuevaVariante
		campos   []string
		err      error
	}{
		"talle nuevo":           {"prod-jean-mom", NuevaVariante{"40", "Celeste"}, nil, nil},
		"ya existe":             {"prod-jean-mom", NuevaVariante{"38", "celeste"}, nil, modelo.ErrVarianteDuplicada},
		"talle de remera":       {"prod-jean-mom", NuevaVariante{"M", "Celeste"}, []string{"talle"}, nil},
		"sin color":             {"prod-jean-mom", NuevaVariante{"40", " "}, []string{"color"}, nil},
		"color demasiado largo": {"prod-jean-mom", NuevaVariante{"40", strings.Repeat("celeste ", 15)}, []string{"color"}, nil},
		"prenda que no existe":  {"prod-capa", NuevaVariante{"40", "Celeste"}, nil, modelo.ErrProductoNoEncontrado},
	}
	for nombre, c := range casos {
		t.Run(nombre, func(t *testing.T) {
			repo, cache := nuevoRepoProductos(jeanMom()), nuevaCache()
			v, err := Nuevo(repo, ConCache(cache)).AgregarVariante(context.Background(), c.producto, c.nueva)
			if c.campos != nil || c.err != nil {
				if !slices.Equal(camposInvalidos(err), c.campos) || (c.err != nil && !errors.Is(err, c.err)) {
					t.Errorf("error: %v", err)
				}
				if repo.escrituras != 0 || cache.generacion != 0 {
					t.Error("un rechazo no tiene que guardar ni invalidar la caché")
				}
				return
			}
			if err != nil || v.ID != "var-jean-mom-celeste-40" {
				t.Fatalf("variante %+v, error %v", v, err)
			}
			if cache.generacion != 1 {
				t.Error("el talle nuevo no se vería en la tienda: falta invalidar la caché")
			}
		})
	}
}

// ---------- Actualizar y despublicar ----------

func TestActualizarCambiaLosDatosPeroNoElID(t *testing.T) {
	repo, cache := nuevoRepoProductos(jeanMom()), nuevaCache()
	d := modelo.DatosProducto{Nombre: " Jean nebulosa ", Categoria: "jeans", PrecioBase: modelo.Precio{Monto: 3_900_000}}

	p, err := Nuevo(repo, ConCache(cache)).ActualizarProducto(context.Background(), "prod-jean-mom", 3, d)
	if err != nil {
		t.Fatal(err)
	}
	if p.ID != "prod-jean-mom" || p.Nombre != "Jean nebulosa" || p.PrecioBase != (modelo.Precio{Monto: 3_900_000, Moneda: "ARS"}) {
		t.Errorf("producto: %+v", p)
	}
	if cache.generacion != 1 {
		t.Error("la tienda seguiría mostrando el nombre viejo: falta invalidar la caché")
	}
}

func TestActualizarSeRechaza(t *testing.T) {
	validos := modelo.DatosProducto{Nombre: "Jean mom", Categoria: "jeans", PrecioBase: modelo.Precio{Monto: 1}}
	casos := map[string]struct {
		version int
		datos   modelo.DatosProducto
		campos  []string
		err     error
	}{
		// Dos administradores editan a la vez: el segundo no pisa al primero.
		"otro lo cambió antes":    {2, validos, nil, modelo.ErrConflictoDeVersion},
		"sin versión":             {0, validos, []string{"version"}, nil},
		"sin nombre y sin precio": {3, modelo.DatosProducto{Categoria: "jeans"}, []string{"nombre", "precioBase.monto"}, nil},
	}
	for nombre, c := range casos {
		t.Run(nombre, func(t *testing.T) {
			repo, cache := nuevoRepoProductos(jeanMom()), nuevaCache()
			_, err := Nuevo(repo, ConCache(cache)).ActualizarProducto(context.Background(), "prod-jean-mom", c.version, c.datos)
			if !slices.Equal(camposInvalidos(err), c.campos) || (c.err != nil && !errors.Is(err, c.err)) {
				t.Errorf("error: %v", err)
			}
			if repo.escrituras != 0 || cache.generacion != 0 {
				t.Error("un rechazo no tiene que guardar ni invalidar la caché")
			}
		})
	}
}

// Despublicar es una baja lógica (D2): la prenda deja de verse enseguida y no se borra.
func TestDespublicarNoBorraEInvalidaLaCache(t *testing.T) {
	repo, cache := nuevoRepoProductos(jeanMom()), nuevaCache()
	s := Nuevo(repo, ConCache(cache))
	if err := s.Despublicar(context.Background(), "prod-jean-mom"); err != nil {
		t.Fatal(err)
	}
	p, err := s.ObtenerProducto(context.Background(), "prod-jean-mom")
	if err != nil || p.Publicado {
		t.Errorf("tiene que seguir existiendo, sin publicar: %+v, %v", p, err)
	}
	if cache.generacion != 1 {
		t.Error("la tienda seguiría mostrando la prenda: falta invalidar la caché")
	}
	if err := s.Despublicar(context.Background(), "prod-capa"); !errors.Is(err, modelo.ErrProductoNoEncontrado) || cache.generacion != 1 {
		t.Errorf("prenda que no existe: %v, generación %d", err, cache.generacion)
	}
}

// ---------- Listado del panel ----------

func TestListarValidaElFiltroAntesDeIrALaBase(t *testing.T) {
	caro, barato := int64(5_000_000), int64(1_000_000)
	casos := map[string]struct {
		cambiar func(*modelo.FiltroProductos)
		campos  []string
	}{
		"válido":             {func(*modelo.FiltroProductos) {}, nil},
		"página 0":           {func(f *modelo.FiltroProductos) { f.Pagina = 0 }, []string{"pagina"}},
		"tamaño excesivo":    {func(f *modelo.FiltroProductos) { f.Tamano = modelo.TamanoMaximo + 1 }, []string{"tamano"}},
		"orden inventado":    {func(f *modelo.FiltroProductos) { f.Orden = "por-brillo" }, []string{"orden"}},
		"precios invertidos": {func(f *modelo.FiltroProductos) { f.PrecioMin, f.PrecioMax = &caro, &barato }, []string{"precioMin"}},
	}
	for nombre, c := range casos {
		t.Run(nombre, func(t *testing.T) {
			repo := repoConProductos()
			f := modelo.FiltroProductos{Orden: modelo.Ordenes[0], Pagina: 1, Tamano: 10}
			c.cambiar(&f)
			_, _, err := Nuevo(repo).ListarProductos(context.Background(), f)
			if !slices.Equal(camposInvalidos(err), c.campos) || (c.campos == nil) != (err == nil) {
				t.Errorf("error: %v, esperaba %v", err, c.campos)
			}
			if consulto := repo.listados == 1; consulto != (c.campos == nil) {
				t.Errorf("consultó la base: %v", consulto)
			}
		})
	}
}
