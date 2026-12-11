// Sugerencia para emails mal tipeados: "pepito@gmail.cm" → "pepito@gmail.com". No bloquea, porque gmail.cm
// tiene un formato válido (.cm es Camerún). El formato lo valida el servidor.

const FRECUENTES = [
  'gmail.com', 'hotmail.com', 'outlook.com', 'yahoo.com', 'icloud.com',
  'hotmail.com.ar', 'outlook.com.ar', 'yahoo.com.ar', 'hotmail.es', 'outlook.es', 'yahoo.es',
];
// Proveedores reales que se parecen a uno frecuente: no son un error.
const PARECIDOS_REALES = ['mail.com', 'email.com', 'ymail.com', 'hotmail.com.br', 'outlook.com.br', 'yahoo.com.br'];

// aUnError dice si de a se llega a b cambiando, agregando, sacando o intercambiando una sola letra.
function aUnError(a, b) {
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  const restoA = a.slice(i), restoB = b.slice(i);
  return restoA.slice(1) === restoB.slice(1)
    || restoA === restoB.slice(1)
    || restoA.slice(1) === restoB
    || (restoA[0] === restoB[1] && restoA[1] === restoB[0] && restoA.slice(2) === restoB.slice(2));
}

// sugerirEmail devuelve el email corregido, o null si no hay nada para sugerir.
export function sugerirEmail(email) {
  const limpio = email.trim();
  const arroba = limpio.lastIndexOf('@');
  if (arroba < 1) return null;
  const dominio = limpio.slice(arroba + 1).toLowerCase();
  if (FRECUENTES.includes(dominio) || PARECIDOS_REALES.includes(dominio)) return null;
  // Incompleto ("gmail", "gmail.c") o a un error de tipeo.
  const sugerido = FRECUENTES.find((f) => (dominio.length >= 5 && f.startsWith(dominio)) || aUnError(dominio, f));
  return sugerido ? limpio.slice(0, arroba + 1) + sugerido : null;
}
