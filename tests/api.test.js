import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createApp } from '../src/server.js';

function request(server, method, path, body = null) {
  return new Promise((resolve, reject) => {
    const addr = server.address();
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port: addr.port,
        path,
        method,
        headers: body ? { 'Content-Type': 'application/json' } : {},
      },
      (res) => {
        let data = '';
        res.on('data', (chunk) => (data += chunk));
        res.on('end', () => {
          resolve({ status: res.statusCode, body: data ? JSON.parse(data) : null });
        });
      }
    );
    req.on('error', reject);
    if (body) req.write(JSON.stringify(body));
    req.end();
  });
}

test('Flujo completo: publicar comida, donar, generar QR y canjear folio sin doble uso', async () => {
  const { app, db } = createApp({ dbPath: ':memory:' });
  const server = app.listen(0);

  try {
    // 1. Rechazar precio solidario >= precio de lista
    const badMeal = await request(server, 'POST', '/api/meals', {
      restaurant_name: 'Fonda Sol',
      title: 'Comida Corrida',
      description: 'Sopa y guisado del dia',
      list_price_cents: 10000,
      solidarity_price_cents: 10000,
      quantity_available: 2,
      pickup_address: 'Calle 1 #10',
      pickup_schedule: '13:00-16:00',
    });
    assert.equal(badMeal.status, 400);

    // 2. Publicar comida valida
    const created = await request(server, 'POST', '/api/meals', {
      restaurant_name: 'Fonda Sol',
      title: 'Comida Corrida',
      description: 'Sopa y guisado del dia',
      list_price_cents: 12000,
      solidarity_price_cents: 5000,
      quantity_available: 1,
      pickup_address: 'Calle 1 #10',
      pickup_schedule: '13:00-16:00',
    });
    assert.equal(created.status, 201);
    const mealId = created.body.meal.id;

    // 3. Donar y generar folio + QR
    const checkout = await request(server, 'POST', '/api/donations/checkout', {
      meal_id: mealId,
      donor_name: 'Carlos M.',
    });
    assert.equal(checkout.status, 201);
    assert.ok(checkout.body.voucher.folio.startsWith('MS-'));
    assert.ok(checkout.body.qr_data_url.startsWith('data:image/png;base64,'));

    // 4. Verificar que inventario bajo a 0 y no permite otra donacion
    const soldOut = await request(server, 'POST', '/api/donations/checkout', {
      meal_id: mealId,
      donor_name: 'Ana L.',
    });
    assert.equal(soldOut.status, 409);

    // 5. Canjear folio
    const folio = checkout.body.voucher.folio;
    const redeem1 = await request(server, 'POST', `/api/vouchers/${folio}/redeem`);
    assert.equal(redeem1.status, 200);
    assert.equal(redeem1.body.voucher.status, 'REDEEMED');

    // 6. Evitar doble canje
    const redeem2 = await request(server, 'POST', `/api/vouchers/${folio}/redeem`);
    assert.equal(redeem2.status, 409);
  } finally {
    server.close();
    db.close();
  }
});
