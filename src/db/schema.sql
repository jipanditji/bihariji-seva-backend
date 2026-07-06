-- ============================================================
-- Bihariji Peraashrit — Seva Booking & Payment schema
-- PostgreSQL 14+
-- ============================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ── Customers ─────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS customers (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name            VARCHAR(150) NOT NULL,
    phone           VARCHAR(20)  NOT NULL,
    email           VARCHAR(150),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (phone)
);

-- ── Seva packages (catalog) ───────────────────────────────
CREATE TABLE IF NOT EXISTS seva_packages (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code            VARCHAR(50) NOT NULL UNIQUE,
    name            VARCHAR(150) NOT NULL,
    description     TEXT,
    price_paise     INTEGER NOT NULL CHECK (price_paise > 0),
    is_active       BOOLEAN NOT NULL DEFAULT true,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ── Bookings ──────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS bookings (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    booking_ref         VARCHAR(20) NOT NULL UNIQUE,      -- human-facing unique booking ID, e.g. BJP-8F3K2Q
    customer_id         UUID NOT NULL REFERENCES customers(id) ON DELETE RESTRICT,
    seva_package_id     UUID NOT NULL REFERENCES seva_packages(id) ON DELETE RESTRICT,
    status              VARCHAR(20) NOT NULL DEFAULT 'pending_payment'
                         CHECK (status IN ('pending_payment','confirmed','failed','cancelled','refunded')),
    amount_paise        INTEGER NOT NULL,
    delivery_name       VARCHAR(150),
    delivery_address    TEXT,
    delivery_city       VARCHAR(100),
    delivery_state      VARCHAR(100),
    delivery_pincode    VARCHAR(10),
    delivery_phone      VARCHAR(20),
    notes               TEXT,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_bookings_status ON bookings(status);
CREATE INDEX IF NOT EXISTS idx_bookings_customer ON bookings(customer_id);
CREATE INDEX IF NOT EXISTS idx_bookings_created_at ON bookings(created_at);

-- ── Sankalp details (one-to-one with booking) ────────────
CREATE TABLE IF NOT EXISTS sankalp_details (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    booking_id      UUID NOT NULL UNIQUE REFERENCES bookings(id) ON DELETE CASCADE,
    devotee_name    VARCHAR(150) NOT NULL,
    gotra           VARCHAR(100),
    wish            TEXT,                -- sankalp / manokamna
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ── Payments (append-only ledger; a booking may have several attempts) ──
CREATE TABLE IF NOT EXISTS payments (
    id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    booking_id              UUID NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
    gateway                 VARCHAR(20) NOT NULL CHECK (gateway IN ('razorpay','stripe')),
    gateway_order_id        VARCHAR(100) NOT NULL,
    gateway_payment_id      VARCHAR(100),
    gateway_signature       VARCHAR(255),
    amount_paise            INTEGER NOT NULL,
    currency                VARCHAR(10) NOT NULL DEFAULT 'INR',
    status                  VARCHAR(20) NOT NULL DEFAULT 'created'
                             CHECK (status IN ('created','authorized','captured','failed','refunded')),
    webhook_verified        BOOLEAN NOT NULL DEFAULT false,
    raw_webhook_payload     JSONB,
    created_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (gateway, gateway_order_id)
);

CREATE INDEX IF NOT EXISTS idx_payments_booking ON payments(booking_id);
CREATE INDEX IF NOT EXISTS idx_payments_status ON payments(status);

-- ── Receipts ──────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS receipts (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    booking_id      UUID NOT NULL UNIQUE REFERENCES bookings(id) ON DELETE CASCADE,
    file_path       VARCHAR(255) NOT NULL,
    generated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ── Admin users (kept separate from customers) ───────────
CREATE TABLE IF NOT EXISTS admin_users (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email           VARCHAR(150) NOT NULL UNIQUE,
    password_hash   VARCHAR(255) NOT NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ── updated_at auto-touch trigger ─────────────────────────
CREATE OR REPLACE FUNCTION touch_updated_at() RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_bookings_touch ON bookings;
CREATE TRIGGER trg_bookings_touch BEFORE UPDATE ON bookings
  FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

DROP TRIGGER IF EXISTS trg_payments_touch ON payments;
CREATE TRIGGER trg_payments_touch BEFORE UPDATE ON payments
  FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

-- ── Seed a starter catalog (safe to re-run) ──────────────
INSERT INTO seva_packages (code, name, description, price_paise)
VALUES
  ('SEVA-BASIC',   'Basic Seva',   'Sankalp puja with prasad by post', 50100),
  ('SEVA-VISHESH', 'Vishesh Seva', 'Extended puja with Bihariji vastra and prasad', 150100),
  ('SEVA-MAHA',    'Maha Seva',    'Full-day seva with personalised sankalp reading', 500100)
ON CONFLICT (code) DO NOTHING;
