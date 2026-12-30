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

const removeProductFromRag = async (productId) => {
  if (!productId) return null;

  return Chunk.deleteMany({
    docId: `product_${productId}`,
  });
};

module.exports = {
  syncProductToRag,
  removeProductFromRag,
  deleteProductFromRag: removeProductFromRag,
};