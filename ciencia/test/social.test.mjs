import test from 'node:test';
import assert from 'node:assert/strict';
import { crearServidor } from '../server/index.mjs';
import { abrirSocial } from '../server/social.mjs';

test('cuentas y envíos entre usuarios por la API', async (t) => {
  const social = abrirSocial();
  social.anotar([{ id: 'n1', titulo: 'Ejemplo', enlace: 'https://example.org', temas: [] }]);
  const servidor = crearServidor(fetch, social).listen(0);
  t.after(() => servidor.close());
  const base = `http://localhost:${servidor.address().port}/api/`;
  const pedir = (ruta, datos, cookie = '', tipo = 'application/json') =>
    fetch(base + ruta, { method: datos ? 'POST' : 'GET', headers: { cookie, ...(datos && { 'content-type': tipo }) }, body: datos && JSON.stringify(datos) });
  const entrar = async (ruta, nombre, clave = 'clave-larga') => {
    const r = await pedir(ruta, { nombre, clave });
    return { estado: r.status, cookie: r.headers.get('set-cookie')?.split(';')[0] };
  };

  const ana = (await entrar('registro', 'Ana')).cookie;
  const beto = (await entrar('registro', 'beto')).cookie;
  assert.equal((await entrar('registro', 'ana')).estado, 409);
  assert.equal((await entrar('entrar', 'ana', 'otra-clave')).estado, 401);

  assert.equal((await pedir('enviar', { para: '@beto', noticia: 'n1' })).status, 401);
  assert.equal((await pedir('enviar', { para: 'beto', noticia: 'n1' }, ana, 'text/plain')).status, 415);
  assert.equal((await pedir('enviar', { para: 'beto', noticia: 'https://sin-verificar.example' }, ana)).status, 404);
  assert.equal((await pedir('enviar', { para: '@beto', noticia: 'n1' }, ana)).status, 200);

  const { items } = await (await pedir('recibidos', null, beto)).json();
  assert.deepEqual([items[0].id, items[0].enviadoPor], ['n1', 'ana']);
  assert.deepEqual((await (await pedir('recibidos', null, ana)).json()).items, []);

  await pedir('borrar-cuenta', {}, ana);
  assert.deepEqual((await (await pedir('recibidos', null, beto)).json()).items, []);
  assert.equal((await (await pedir('yo', null, ana)).json()).nombre, null);
});
