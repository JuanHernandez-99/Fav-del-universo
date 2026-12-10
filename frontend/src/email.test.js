import { describe, expect, it } from 'vitest';
import { sugerirEmail } from './email.js';

describe('sugerencia de email', () => {
  it.each([
    ['pepito1@gmail.cm', 'pepito1@gmail.com'],
    ['pepito1@gmail.con', 'pepito1@gmail.com'],
    ['pepito1@gmial.com', 'pepito1@gmail.com'],
    ['pepito1@gmal.com', 'pepito1@gmail.com'],
    ['pepito1@gmaill.com', 'pepito1@gmail.com'],
    ['pepito1@gmail', 'pepito1@gmail.com'],
    ['pepito1@gmail.c', 'pepito1@gmail.com'],
    ['ana@hotmal.com', 'ana@hotmail.com'],
    ['ana@yahoo.com.a', 'ana@yahoo.com.ar'],
    [' Ana@GMAIL.CM ', 'Ana@gmail.com'],
  ])('%s → %s', (email, sugerido) => expect(sugerirEmail(email)).toBe(sugerido));

  it.each(['pepito1@gmail.com', 'ana@hotmail.com.ar', 'ana@ucc.edu.ar', 'ana@example.com', 'admin@fav.example',
    'ana@mail.com', 'ana@ymail.com', 'ana@yahoo.com.br', 'ana', 'ana@', '@gmail.cm', ''])(
    'no sugiere nada para "%s"', (email) => expect(sugerirEmail(email)).toBeNull());
});
