const { ingestDocument } = require("./ragIngest");
const Chunk = require("../models/chunk");

const buildProductText = (product) =>
  [
    `Product Name: ${product.name}`,
    product.brand ? `Brand: ${product.brand}` : "",
    product.category ? `Category: ${product.category}` : "",
    product.price != null ? `Price: ${product.price}` : "",
    product.stock != null ? `Stock: ${product.stock}` : "",
    product.material || product.fabric
      ? `Material: ${product.material || product.fabric}`
      : "",
    product.color ? `Color: ${product.color}` : "",
    Array.isArray(product.sizes) && product.sizes.length
      ? `Sizes: ${product.sizes.join(", ")}`
      : "",
    product.description ? `Description: ${product.description}` : "",
  ]
    .filter(Boolean)
    .join("\n");

const syncProductToRag = async (product, { strictEmbeddings = false } = {}) => {
  if (!product || !product._id) return null;

  const docId = `product_${product._id}`;

  return ingestDocument({
    docId,
    source: `product:${product.name || product._id}`,
    text: buildProductText(product),
    namespace: "catalog",
    metadata: {
      productId: String(product._id),
      category: product.category || "",
      color: product.color || "",
      stock: product.stock ?? 0,
    },
    strictEmbeddings,
  });
};

// True when the product's chunks were written after its last update and carry
// a vector, so startup warm-up can skip it instead of re-embedding the whole
// catalog (and burning embedding quota) on every restart.
const isProductIndexFresh = async (product) => {
  if (!product || !product._id) return false;
  const chunk = await Chunk.findOne({ docId: `product_${product._id}` })
    .select("updatedAt embedding")
    .sort({ updatedAt: 1 })
    .lean();
  if (!chunk || !Array.isArray(chunk.embedding) || chunk.embedding.length === 0) {
    return false;
  }
  const productUpdated = new Date(product.updatedAt || 0).getTime();
  return new Date(chunk.updatedAt || 0).getTime() >= productUpdated;
};

const removeProductFromRag = async (productId) => {
  if (!productId) return null;

  return Chunk.deleteMany({
    docId: `product_${productId}`,
  });
};

module.exports = {
  buildProductText,
  isProductIndexFresh,
  syncProductToRag,
  removeProductFromRag,
  deleteProductFromRag: removeProductFromRag,
};