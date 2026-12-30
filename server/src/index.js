require('dotenv').config();

const express = require('express');
const path = require('path');
const cors = require('cors');

const connectDB = require('./config/db');
const Product = require('./models/productModel');
const Chunk = require('./models/chunk');
const { syncProductToRag, isProductIndexFresh } = require('./services/productRagService');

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
      console.warn(`[WARN] Optional route ${label} (${modulePath}) not loaded: ${err.message}`);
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

const webhookRoutes = loadMiddleware('./routes/webhookRoutes', 'webhookRoutes');
const paymentRoutes = loadMiddleware('./routes/paymentRoutes', 'paymentRoutes');
const productRoutes = loadMiddleware('./routes/productRoutes', 'productRoutes');
const userRoutes = loadMiddleware('./routes/userRoutes', 'userRoutes');
const taskRoutes = loadMiddleware('./routes/taskRoutes', 'taskRoutes');
const authRoutes = loadMiddleware('./routes/authRoutes', 'authRoutes');
const adminRoutes = loadMiddleware('./routes/adminRoutes', 'adminRoutes');
const orderRoutes = loadMiddleware('./routes/orderRoutes', 'orderRoutes');
const categoryRouter = loadMiddleware('./routes/categoryRoutes', 'categoryRoutes');
const ragRoutes = loadMiddleware('./routes/ragRoutes', 'ragRoutes');
const complaintRoutes = loadMiddleware('./routes/complaintRoutes', 'complaintRoutes', {
  optional: true,
});

const app = express();

const allowedOrigins = new Set([
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  process.env.FRONTEND_URL,
  process.env.CLIENT_URL,
].filter(Boolean));

const corsOptions = {
  origin(origin, callback) {
    if (!origin || allowedOrigins.has(origin)) {
      return callback(null, true);
    }
    return callback(new Error(`CORS blocked for origin: ${origin}`));
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
};

app.use(cors(corsOptions));

// Webhooks must stay before express.json() if they need raw body parsing
app.use('/api/webhooks', webhookRoutes);

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Static uploads
app.use('/uploads', express.static(path.join(__dirname, '../uploads')));
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// API routes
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

app.get('/api/health', (req, res) => {
  res.status(200).json({
    status: 'ok',
    message: 'NovaChic API is running successfully',
    timestamp: new Date(),
  });
});

// Explicit 404 handler for unknown API routes
app.use((req, res) => {
  res.status(404).json({ error: `Route not found: ${req.method} ${req.originalUrl}` });
});

// Centralized error handler
app.use((err, req, res, next) => {
  console.error(err);
  res.status(err.status || 500).json({
    error: err.message || 'Internal server error',
  });
});

const warmUpProductRagIndex = async () => {
  if (typeof syncProductToRag !== 'function') {
    return;
  }

  try {
    // Older versions declared chunks.docId as unique, which breaks documents
    // that split into several chunks. syncIndexes drops that stale index.
    await Chunk.syncIndexes();
  } catch (error) {
    console.error('RAG chunk index sync failed:', error.message);
  }

  try {
    const products = await Product.find({
      isDeleted: { $ne: true },
    }).lean();

    let synced = 0;
    for (const product of products) {
      // Skip products whose chunks are already up to date so a restart does
      // not re-embed the whole catalog and burn the embedding quota.
      if (await isProductIndexFresh(product)) continue;
      try {
        await syncProductToRag(product);
        synced += 1;
      } catch (error) {
        console.error(`RAG sync failed for product ${product._id}:`, error.message);
      }
    }

    console.log(
      `RAG index: ${synced} product(s) re-indexed, ${products.length - synced} already up to date`
    );
  } catch (error) {
    console.error('RAG startup warm-up skipped/failed:', error.message);
  }
};

process.on('unhandledRejection', (reason) => {
  console.error('[Unhandled Rejection]', reason);
});

process.on('uncaughtException', (err) => {
  console.error('[Uncaught Exception]', err);
});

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
    console.error('Failed to start server:', error.message);
    process.exit(1);
  }
};

startServer();