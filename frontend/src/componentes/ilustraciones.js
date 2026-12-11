// Ilustraciones de las prendas sin foto. Cada capa es [tipo, trazo SVG] en un lienzo de 200×210.
// "base" se pinta del color de la variante; el resto va encima, translúcido, así sirve para cualquier color:
// "hueco" (el interior de la prenda), "sombra", "luz", "claro" (botones y broches), "linea", "fina" y "costura".

// Las prendas son simétricas: se dibuja la mitad izquierda, del centro de arriba al centro de abajo, y la otra sale por
// espejo. Los tramos van separados por "|": el primero es el inicio; dos números son una recta y seis, una curva.
function silueta(mitad) {
  const [inicio, ...tramos] = mitad.split('|').map((t) => t.trim().split(/\s+/).map(Number));
  const espejo = (x, y) => `${200 - x} ${y}`;
  let ida = `M${inicio.join(' ')}`;
  let vuelta = '';
  let previo = inicio;
  for (const t of tramos) {
    const recta = t.length === 2;
    ida += `${recta ? 'L' : 'C'}${t.join(' ')}`;
    vuelta = (recta ? `L${espejo(...previo)}` : `C${espejo(t[2], t[3])} ${espejo(t[0], t[1])} ${espejo(...previo)}`) + vuelta;
    previo = t.slice(-2);
  }
  return `${ida}${vuelta}Z`;
}

// Repite un trazo del otro lado. Solo con M, L, C y Z, en coordenadas absolutas.
function dos(d) {
  let esX = true;
  const reflejado = d.replace(/-?[\d.]+/g, (n) => {
    const valor = esX ? 200 - Number(n) : n;
    esX = !esX;
    return valor;
  });
  return d + reflejado;
}

const circulo = (x, y, r) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0z`;
const verticales = (desde, hasta, paso, y, alto) => {
  let d = '';
  for (let x = desde; x <= hasta; x += paso) d += `M${x} ${y}v${alto}`;
  return d;
};
const interior = (d) => [['base', d], ['hueco', d]];

const CUELLO = 'M76 22C84 17 116 17 124 22C121 34 112 41 100 41C88 41 79 34 76 22Z';
const CINTURA = 'M66 18C80 14 120 14 134 18C120 22 80 22 66 18Z';
const BUZO = silueta('100 39|88 39 79 33 75 22|62 26 50 30 42 37|28 52 18 104 12 160|20 164 30 166 38 165|44 132 50 104 56 86|57 120 56 150 56 186|70 189 85 190 100 190');
const PUNOS = [ // puños y cintura elastizados del buzo
  ['sombra', `${dos('M14 147C22 151 32 153 41 152L38 165C30 166 20 164 12 160Z')}M56 173C70 176 130 176 144 173L144 186C130 190 70 190 56 186Z`],
  ['fina', `${dos('M19 150L17 161M25 152L24 163M31 153L30 165M36 153L34 165')}${verticales(64, 136, 8, 176, 12)}`],
];
const SOMBRA_BUZO = ['sombra', 'M144 86C143 116 144 146 144 173C137 174 130 175 124 175C134 146 137 114 144 86Z'];
const SISA_BUZO = dos('M44 37C45 56 50 72 56 86');

// Abanico abierto, con el eje abajo: varillas a la vista y la tela plegada.
function abanico(pliegues, encaje) {
  const [cx, cy, interno, externo, desde, hasta] = [100, 162, 44, 106, 202, 338];
  const xy = (r, grados) => {
    const a = (grados * Math.PI) / 180;
    return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
  };
  const punto = (r, grados) => xy(r, grados).map((n) => n.toFixed(1)).join(' ');
  const paso = (hasta - desde) / pliegues;
  const cada = (f) => Array.from({ length: pliegues }, (_, i) => f(desde + i * paso)).join('');
  const arco = (r) => `M${punto(r, desde)}A${r} ${r} 0 0 1 ${punto(r, hasta)}`;
  const gajo = (a, b, r1, r2) => `M${punto(r1, a)}L${punto(r2, a)}A${r2} ${r2} 0 0 1 ${punto(r2, b)}L${punto(r1, b)}A${r1} ${r1} 0 0 0 ${punto(r1, a)}Z`;
  const varillas = cada((a) => `M${punto(5, a + paso * 0.2)}L${punto(interno + 4, a + paso * 0.22)}L${punto(interno + 4, a + paso * 0.78)}L${punto(5, a + paso * 0.8)}Z`);
  const circulos = (r, t) => cada((a) => circulo(...xy(r, a + paso / 2), t));
  return [
    ['base', varillas],
    ['sombra', varillas],
    ...(encaje ? [['base', circulos(externo, 8.5)]] : []),
    ['base', gajo(desde, hasta, interno, externo)],
    ['sombra', cada((a) => gajo(a, a + paso / 2, interno, externo))],
    ...(encaje
      ? [['hueco', circulos(externo + 1, 2.6) + circulos(externo - 17, 3.6) + circulos(externo - 33, 2.6)], ['costura', arco(externo - 50)]]
      : [['luz', gajo(desde, hasta, externo - 14, externo - 7)], ['fina', arco(externo - 20)]]),
    ['linea', arco(interno)],
    ['base', circulo(cx, cy, 7)],
    ['claro', circulo(cx, cy, 3)],
  ];
}

const RINONERA_CINTO = 'M44 104C22 98 12 80 20 64C28 48 60 41 100 41C140 41 172 48 180 64C188 80 178 98 156 104L154 94C168 88 174 78 169 69C162 57 134 51 100 51C66 51 38 57 31 69C26 78 32 88 46 94Z';
// Hilos del ruedo del short: siguen la curva de abajo de la pierna.
const FLECOS = dos(Array.from({ length: 23 }, (_, i) => {
  const x = 46 + i * 2;
  const y = 143 + 8 * Math.sin((Math.min(i, 14) / 14) * (Math.PI / 2));
  return `M${x} ${y.toFixed(1)}L${x + (i % 3) - 1} ${(y + 6 + (i % 4) * 1.5).toFixed(1)}L${x + 1.7} ${y.toFixed(1)}Z`;
}).join(''));
const LAZO = dos('M100 95C92 84 80 84 79 92C79 100 90 103 100 95ZM99 96L88 124L95 126L101 97Z');

export const ILUSTRACIONES = {
  remeras: [
    [ // cuello redondo
      ...interior(CUELLO),
      ['base', silueta('100 41|88 41 79 34 76 22|66 26 54 30 45 35|32 44 23 64 16 87|24 92 34 95 43 97|46 88 50 81 55 75|56 106 55 150 53 190|68 194 84 195 100 195')],
      ['sombra', 'M145 75C144 106 145 150 147 190C140 192 133 193 126 194C136 158 137 112 145 75Z'],
      ['luz', 'M74 80C66 114 65 148 68 178C75 150 80 114 74 80Z'],
      ['linea', dos('M70 25C74 40 86 48 100 48M47 35C46 50 50 64 55 75')],
      ['fina', dos('M56 80C64 85 69 92 71 101')],
      ['costura', `M54 183C72 188 128 188 146 183${dos('M19 80C27 85 36 88 45 90')}`],
    ],
    [ // escote en V con bolsillo
      ...interior('M75 22C84 17 116 17 125 22L100 63Z'),
      ['base', silueta('100 63|75 22|66 26 54 30 45 35|32 44 23 64 16 87|24 92 34 95 43 97|46 88 50 81 55 75|56 106 55 150 53 190|68 194 84 195 100 195')],
      ['sombra', 'M145 75C144 106 145 150 147 190C140 192 133 193 126 194C136 158 137 112 145 75Z'],
      ['linea', `${dos('M68 25L100 73M47 35C46 50 50 64 55 75')}M112 86H134V106L123 112L112 106Z`],
      ['costura', `M114 91H132M54 183C72 188 128 188 146 183${dos('M19 80C27 85 36 88 45 90')}`],
    ],
    [ // amplia, de hombro caído
      ...interior('M74 24C83 19 117 19 126 24C123 37 113 43 100 43C87 43 77 37 74 24Z'),
      ['base', silueta('100 43|87 43 77 37 74 24|60 28 46 33 34 40|20 54 11 82 7 112|18 117 30 119 41 119|43 106 45 95 48 86|48 122 46 160 44 190|62 194 82 195 100 195')],
      ['sombra', 'M152 86C152 122 154 160 156 190C148 192 138 193 130 194C142 160 144 120 152 86Z'],
      ['luz', 'M69 88C58 122 57 152 60 180C69 150 76 120 69 88Z'],
      ['linea', dos('M68 26C72 42 85 50 100 50M38 38C38 56 42 72 48 86')],
      ['fina', dos('M49 92C58 96 64 104 67 114')],
      ['costura', `M45 183C66 188 134 188 155 183${dos('M9 104C20 109 32 111 42 111')}`],
    ],
  ],
  tops: [
    [ // musculosa de morley
      ...interior('M72 18C78 32 122 32 128 18C126 44 116 59 100 59C84 59 74 44 72 18Z'),
      ['base', silueta('100 59|84 59 74 44 72 18|61 18|62 44 57 62 46 73|48 110 47 150 45 186|62 191 82 192 100 192')],
      ['fina', `${verticales(84, 116, 8, 67, 123)}${dos('M76 64L76 190M68 56L68 189M60 68L60 188M52 74L52 187')}`],
      ['sombra', 'M154 73C152 110 153 150 155 186C147 188 139 189 131 190C142 152 144 110 154 73Z'],
      ['linea', dos('M66 18C67 48 80 66 100 66')],
      ['costura', 'M46 178C70 184 130 184 154 178'],
    ],
    [ // halter
      ...interior('M84 34C89 27 111 27 116 34C113 42 108 45 100 45C92 45 87 42 84 34Z'),
      ['base', silueta('100 45|92 45 87 42 84 34|76 35|75 66 64 88 42 104|45 130 47 152 48 174|66 179 84 180 100 180')],
      ['sombra', 'M158 104C155 130 153 152 152 174C144 176 136 178 128 179C140 152 144 124 146 95Z'],
      ['luz', 'M82 60C78 92 71 118 64 140C77 124 87 96 82 60Z'],
      ['linea', dos('M79 41C86 51 92 53 100 53')],
      ['fina', dos('M88 56C86 92 78 122 66 146M95 56C95 92 91 122 85 150')],
      ['costura', 'M48 166C70 171 130 171 152 166'],
    ],
  ],
  bodys: [
    [ // manga larga
      ...interior('M74 18C84 12 116 12 126 18C124 36 114 46 100 46C86 46 76 36 74 18Z'),
      ['base', silueta('100 46|86 46 76 36 74 18|63 21 54 25 47 31|35 44 26 92 18 144|25 148 32 150 39 150|45 118 51 92 57 76|60 96 60 114 55 134|70 146 81 168 85 194|90 196 95 196 100 196')],
      ['sombra', 'M143 76C140 96 140 114 145 134C139 139 134 144 130 150C134 124 136 100 143 76Z'],
      ['luz', 'M76 82C69 104 69 118 67 130C77 120 83 102 76 82Z'],
      ['linea', dos('M68 20C70 43 83 53 100 53M49 31C48 48 52 64 57 76')],
      ['costura', `${dos('M60 138C74 150 84 170 88 190M20 136C27 140 34 142 40 142')}M87 187H113`],
    ],
    [ // de breteles
      ['base', dos('M71 14L76 14L80 52L74 54Z')],
      ['base', silueta('100 66|92 64 86 46 77 46|70 47 62 56 52 66|55 92 60 112 55 134|70 146 81 168 85 194|90 196 95 196 100 196')],
      ['sombra', 'M148 66C145 92 140 112 145 134C139 139 134 144 130 150C134 120 138 92 148 66Z'],
      ['luz', 'M71 70C67 96 70 112 67 130C77 114 81 90 71 70Z'],
      ['fina', dos('M78 56C74 76 74 100 78 130M89 66C88 100 89 140 91 180')],
      ['costura', `${dos('M60 138C74 150 84 170 88 190')}M87 187H113`],
    ],
  ],
  buzos: [
    [ // canguro con capucha
      ['base', BUZO],
      ...PUNOS,
      SOMBRA_BUZO,
      ['base', 'M67 33C62 10 82 3 100 3C118 3 138 10 133 33C126 45 114 52 100 58C86 52 74 45 67 33Z'],
      ['hueco', 'M79 30C77 16 88 11 100 11C112 11 123 16 121 30C117 40 109 46 100 51C91 46 83 40 79 30Z'],
      ['sombra', 'M70 126H130L142 160H58Z'],
      ['linea', `M70 126H130L142 160H58Z${SISA_BUZO}${dos('M93 54C91 66 93 76 91 90')}`],
      ['costura', dos('M75 131L65 156')],
    ],
    [ // cuello redondo
      ...interior(CUELLO),
      ['base', BUZO],
      ...PUNOS,
      SOMBRA_BUZO,
      ['luz', 'M75 90C66 118 65 142 68 164C76 142 82 118 75 90Z'],
      ['linea', `${dos('M69 24C73 42 86 50 100 50')}${SISA_BUZO}M92 51L100 62L108 51`],
      ['fina', dos('M57 92C66 97 71 105 73 114M24 110C31 112 37 111 43 108')],
    ],
  ],
  camperas: [
    [ // con cierre y cuello alto
      ['base', BUZO],
      ...PUNOS,
      SOMBRA_BUZO,
      ['base', 'M73 24C78 10 122 10 127 24L125 42C113 49 87 49 75 42Z'],
      ['hueco', 'M78 22C86 14 114 14 122 22C112 28 88 28 78 22Z'],
      ['luz', dos('M42 37C52 32 62 28 74 25L75 42C80 45 90 47 99 47L99 74C80 74 64 72 50 68C46 58 43 48 42 37Z')],
      ['linea', `M100 27V189M75 42C87 49 113 49 125 42${SISA_BUZO}${dos('M50 68C64 72 80 74 100 74M68 120L80 148')}`],
      ['costura', dos('M96 78L96 170')],
      ['claro', 'M98 50H102V60H98Z'],
    ],
    [ // de jean
      ...interior('M74 22C84 16 116 16 126 22L100 50Z'),
      ['base', silueta('100 50|74 22|61 26 50 30 42 37|28 52 20 102 14 152|22 157 32 159 40 158|46 128 52 104 57 88|58 120 58 146 58 176|72 179 86 180 100 180')],
      ['sombra', `M142 88C141 120 142 146 142 164C134 165 128 166 122 166C132 140 136 114 142 88Z${dos('M15 141C23 145 33 147 42 146L40 158C32 159 22 157 14 152Z')}M58 164C72 167 128 167 142 164L142 176C128 180 72 180 58 176Z`],
      ['base', dos('M74 22L100 50L86 68L64 30Z')],
      ['luz', dos('M74 22L100 50L86 68L64 30Z')],
      ['linea', dos('M74 22L100 50L86 68L64 30ZM44 37C45 56 50 74 57 88M93 60L93 179M64 90L86 90L86 98L75 105L64 98Z')],
      ['costura', dos('M47 80C62 84 78 86 93 86M67 108L74 162M84 106L80 162')],
      ['claro', [72, 98, 124, 150, 172].map((y) => circulo(100, y, 2.8)).join('') + circulo(75, 99, 2.2) + circulo(125, 99, 2.2)],
    ],
  ],
  jeans: [
    [ // recto
      ...interior(CINTURA),
      ['base', silueta('100 21|88 21 76 20 66 18|64 42 58 72 56 102|54 132 54 162 55 193|66 196 79 196 90 194|91 152 94 114 100 84')],
      ['sombra', 'M134 18C136 42 142 72 144 102C146 132 146 162 145 193C141 194 137 195 133 195C134 130 132 70 122 34Z'],
      ['luz', 'M74 74C65 106 64 130 67 152C77 132 82 104 74 74ZM123 80C118 108 119 130 122 150C129 130 130 108 123 80Z'],
      ['linea', `M65 32C80 35 120 35 135 32${dos('M86 34C85 46 75 54 62 56')}M100 34V84`],
      ['sombra', dos('M73 20.5L77 20.5L77 33L73 33ZM90 21.5L94 21.5L94 34L90 34Z')],
      ['costura', `M107 35C108 56 106 68 101 76${dos('M83 38C81 45 74 50 64 52M55 186C66 189 79 189 90 187')}`],
      ['fina', dos('M100 84C94 90 86 92 78 92M98 88C92 98 86 102 80 104')],
      ['claro', circulo(100, 28, 2.8)],
    ],
    [ // oxford
      ...interior(CINTURA),
      ['base', silueta('100 21|88 21 76 20 66 18|64 44 61 66 58 88|53 128 41 162 29 192|46 198 70 199 87 196|89 152 94 114 100 84')],
      ['sombra', 'M134 18C136 44 139 66 142 88C147 128 159 162 171 192C164 194 157 196 150 197C140 140 134 80 122 34Z'],
      ['luz', 'M75 76C67 110 60 138 52 166C67 144 81 112 75 76Z'],
      ['linea', `M65 32C80 35 120 35 135 32${dos('M86 34C85 46 75 54 62 56')}M100 34V84`],
      ['sombra', dos('M73 20.5L77 20.5L77 33L73 33ZM90 21.5L94 21.5L94 34L90 34Z')],
      ['costura', `M107 35C108 56 106 68 101 76${dos('M83 38C81 45 74 50 64 52M32 185C48 191 70 192 87 189')}`],
      ['fina', dos('M62 110C62 140 54 168 46 192M80 112C80 144 76 170 70 196')],
      ['claro', circulo(100, 28, 2.8)],
    ],
    [ // pierna ancha
      ...interior(CINTURA),
      ['base', silueta('100 21|88 21 76 20 66 18|61 42 52 66 50 94|47 130 44 164 42 194|56 199 76 200 91 197|93 152 96 114 100 84')],
      ['sombra', 'M134 18C139 42 148 66 150 94C153 130 156 164 158 194C151 197 143 198 135 199C136 140 134 80 122 34Z'],
      ['luz', 'M72 76C62 108 56 142 54 172C66 144 78 110 72 76Z'],
      ['linea', `M65 32C80 35 120 35 135 32${dos('M86 34C85 46 73 54 59 56')}M100 34V84`],
      ['sombra', dos('M73 20.5L77 20.5L77 33L73 33ZM90 21.5L94 21.5L94 34L90 34Z')],
      ['costura', `M107 35C108 56 106 68 101 76${dos('M83 38C81 45 72 50 61 52M43 187C57 192 76 193 91 190')}`],
      ['fina', dos('M74 96C72 130 70 164 68 198')],
      ['claro', circulo(100, 28, 2.8)],
    ],
  ],
  pantalones: [
    [ // sastrero con pinzas
      ...interior(CINTURA),
      ['base', silueta('100 21|88 21 76 20 66 18|62 42 57 68 55 92|52 128 49 162 47 193|60 196 77 196 88 194|91 152 95 114 100 84')],
      ['sombra', 'M134 18C138 42 143 68 145 92C148 128 151 162 153 193C147 195 141 195 135 196C134 130 132 72 120 34Z'],
      ['luz', 'M77 54C75 104 70 150 66 194L61 194C62 150 67 104 77 54Z'],
      ['linea', `M65 32C80 35 120 35 135 32${dos('M82 34C81 88 74 142 68 195M74 33L62 62M91 35L90 56')}M100 34V84`],
      ['costura', 'M107 35C108 56 106 68 101 76'],
      ['claro', circulo(100, 28, 2.6)],
    ],
    [ // jogger
      ...interior(CINTURA),
      ['base', silueta('100 21|88 21 76 20 66 18|60 44 55 74 55 106|55 132 58 152 62 172|63 192|71 194 80 194 88 192|88 172|91 144 95 116 100 88')],
      ['sombra', `M134 18C140 44 145 74 145 106C145 132 142 152 138 172C134 173 130 174 126 174C134 130 134 80 122 34Z${dos('M62 172C70 175 80 175 88 172L88 192C80 194 71 194 63 192Z')}`],
      ['luz', 'M74 58C64 92 64 122 69 150C77 122 82 92 74 58Z'],
      ['linea', `M65 34C80 37 120 37 135 34${dos('M72 36C70 48 66 58 60 66M96 36C94 48 91 56 93 68')}`],
      ['fina', `${verticales(72, 128, 8, 22, 12)}${dos('M68 175L69 192M74 176L75 193M80 176L81 193M62 168C68 160 72 156 76 154')}`],
    ],
  ],
  shorts: [
    [ // de jean, desflecado
      ['base', FLECOS],
      ...interior('M66 46C80 42 120 42 134 46C120 50 80 50 66 46Z'),
      ['base', silueta('100 49|88 49 76 48 66 46|61 74 52 108 45 144|58 151 77 153 91 151|94 138 97 126 100 112')],
      ['sombra', 'M134 46C139 74 148 108 155 144C148 148 141 150 134 151C136 122 132 88 122 62Z'],
      ['linea', `M65 60C80 63 120 63 135 60${dos('M86 62C85 74 75 83 59 85')}M100 62V112`],
      ['sombra', dos('M73 48.5L77 48.5L77 61L73 61ZM90 49.5L94 49.5L94 62L90 62Z')],
      ['costura', `M107 63C108 84 106 95 101 103${dos('M83 66C81 74 74 79 61 81')}`],
      ['fina', dos('M100 112C92 118 84 120 76 120')],
      ['claro', circulo(100, 56, 2.8)],
    ],
    [ // deportivo
      ...interior('M64 48C80 44 120 44 136 48C120 52 80 52 64 48Z'),
      ['base', silueta('100 51|88 51 74 50 64 48|56 78 44 112 37 142|52 151 76 154 92 150|95 138 97 128 100 114')],
      ['sombra', 'M136 48C144 78 156 112 163 142C156 146 149 149 142 150C140 118 134 88 122 64Z'],
      ['luz', dos('M64 62C56 92 48 118 42 146L49 149C54 120 62 92 71 63Z')],
      ['linea', `M63 63C80 66 120 66 137 63M100 64V114${dos('M96 66C94 78 91 84 93 94')}`],
      ['fina', verticales(70, 130, 7.5, 52, 12)],
      ['costura', dos('M39 135C54 143 76 146 92 143')],
    ],
  ],
  polleras: [
    [ // plisada
      ...interior('M70 34C82 30 118 30 130 34C118 38 82 38 70 34Z'),
      ['base', silueta('100 37|90 37 79 36 70 34|63 80 47 132 30 172|52 184 78 188 100 188')],
      ['sombra', `${dos('M74 48C68 92 58 138 44 178L54 182C66 140 74 94 79 49ZM85 49C82 94 76 142 68 185L78 187C84 142 88 96 90 50Z')}M98 50C98 96 97 142 95 188L105 188C103 142 102 96 102 50Z`],
      ['sombra', 'M69 46C82 50 118 50 131 46L130 34C118 38 82 38 70 34Z'],
      ['linea', `M69 46C82 50 118 50 131 46${dos('M79 49C74 94 66 140 54 182M90 50C88 96 84 142 78 187M102 50C102 96 103 142 105 188')}`],
    ],
    [ // tubo con tajo
      ...interior('M70 30C82 26 118 26 130 30C118 34 82 34 70 30Z'),
      ['base', silueta('100 33|90 33 79 32 70 30|60 56 56 82 59 114|61 142 63 164 64 186|76 190 88 191 100 191')],
      ['sombra', 'M130 30C140 56 144 82 141 114C139 142 137 164 136 186C133 187 130 188 127 189C134 140 132 88 122 46Z'],
      ['luz', 'M78 52C66 80 66 106 70 134C77 108 84 82 78 52Z'],
      ['hueco', 'M118 190C120 172 119 158 114 144C124 156 128 172 127 189Z'],
      ['linea', `M69 43C82 47 118 47 131 43${dos('M86 46L84 68')}`],
      ['costura', 'M63 178C76 182 92 183 117 182'],
    ],
  ],
  vestidos: [
    [ // con lazo en la cintura
      ...interior('M78 16C84 24 116 24 122 16C119 34 111 42 100 42C89 42 81 34 78 16Z'),
      ['base', silueta('100 42|89 42 81 34 78 16|67 17|69 36 66 52 57 63|62 72 66 80 67 90|60 126 46 162 32 190|54 201 78 203 100 203')],
      ['sombra', 'M143 63C138 72 134 80 133 90C140 126 154 162 168 190C160 194 150 197 140 199C134 160 126 124 120 92C128 84 136 74 143 63Z'],
      ['luz', 'M83 102C74 138 64 166 54 190C71 170 86 138 83 102Z'],
      ['linea', dos('M73 18C76 38 86 49 100 49M84 103C80 138 74 170 66 199M95 104C94 140 92 172 89 202')],
      ['sombra', 'M67 87C82 91 118 91 133 87L134 98C118 102 82 102 66 98Z'],
      ['base', LAZO],
      ['linea', LAZO],
      ['costura', dos('M36 184C56 194 78 196 100 196')],
    ],
    [ // slip, de breteles y satén
      ['base', dos('M79 8L82 8L80 50L76 50Z')],
      ['base', silueta('100 66|91 63 84 52 77 44|71 52 65 60 58 68|63 82 66 92 66 104|62 136 54 166 48 194|66 202 84 203 100 203')],
      ['sombra', 'M142 68C137 82 134 92 134 104C138 136 146 166 152 194C145 197 138 199 131 200C130 160 124 130 122 104C128 92 136 80 142 68Z'],
      ['luz', 'M80 112C76 140 70 168 66 196C72 198 77 199 81 200C84 168 84 138 80 112ZM108 116C107 144 108 172 110 200L117 200C116 170 113 142 108 116Z'],
      ['fina', dos('M80 58C86 74 92 78 100 79M72 66C80 88 90 93 100 94M67 100C78 108 88 110 100 110')],
      ['costura', dos('M50 188C66 195 84 196 100 196')],
    ],
    [ // largo, con tajo lateral
      ...interior('M78 12C84 20 116 20 122 12C119 30 111 38 100 38C89 38 81 30 78 12Z'),
      ['base', silueta('100 38|89 38 81 30 78 12|67 13|69 32 66 46 58 56|63 66 67 74 68 84|63 116 53 160 46 202|62 207 82 208 100 208')],
      ['sombra', 'M142 56C137 66 133 74 132 84C137 116 147 160 154 202C146 205 138 206 130 207C130 160 126 118 120 86C128 78 136 68 142 56Z'],
      ['luz', 'M80 94C74 130 66 166 58 198C72 168 84 130 80 94Z'],
      ['hueco', 'M132 207C134 182 131 158 124 136C138 156 146 180 148 204C143 205 138 206 132 207Z'],
      ['linea', dos('M73 14C76 34 86 45 100 45M68 84C80 88 90 89 100 89')],
      ['fina', dos('M86 96C83 130 78 166 72 200M95 96C94 130 93 166 91 204')],
      ['costura', 'M47 196C70 202 108 203 132 201'],
    ],
  ],
  conjuntos: [
    [ // top corto y pollera
      ...interior('M79 16C86 12 114 12 121 16C119 27 111 33 100 33C89 33 81 27 79 16Z'),
      ['base', silueta('100 33|89 33 81 27 79 16|67 19 57 23 49 28|38 38 32 52 27 69|35 74 43 76 51 77|54 69 57 63 61 58|62 72 62 84 62 95|74 98 88 99 100 99')],
      ['sombra', 'M139 58C138 72 138 84 138 95C132 96 126 97 120 98C130 84 134 70 139 58Z'],
      ['linea', dos('M73 18C75 34 86 40 100 40M51 28C50 40 55 50 61 58')],
      ['costura', `M62 89C76 92 124 92 138 89${dos('M29 63C37 68 45 70 53 71')}`],
      ['base', silueta('100 109|90 109 78 108 70 106|66 136 54 166 45 190|62 199 82 201 100 201')],
      ['sombra', `M70 106C80 109 120 109 130 106L132 117C120 120 80 120 68 117Z${dos('M84 119C80 148 73 174 64 197L74 199C82 174 88 148 90 120Z')}`],
      ['linea', `M68 117C80 120 120 120 132 117${dos('M90 120C88 148 82 174 74 199')}`],
    ],
    [ // buzo corto y jogger
      ...interior('M78 15C85 11 115 11 122 15C120 26 112 31 100 31C88 31 80 26 78 15Z'),
      ['base', silueta('100 31|88 31 80 26 78 15|66 18 56 22 48 28|36 42 28 80 23 114|30 118 38 119 45 118|50 94 54 78 60 63|60 74 60 86 61 95|74 98 88 99 100 99')],
      ['sombra', `M61 85C76 88 124 88 139 85L139 95C124 99 76 99 61 95Z${dos('M24 105C31 109 39 110 47 109L45 118C38 119 30 118 23 114Z')}`],
      ['linea', dos('M72 17C74 33 86 39 100 39M50 28C50 42 55 54 60 63')],
      ['base', silueta('100 109|90 109 78 108 70 106|65 126 63 144 65 160|66 170 68 178 69 186|69 200|76 202 83 202 90 200|90 186|92 168 95 152 100 140')],
      ['sombra', `M70 106C80 109 120 109 130 106L132 116C120 119 80 119 68 116Z${dos('M69 186C76 188 84 188 90 186L90 200C83 202 76 202 69 200Z')}`],
      ['linea', dos('M96 118C94 126 92 130 94 138')],
      ['fina', dos('M72 118C71 126 69 130 66 134')],
    ],
    [ // top y pantalón
      ...interior('M79 14C86 22 114 22 121 14C118 28 111 34 100 34C89 34 82 28 79 14Z'),
      ['base', silueta('100 34|89 34 82 28 79 14|69 15|70 32 67 44 59 53|62 66 62 78 62 91|74 94 88 95 100 95')],
      ['sombra', 'M141 53C138 66 138 78 138 91C132 92 126 93 120 94C130 80 134 66 141 53Z'],
      ['linea', dos('M74 15C77 32 87 41 100 41')],
      ['costura', 'M62 85C76 88 124 88 138 85'],
      ['base', silueta('100 105|90 105 78 104 70 102|64 126 57 162 53 199|64 203 79 204 91 202|94 174 96 156 100 144')],
      ['sombra', 'M70 102C80 105 120 105 130 102L132 112C120 115 80 115 68 112ZM132 112C137 140 143 170 147 199C141 201 135 202 129 203C130 170 128 140 122 114Z'],
      ['linea', 'M68 112C80 115 120 115 132 112M100 114V144'],
      ['fina', dos('M82 116C80 144 75 174 71 202')],
    ],
  ],
  abanicos: [
    abanico(11, false), // de tela, con varillas
    abanico(9, true), // de encaje
  ],
  accesorios: [
    [ // riñonera
      ['base', RINONERA_CINTO],
      ['sombra', RINONERA_CINTO],
      ['base', silueta('100 86|78 86 58 88 45 94|36 98 35 112 39 126|46 152 72 162 100 162')],
      ['sombra', 'M155 94C164 98 165 112 161 126C154 152 128 162 100 162C130 152 146 124 145 91Z'],
      ['base', 'M87 38H113V54H87Z'],
      ['hueco', 'M87 38H113V54H87Z'],
      ['linea', 'M41 103C50 107 70 109 100 109C130 109 150 107 159 103M58 120C72 126 128 126 142 120C140 140 124 150 100 150C76 150 60 140 58 120Z'],
      ['costura', 'M62 126C78 131 122 131 138 126'],
      ['claro', 'M124 105.5H141V110.5H124ZM92 43H108V49H92Z'],
    ],
    [ // gorro con pompón
      ['base', circulo(100, 34, 17)],
      ['base', silueta('100 48|66 48 46 86 46 136|62 140 82 142 100 142')],
      ['fina', dos('M91 49C78 72 72 104 72 141M83 52C65 76 58 106 58 139M97 48C89 78 87 108 87 142')],
      ['sombra', 'M154 136C154 86 134 48 100 48C122 62 134 96 134 140Z'],
      ['base', silueta('100 134|78 134 56 132 42 128|40 142 40 156 42 168|60 173 80 174 100 174')],
      ['fina', verticales(52, 148, 8, 134, 37)],
      ['sombra', 'M158 128C160 142 160 156 158 168C148 171 138 172 128 173V133C140 132 150 131 158 128Z'],
    ],
    [ // bolso
      ['base', 'M66 86C66 22 134 22 134 86H125C125 34 75 34 75 86Z'],
      ['base', 'M44 78H156L166 184C166 190 162 193 157 193H43C38 193 34 190 34 184Z'],
      ['sombra', 'M156 78L166 184C166 190 162 193 157 193H122C142 160 148 120 144 78Z'],
      ['luz', 'M44 78H156L157 90H43Z'],
      ['linea', 'M43 90H157M64 78V104H77V78M123 78V104H136V78'],
      ['costura', 'M40 182H160'],
      ['claro', circulo(70.5, 98, 2.4) + circulo(129.5, 98, 2.4)],
    ],
    [ // etiqueta: para un accesorio que no se reconoce por el nombre
      ['hueco', 'M100 66C84 40 92 12 114 12C136 12 130 42 100 66C126 42 132 15 114 15C95 15 88 40 100 66Z'],
      ['base', silueta('100 44|94 44 90 46 87 49|66 72|62 76 61 80 61 84|61 182|61 189 65 192 71 192|100 192')],
      ['sombra', 'M113 49L134 72C138 76 139 80 139 84V182C139 189 135 192 129 192H112C124 150 124 96 113 49Z'],
      ['hueco', circulo(100, 66, 5.5)],
      ['claro', 'M100 104C102 119 106 123 121 125C106 127 102 131 100 146C98 131 94 127 79 125C94 123 98 119 100 104Z'],
      ['costura', 'M72 168H128M72 178H110'],
    ],
  ],
};

// Palabras del nombre que dicen cuál de los dibujos de la categoría corresponde.
const POR_NOMBRE = {
  remeras: [[/oversize|boxy|amplia/, 2], [/escote|cuello v\b/, 1], [/basica|cuello redondo/, 0]],
  tops: [[/halter/, 1], [/morley|musculosa/, 0]],
  bodys: [[/manga larga/, 0], [/bretel|tirita|sin mangas/, 1]],
  buzos: [[/canguro|capucha|hoodie/, 0], [/cuello redondo|corderito/, 1]],
  camperas: [[/jean|denim/, 1], [/rompeviento|cierre/, 0]],
  jeans: [[/wide|ancho|palazzo/, 2], [/oxford/, 1], [/mom|recto|chupin/, 0]],
  pantalones: [[/jogger|jogging/, 1], [/sastrero|vestir/, 0]],
  shorts: [[/deportivo|running/, 1], [/jean|mom|denim/, 0]],
  polleras: [[/plisada|tableada/, 0], [/tubo|lapiz|tajo/, 1]],
  vestidos: [[/slip|bretel|tirita|saten/, 1], [/lino|largo|tajo/, 2], [/lazo|cinturon/, 0]],
  conjuntos: [[/pollera/, 0], [/buzo|jogger|jogging/, 1], [/hilo|lino|pantalon/, 2]],
  abanicos: [[/encaje/, 1], [/madera|tela/, 0]],
  accesorios: [[/rinonera/, 0], [/gorro/, 1], [/bolso|cartera|tote/, 2]],
};
const sinTildes = (texto) => texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

// Primero se busca por el nombre ("Riñonera de ecocuero"). Si no dice nada, los dibujos de la categoría se alternan según
// el id: la misma prenda siempre usa el mismo. Un accesorio sin reconocer lleva la etiqueta, para no mostrar otra cosa.
export function ilustracionDe(categoria, semilla = '', nombre = '') {
  const opciones = ILUSTRACIONES[categoria] ?? ILUSTRACIONES.remeras;
  const texto = sinTildes(nombre);
  const regla = POR_NOMBRE[categoria]?.find(([palabras]) => palabras.test(texto));
  if (regla) return opciones[regla[1]];
  if (categoria === 'accesorios') return opciones.at(-1);
  let n = 0;
  for (const letra of String(semilla)) n = (n * 31 + letra.charCodeAt(0)) % 1000003;
  return opciones[n % opciones.length];
}

// Sobre un color oscuro las costuras se dibujan claras, para que se vean.
export function esTonoOscuro(tono) {
  const hex = /^#([0-9a-f]{6})$/i.exec(tono);
  if (!hex) return false; // los colores no reconocidos se generan claros (dominio.colorDeMuestra)
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex[1].slice(i, i + 2), 16) / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < 0.35;
}
