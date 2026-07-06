const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const rateLimit = require('express-rate-limit');

const env = require('./config/env');
const { checkConnection } = require('./config/db');
const logger = require('./utils/logger');
const { errorHandler } = require('./middleware/errorHandler');
const paymentController = require('./controllers/payment.controller');

const bookingRoutes = require('./routes/booking.routes');
const paymentRoutes = require('./routes/payment.routes');
const adminRoutes = require('./routes/admin.routes');

const app = express();

// Trust only the immediate reverse proxy (nginx) for correct client IPs behind it.
app.set('trust proxy', 1);

app.use(helmet());
app.use(
  cors({
    origin: env.corsOrigin,
    methods: ['GET', 'POST'],
  }),
);
app.use(morgan(env.nodeEnv === 'production' ? 'combined' : 'dev'));

// ── Rate limiting ────────────────────────────────────────
// Generous limits for browsing, tight limits on the endpoints that create
// orders / hit the payment gateway, to blunt scripted abuse.
const generalLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 300 });
const paymentLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 30 });
app.use(generalLimiter);

// ── Razorpay webhook ─────────────────────────────────────
// MUST be mounted with express.raw() BEFORE express.json(), because signature
// verification needs the exact raw bytes Razorpay signed — not a re-serialized
// JSON object, which can differ in whitespace/key order and break the HMAC check.
app.post(
  '/api/payments/webhook/razorpay',
  express.raw({ type: 'application/json', limit: '1mb' }),
  paymentController.razorpayWebhook,
);

// ── JSON body parsing for everything else ───────────────
app.use(express.json({ limit: '200kb' }));

app.get('/health', (req, res) => res.json({ status: 'ok' }));

app.use('/api/bookings', bookingRoutes);
app.use('/api/payments', paymentLimiter, paymentRoutes);
app.use('/api/admin', adminRoutes);

app.use((req, res) => res.status(404).json({ error: 'Not found' }));
app.use(errorHandler);

app.listen(env.port, () => {
  logger.info(`Bihariji Peraashrit backend listening on port ${env.port} (${env.nodeEnv})`);
  checkConnection();
});
