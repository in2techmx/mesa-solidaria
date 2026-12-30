import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import helmet from 'helmet';
import QRCode from 'qrcode';
import Stripe from 'stripe';
import { initDatabase } from './db.js';
import { validateCreateMealDTO, validateCheckoutDTO } from './contracts.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export function createApp({ dbPath } = {}) {
  const dataDir = path.join(__dirname, '..', 'data');
  if (!dbPath && !fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }

  const db = initDatabase(dbPath);
  const stripeKey = process.env.STRIPE_SECRET_KEY?.trim();
  const stripe = stripeKey ? new Stripe(stripeKey) : null;
  const baseUrl = process.env.BASE_URL || 'http://localhost:3000';

  const app = express();
  app.use(
    helmet({
      contentSecurityPolicy: false,
    })
  );
  app.use(express.json());
  app.use(express.static(path.join(__dirname, '..', 'public')));

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      payment_mode: stripe ? 'stripe' : 'sandbox_local',
      timestamp: new Date().toISOString(),
    });
  });

  // Listar comidas solidarias
  app.get('/api/meals', (_req, res) => {
    const meals = db
      .prepare(
        `SELECT id, restaurant_name, title, description, list_price_cents, solidarity_price_cents,
                quantity_available, pickup_address, pickup_schedule, created_at
         FROM meals
         ORDER BY quantity_available DESC, id DESC`
      )
      .all();
    res.json({ meals });
  });

  // Publicar nueva comida solidaria (Restaurantes / Comercios)
  app.post('/api/meals', (req, res) => {
    const validation = validateCreateMealDTO(req.body);
    if (!validation.valid) {
      return res.status(400).json({ error: 'Datos inválidos', details: validation.errors });
    }

    const d = validation.data;
    const stmt = db.prepare(`
      INSERT INTO meals (
        restaurant_name, title, description,
        list_price_cents, solidarity_price_cents, quantity_available,
        pickup_address, pickup_schedule
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const info = stmt.run(
      d.restaurant_name,
      d.title,
      d.description,
      d.list_price_cents,
      d.solidarity_price_cents,
      d.quantity_available,
      d.pickup_address,
      d.pickup_schedule
    );

    const created = db.prepare('SELECT * FROM meals WHERE id = ?').get(info.lastInsertRowid);
    return res.status(201).json({ meal: created });
  });

  // Procesar donación / pago y emitir folio + QR anónimo
  app.post('/api/donations/checkout', async (req, res) => {
    const validation = validateCheckoutDTO(req.body);
    if (!validation.valid) {
      return res.status(400).json({ error: 'Datos inválidos', details: validation.errors });
    }

    const { meal_id, donor_name } = validation.data;
    const meal = db.prepare('SELECT * FROM meals WHERE id = ?').get(meal_id);
    if (!meal) {
      return res.status(404).json({ error: 'Comida no encontrada.' });
    }
    if (meal.quantity_available <= 0) {
      return res.status(409).json({ error: 'Ya no hay porciones disponibles para esta comida.' });
    }

    // Descuento atómico de inventario
    const updateResult = db
      .prepare(
        'UPDATE meals SET quantity_available = quantity_available - 1 WHERE id = ? AND quantity_available > 0'
      )
      .run(meal_id);

    if (updateResult.changes === 0) {
      return res.status(409).json({ error: 'Inventario agotado concurrentemente.' });
    }

    const folio = `MS-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    let paymentMode = 'sandbox_local';
    let paymentReference = `SBX-${crypto.randomUUID()}`;
    let checkoutUrl = null;

    if (stripe) {
      try {
        const session = await stripe.checkout.sessions.create({
          mode: 'payment',
          line_items: [
            {
              price_data: {
                currency: 'mxn',
                product_data: {
                  name: `Comida Solidaria: ${meal.title} (${meal.restaurant_name})`,
                },
                unit_amount: meal.solidarity_price_cents,
              },
              quantity: 1,
            },
          ],
          metadata: { folio, meal_id: String(meal_id) },
          success_url: `${baseUrl}/?folio=${folio}&status=paid`,
          cancel_url: `${baseUrl}/?status=cancelled`,
        });
        paymentMode = 'stripe';
        paymentReference = session.id;
        checkoutUrl = session.url;
      } catch (err) {
        // Revertir inventario si falla Stripe
        db.prepare('UPDATE meals SET quantity_available = quantity_available + 1 WHERE id = ?').run(meal_id);
        return res.status(502).json({ error: 'Error al crear sesión de pago en Stripe.', details: err.message });
      }
    }

    db.prepare(`
      INSERT INTO vouchers (folio, meal_id, donor_name, amount_paid_cents, payment_mode, payment_reference, status)
      VALUES (?, ?, ?, ?, ?, ?, 'ACTIVE')
    `).run(folio, meal_id, donor_name, meal.solidarity_price_cents, paymentMode, paymentReference);

    const qrDataUrl = await QRCode.toDataURL(
      JSON.stringify({ folio, meal: meal.title, restaurant: meal.restaurant_name })
    );

    return res.status(201).json({
      voucher: {
        folio,
        meal_id,
        meal_title: meal.title,
        restaurant_name: meal.restaurant_name,
        pickup_address: meal.pickup_address,
        pickup_schedule: meal.pickup_schedule,
        donor_name,
        amount_paid_cents: meal.solidarity_price_cents,
        payment_mode: paymentMode,
        payment_reference: paymentReference,
        status: 'ACTIVE',
      },
      checkout_url: checkoutUrl,
      qr_data_url: qrDataUrl,
    });
  });

  // Consultar cupón por folio
  app.get('/api/vouchers/:folio', async (req, res) => {
    const folio = String(req.params.folio || '').trim().toUpperCase();
    const voucher = db
      .prepare(
        `SELECT v.*, m.title AS meal_title, m.restaurant_name, m.pickup_address, m.pickup_schedule
         FROM vouchers v
         JOIN meals m ON m.id = v.meal_id
         WHERE v.folio = ?`
      )
      .get(folio);

    if (!voucher) {
      return res.status(404).json({ error: 'Folio no encontrado.' });
    }

    const qrDataUrl = await QRCode.toDataURL(
      JSON.stringify({ folio: voucher.folio, meal: voucher.meal_title, restaurant: voucher.restaurant_name })
    );

    return res.json({ voucher, qr_data_url: qrDataUrl });
  });

  // Canjear cupón en el restaurante
  app.post('/api/vouchers/:folio/redeem', (req, res) => {
    const folio = String(req.params.folio || '').trim().toUpperCase();
    const voucher = db.prepare('SELECT * FROM vouchers WHERE folio = ?').get(folio);

    if (!voucher) {
      return res.status(404).json({ error: 'Folio no encontrado.' });
    }
    if (voucher.status === 'REDEEMED') {
      return res.status(409).json({
        error: 'Este folio ya fue canjeado anteriormente.',
        redeemed_at: voucher.redeemed_at,
      });
    }
    if (voucher.status !== 'ACTIVE') {
      return res.status(400).json({ error: `El folio tiene estado ${voucher.status} y no puede canjearse.` });
    }

    db.prepare("UPDATE vouchers SET status = 'REDEEMED', redeemed_at = datetime('now') WHERE folio = ?").run(folio);
    const updated = db.prepare('SELECT * FROM vouchers WHERE folio = ?').get(folio);
    return res.json({ message: 'Comida canjeada exitosamente.', voucher: updated });
  });

  return { app, db };
}

// Arranque directo si se ejecuta como script principal
const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const port = Number(process.env.PORT) || 3000;
  const { app } = createApp();
  app.listen(port, () => {
    console.log(`Mesa Solidaria escuchando en http://localhost:${port}`);
  });
}
