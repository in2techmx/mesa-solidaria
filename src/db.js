import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_DB_PATH = path.join(__dirname, '..', 'data', 'mesa_solidaria.sqlite');

/**
 * Inicializa la base de datos SQLite y crea las tablas si no existen.
 * @param {string} [dbPath] Ruta al archivo SQLite (por defecto data/mesa_solidaria.sqlite o :memory: para tests)
 * @returns {DatabaseSync}
 */
export function initDatabase(dbPath = DEFAULT_DB_PATH) {
  const db = new DatabaseSync(dbPath);

  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS meals (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      restaurant_name TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      list_price_cents INTEGER NOT NULL CHECK (list_price_cents > 0),
      solidarity_price_cents INTEGER NOT NULL CHECK (solidarity_price_cents > 0 AND solidarity_price_cents < list_price_cents),
      quantity_available INTEGER NOT NULL CHECK (quantity_available >= 0),
      pickup_address TEXT NOT NULL,
      pickup_schedule TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS vouchers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      folio TEXT NOT NULL UNIQUE,
      meal_id INTEGER NOT NULL,
      donor_name TEXT NOT NULL,
      amount_paid_cents INTEGER NOT NULL,
      payment_mode TEXT NOT NULL CHECK (payment_mode IN ('stripe', 'sandbox_local')),
      payment_reference TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'REDEEMED', 'CANCELLED')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      redeemed_at TEXT,
      FOREIGN KEY (meal_id) REFERENCES meals(id)
    );
  `);

  return db;
}
