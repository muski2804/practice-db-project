
require('dotenv').config();

const express = require('express');
const path = require('path');
const cors = require('cors');

const connectDB = require('./config/db');
const Product = require('./models/productModel');
const Chunk = require('./models/chunk');

const {
  syncProductToRag,
  isProductIndexFresh,
} = require('./services/productRagService');

// ========================================
// LOAD MIDDLEWARE / ROUTES
// ========================================

function loadMiddleware(modulePath, label, { optional = false } = {}) {
  try {
    const mod = require(modulePath);
    const handler = mod && mod.router ? mod.router : mod;

    if (typeof handler !== 'function') {
      throw new TypeError(
        `Invalid export in ${label} (${modulePath}): expected a function/Router, got ${typeof handler}`
      );
    }

    return handler;
  } catch (err) {
    if (optional) {
      console.warn(
        `[WARN] Optional route ${label} not loaded: ${err.message}`
      );

      const fallbackRouter = express.Router();

      fallbackRouter.use((req, res) => {
        res.status(503).json({
          error: `${label} route is not available yet.`,
        });
      });

      return fallbackRouter;
    }

    throw err;
  }
}

// Import all routes

const webhookRoutes = loadMiddleware(
  './routes/webhookRoutes',
  'webhookRoutes'
);

const paymentRoutes = loadMiddleware(
  './routes/paymentRoutes',
  'paymentRoutes'
);

const productRoutes = loadMiddleware(
  './routes/productRoutes',
  'productRoutes'
);

const userRoutes = loadMiddleware(
  './routes/userRoutes',
  'userRoutes'
);

const taskRoutes = loadMiddleware(
  './routes/taskRoutes',
  'taskRoutes'
);

const authRoutes = loadMiddleware(
  './routes/authRoutes',
  'authRoutes'
);

const adminRoutes = loadMiddleware(
  './routes/adminRoutes',
  'adminRoutes'
);

const orderRoutes = loadMiddleware(
  './routes/orderRoutes',
  'orderRoutes'
);

const categoryRouter = loadMiddleware(
  './routes/categoryRoutes',
  'categoryRoutes'
);

const ragRoutes = loadMiddleware(
  './routes/ragRoutes',
  'ragRoutes'
);

const complaintRoutes = loadMiddleware(
  './routes/complaintRoutes',
  'complaintRoutes',
  { optional: true }
);

// ========================================
// EXPRESS APP
// ========================================

const app = express();

// ========================================
// CORS CONFIGURATION
// ========================================

// Read frontend URLs from environment variables

const envOrigins = [
  process.env.FRONTEND_URL,
  process.env.CLIENT_URL,
]
  .filter(Boolean)
  .flatMap((value) => value.split(','))
  .map((origin) => origin.trim().replace(/\/+$/, ''))
  .filter(Boolean);

// Allowed frontend domains

const allowedOrigins = new Set([
  'http://localhost:5173',
  'http://127.0.0.1:5173',

  // Current deployed frontend
  'https://practice-db-project-my-react-nv7gjesad-mern-237f.vercel.app',

  // Previous frontend deployments
  'https://practice-db-project-my-react-kggn74rpm-mern-237f.vercel.app',
  'https://practice-db-project-my-react-app.vercel.app',

  ...envOrigins,
]);

// Allow preview deployments belonging to frontend project

const vercelPreviewPattern =
  /^https:\/\/practice-db-project-my-react-[a-z0-9-]+\.vercel\.app$/i;

const corsOptions = {
  origin: (origin, callback) => {
    // Allow requests without Origin header
    if (!origin) {
      return callback(null, true);
    }

    const normalizedOrigin = origin.trim().replace(/\/+$/, '');

    const isAllowed =
      allowedOrigins.has(normalizedOrigin) ||
      vercelPreviewPattern.test(normalizedOrigin);

    if (isAllowed) {
      console.log('[CORS SUCCESS] Allowed origin:', normalizedOrigin);
      return callback(null, true);
    }

    console.error('[CORS ERROR] Blocked origin:', normalizedOrigin);

    return callback(null, false);
  },

  credentials: true,

  methods: [
    'GET',
    'POST',
    'PUT',
    'PATCH',
    'DELETE',
    'OPTIONS',
  ],

  allowedHeaders: [
    'Content-Type',
    'Authorization',
  ],

  optionsSuccessStatus: 204,
};

// Apply CORS before API routes

app.use(cors(corsOptions));

// Handle preflight OPTIONS requests

app.options(/.*/, cors(corsOptions));

// ========================================
// WEBHOOK ROUTES
// ========================================

// Keep Stripe webhook before express.json()

app.use('/api/webhooks', webhookRoutes);

// ========================================
// BODY PARSERS
// ========================================

app.use(express.json());

app.use(
  express.urlencoded({
    extended: true,
  })
);

// ========================================
// STATIC UPLOADS
// ========================================

app.use(
  '/uploads',
  express.static(path.join(__dirname, '../uploads'))
);

app.use(
  '/uploads',
  express.static(path.join(__dirname, 'uploads'))
);

// ========================================
// API ROUTES
// ========================================

app.use('/api/rag', ragRoutes);

app.use('/api/users', userRoutes);

app.use('/api/products', productRoutes);

app.use('/api/tasks', taskRoutes);

app.use('/api/auth', authRoutes);

app.use('/api/admin', adminRoutes);

app.use('/api/orders', orderRoutes);

app.use('/api/categories', categoryRouter);

app.use('/api/payments', paymentRoutes);

app.use('/api/complaints', complaintRoutes);

// ========================================
// HEALTH CHECK
// ========================================

app.get('/api/health', (req, res) => {
  res.status(200).json({
    status: 'ok',
    message: 'NovaChic API is running successfully',
    timestamp: new Date(),
  });
});

// ========================================
// 404 HANDLER
// ========================================

app.use((req, res) => {
  res.status(404).json({
    error: `Route not found: ${req.method} ${req.originalUrl}`,
  });
});

// ========================================
// ERROR HANDLER
// ========================================

app.use((err, req, res, next) => {
  console.error('[SERVER ERROR]:', err);

  res.status(err.status || 500).json({
    error: err.message || 'Internal server error',
  });
});

// ========================================
// RAG PRODUCT INDEX WARM-UP
// ========================================

const warmUpProductRagIndex = async () => {
  if (typeof syncProductToRag !== 'function') {
    return;
  }

  try {
    await Chunk.syncIndexes();
  } catch (error) {
    console.error(
      'RAG chunk index sync failed:',
      error.message
    );
  }

  try {
    const products = await Product.find({
      isDeleted: { $ne: true },
    }).lean();

    let synced = 0;

    for (const product of products) {
      if (await isProductIndexFresh(product)) {
        continue;
      }

      try {
        await syncProductToRag(product);
        synced++;
      } catch (error) {
        console.error(
          `RAG sync failed for product ${product._id}:`,
          error.message
        );
      }
    }

    console.log(
      `RAG index: ${synced} product(s) re-indexed, ${
        products.length - synced
      } already up to date`
    );

  } catch (error) {
    console.error(
      'RAG startup warm-up skipped/failed:',
      error.message
    );
  }
};

// ========================================
// PROCESS ERROR HANDLERS
// ========================================

process.on('unhandledRejection', (reason) => {
  console.error('[Unhandled Rejection]', reason);
});

process.on('uncaughtException', (err) => {
  console.error('[Uncaught Exception]', err);
});

// ========================================
// START SERVER
// ========================================

const PORT = process.env.PORT || 5000;

const startServer = async () => {
  try {
    await connectDB();

    await warmUpProductRagIndex();

    app.listen(PORT, () => {
      console.log('================================');
      console.log('NovaChic Backend Started');
      console.log(`Server: http://localhost:${PORT}`);
      console.log('Frontend: http://localhost:5173');
      console.log('CORS: Credentials enabled');
      console.log('MongoDB: Connected');
      console.log('================================');
    });

  } catch (error) {
    console.error(
      'Failed to start server:',
      error.message
    );

    process.exit(1);
  }
};

// Vercel handles server startup in deployment

if (!process.env.VERCEL) {
  startServer();
}

module.exports = app;
