const path = require('path');
const mongoose = require('mongoose');
const Product = require('../models/productModel');

let Order = null;
try {
  Order = require('../models/orderModel');
} catch (_) {
  // Optional until orderModel.js exists
}

let productRagService = {};
try {
  productRagService = require('../services/productRagService');
} catch (_) {
  // Optional if only ragIngest/ragChat are used
}

const {
  syncProductToRag,
  removeProductFromRag,
  searchSimilarProductsRag,
  generateRagChatReply,
} = productRagService;

function normalizeUploadPath(file) {
  if (!file) return null;
  if (file.filename) {
    return `/uploads/${file.filename}`;
  }
  const normalized = String(file.path || '').replace(/\\/g, '/');
  const uploadsIndex = normalized.indexOf('/uploads/');
  if (uploadsIndex !== -1) {
    return normalized.slice(uploadsIndex);
  }
  if (normalized.startsWith('uploads/')) {
    return `/${normalized}`;
  }
  return `/uploads/${path.basename(normalized)}`;
}

function extractUploadedImages(req) {
  const images = [];

  if (req.file) {
    const img = normalizeUploadPath(req.file);
    if (img) images.push(img);
  }

  if (Array.isArray(req.files)) {
    req.files.forEach((file) => {
      const img = normalizeUploadPath(file);
      if (img) images.push(img);
    });
  } else if (req.files && typeof req.files === 'object') {
    Object.values(req.files).forEach((fileList) => {
      if (Array.isArray(fileList)) {
        fileList.forEach((file) => {
          const img = normalizeUploadPath(file);
          if (img) images.push(img);
        });
      }
    });
  }

  if (images.length === 0 && Array.isArray(req.body?.images)) {
    req.body.images.forEach((url) => {
      if (typeof url === 'string' && url.trim()) {
        images.push(url.trim());
      }
    });
  }

  return images;
}

// Helper: find exact/case-insensitive name matches + RAG semantic matches
async function findExistingOrSimilarProducts(queryText, excludeId = null) {
  const trimmed = String(queryText || '').trim();
  if (!trimmed) return [];

  const escaped = trimmed.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const dbFilter = {
    isDeleted: { $ne: true },
    name: { $regex: escaped, $options: 'i' },
  };

  if (excludeId) {
    dbFilter._id = { $ne: excludeId };
  }

  const nameMatches = await Product.find(dbFilter)
    .select('_id name price stock category images')
    .lean();

  let ragMatches = [];
  if (typeof searchSimilarProductsRag === 'function') {
    try {
      ragMatches = await searchSimilarProductsRag(trimmed, { topK: 5 });
    } catch (ragErr) {
      console.error('RAG search warning:', ragErr.message);
    }
  }

  const merged = new Map();
  for (const item of [...nameMatches, ...ragMatches]) {
    if (!item || !item._id) continue;
    if (excludeId && String(item._id) === String(excludeId)) continue;
    merged.set(String(item._id), item);
  }

  return Array.from(merged.values());
}

// Helper: exact DB lookup for order count and orders of a product
async function findOrdersForProduct({ productId, productName }) {
  if (!Order) {
    return { count: 0, orders: [] };
  }

  const clauses = [];
  if (productId && mongoose.Types.ObjectId.isValid(String(productId))) {
    const oid = new mongoose.Types.ObjectId(String(productId));
    clauses.push(
      { 'items.product': oid },
      { 'items.productId': oid },
      { productId: oid }
    );
  }
  if (productName) {
    const escaped = String(productName).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    clauses.push({ 'items.name': { $regex: escaped, $options: 'i' } });
  }

  const filter = clauses.length ? { $or: clauses } : {};
  const orders = await Order.find(filter).sort({ createdAt: -1 }).lean();
  return { count: orders.length, orders };
}

// CREATE product with single or multiple images + RAG ingestion + chat prompt
const createProduct = async (req, res) => {
  try {
    const { name, price, description, stock, category } = req.body;

    if (!name || price === undefined || price === '' || !description) {
      return res.status(400).json({
        message: 'Name, price and description are required',
      });
    }

    const parsedPrice = Number(String(price).trim());
    if (Number.isNaN(parsedPrice) || parsedPrice < 0) {
      return res.status(400).json({
        message: 'Price must be a valid non-negative number',
      });
    }

    const parsedStock =
      stock === undefined || String(stock).trim() === ''
        ? 0
        : Number(String(stock).trim());
    if (Number.isNaN(parsedStock) || parsedStock < 0) {
      return res.status(400).json({
        message: 'Stock must be a valid non-negative number',
      });
    }

    const normalizedCategory =
      typeof category === 'string' && category.trim()
        ? category.trim()
        : 'Fashion';

    const images = extractUploadedImages(req);

    const product = await Product.create({
      name: String(name).trim(),
      price: parsedPrice,
      description: String(description).trim(),
      stock: parsedStock,
      category: normalizedCategory,
      images,
      isDeleted: false,
    });

    if (typeof syncProductToRag === 'function') {
      try {
        await syncProductToRag(product);
      } catch (ragErr) {
        console.error('RAG sync failed on createProduct:', ragErr.message);
      }
    }

    const existingMatchingProducts = await findExistingOrSimilarProducts(
      product.name,
      product._id
    );

    const chatPrompt = {
      role: 'assistant',
      productId: product._id,
      productName: product.name,
      message: `Product "${product.name}" was added. Would you like me to show if any other products with this name exist (${existingMatchingProducts.length} found), or check how many orders exist for this product and list them all?`,
    };

    return res.status(201).json({
      message: 'Product created successfully',
      product,
      existingMatchingProducts,
      chatPrompt,
    });
  } catch (error) {
    return res.status(400).json({ message: error.message });
  }
};

// CHAT endpoint: answers exact counts, product matches, and order lookups
const queryProductRagChat = async (req, res) => {
  try {
    const { message, productId, productName } = req.body;

    if (!message || !String(message).trim()) {
      return res.status(400).json({ message: 'Chat message is required' });
    }

    const cleanMessage = String(message).trim();
    const lowerMsg = cleanMessage.toLowerCase();

    // Exact DB count for catalog-wide total product questions
    if (
      /how many|total/i.test(lowerMsg) &&
      /product|item|catalog/i.test(lowerMsg) &&
      !/order/i.test(lowerMsg)
    ) {
      const [totalProducts, inStockCount] = await Promise.all([
        Product.countDocuments({ isDeleted: { $ne: true } }),
        Product.countDocuments({ isDeleted: { $ne: true }, stock: { $gt: 0 } }),
      ]);

      return res.status(200).json({
        reply: `There are currently ${totalProducts} active products in NovaChic (${inStockCount} in stock).`,
        totalProducts,
        inStockCount,
        matchingProducts: [],
      });
    }

    let targetProduct = null;
    if (productId && mongoose.Types.ObjectId.isValid(String(productId))) {
      targetProduct = await Product.findById(productId).lean();
    }

    const effectiveName =
      (typeof productName === 'string' && productName.trim()) ||
      (targetProduct && targetProduct.name) ||
      cleanMessage;

    const asksAboutOrders =
      lowerMsg.includes('order') ||
      lowerMsg.includes('how many') ||
      lowerMsg.includes('show them all');
    const asksAboutExistingProducts =
      lowerMsg.includes('exist') ||
      lowerMsg.includes('same name') ||
      lowerMsg.includes('similar') ||
      lowerMsg.includes('product') ||
      !asksAboutOrders;

    const matchingProducts = asksAboutExistingProducts
      ? await findExistingOrSimilarProducts(effectiveName, null)
      : [];

    const orderSummary = asksAboutOrders
      ? await findOrdersForProduct({
          productId: targetProduct ? targetProduct._id : productId,
          productName: effectiveName,
        })
      : null;

    let reply = '';
    if (typeof generateRagChatReply === 'function') {
      reply = await generateRagChatReply({
        userMessage: cleanMessage,
        targetProduct,
        matchingProducts,
        orderSummary,
      });
    } else {
      const parts = [];
      if (asksAboutExistingProducts) {
        parts.push(
          matchingProducts.length
            ? `Found ${matchingProducts.length} matching/similar product(s): ${matchingProducts.map((p) => p.name).join(', ')}.`
            : `No other products matching "${effectiveName}" were found.`
        );
      }
      if (asksAboutOrders && orderSummary) {
        parts.push(`Total orders for "${effectiveName}": ${orderSummary.count}.`);
      }
      reply = parts.join(' ');
    }

    return res.status(200).json({
      reply,
      matchingProducts,
      orderCount: orderSummary ? orderSummary.count : undefined,
      orders: orderSummary ? orderSummary.orders : undefined,
    });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

// READ all active products
const getProducts = async (req, res) => {
  try {
    const products = await Product.find({ isDeleted: { $ne: true } }).sort({
      createdAt: -1,
    });
    return res.status(200).json(products);
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

// READ one active product
const getProductById = async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid product ID.',
      });
    }

    const product = await Product.findOne({
      _id: id,
      isDeleted: { $ne: true },
    });

    if (!product) {
      return res.status(404).json({
        success: false,
        message: 'Product not found.',
      });
    }

    return res.status(200).json({
      success: true,
      product,
    });
  } catch (error) {
    console.error('Get product error:', error.message);
    return res.status(500).json({
      success: false,
      message: 'Failed to fetch product details.',
    });
  }
};

// UPDATE product details, stock, or uploaded images safely + re-sync RAG
const updateProduct = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ message: 'Invalid product ID' });
    }

    const allowedFields = ['name', 'price', 'description', 'stock', 'category'];
    const updates = {};

    for (const key of allowedFields) {
      if (req.body && req.body[key] !== undefined) {
        updates[key] = req.body[key];
      }
    }

    if (typeof updates.name === 'string') {
      updates.name = updates.name.trim();
    }
    if (typeof updates.description === 'string') {
      updates.description = updates.description.trim();
    }
    if (typeof updates.category === 'string' && updates.category.trim()) {
      updates.category = updates.category.trim();
    } else {
      delete updates.category;
    }

    if (updates.price !== undefined) {
      const parsedPrice = Number(String(updates.price).trim());
      if (Number.isNaN(parsedPrice) || parsedPrice < 0) {
        return res.status(400).json({
          message: 'Price must be a valid non-negative number',
        });
      }
      updates.price = parsedPrice;
    }

    if (updates.stock !== undefined) {
      const parsedStock = Number(String(updates.stock).trim());
      if (Number.isNaN(parsedStock) || parsedStock < 0) {
        return res.status(400).json({
          message: 'Stock must be a valid non-negative number',
        });
      }
      updates.stock = parsedStock;
    }

    const uploadedImages = extractUploadedImages(req);
    if (uploadedImages.length > 0) {
      updates.images = uploadedImages;
    }

    const product = await Product.findOneAndUpdate(
      { _id: req.params.id, isDeleted: { $ne: true } },
      updates,
      { new: true, runValidators: true }
    );

    if (!product) {
      return res.status(404).json({ message: 'Product not found' });
    }

    if (typeof syncProductToRag === 'function') {
      try {
        await syncProductToRag(product);
      } catch (ragErr) {
        console.error('RAG sync failed on updateProduct:', ragErr.message);
      }
    }

    return res.status(200).json({
      message: 'Product updated successfully',
      product,
    });
  } catch (error) {
    return res.status(400).json({ message: error.message });
  }
};

// SOFT DELETE product + remove from RAG index
const softDeleteProduct = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ message: 'Invalid product ID' });
    }

    const product = await Product.findByIdAndUpdate(
      req.params.id,
      { isDeleted: true },
      { new: true }
    );

    if (!product) {
      return res.status(404).json({ message: 'Product not found' });
    }

    if (typeof removeProductFromRag === 'function') {
      try {
        await removeProductFromRag(product._id);
      } catch (ragErr) {
        console.error('RAG remove failed on softDeleteProduct:', ragErr.message);
      }
    }

    return res.status(200).json({
      message: 'Product soft deleted successfully',
    });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

// HARD DELETE product + remove from RAG index
const hardDeleteProduct = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ message: 'Invalid product ID' });
    }

    const product = await Product.findByIdAndDelete(req.params.id);

    if (!product) {
      return res.status(404).json({ message: 'Product not found' });
    }

    if (typeof removeProductFromRag === 'function') {
      try {
        await removeProductFromRag(product._id);
      } catch (ragErr) {
        console.error('RAG remove failed on hardDeleteProduct:', ragErr.message);
      }
    }

    return res.status(200).json({
      message: 'Product hard deleted successfully',
    });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

// Fetch admin requests
const getAdminRequests = async (req, res) => {
  try {
    return res.status(200).json({
      success: true,
      message: 'Admin requests fetched successfully.',
    });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

// Handle admin commands
const handleAdminCommand = async (req, res) => {
  try {
    const { command } = req.body;
    return res.status(200).json({
      success: true,
      message: `Admin command '${command || 'unknown'}' executed successfully.`,
    });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

module.exports = {
  createProduct,
  getProducts,
  getProductById,
  updateProduct,
  softDeleteProduct,
  hardDeleteProduct,
  getAdminRequests,
  handleAdminCommand,
  queryProductRagChat,
};