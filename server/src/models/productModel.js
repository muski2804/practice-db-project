const mongoose = require("mongoose");

const CLOTHING_SIZES = [
  "Small",
  "Medium",
  "Large",
  "XL",
  "Free size",
  "One Size",
];
const ALLOWED_SIZES = [...CLOTHING_SIZES, ""];

const SIZE_REQUIRED_CATEGORIES = new Set([
  "clothing",
  "clothes",
  "apparel",
  "fashion",
  "shirts",
  "jackets",
  "hoodies",
  "dresses",
  "tops",
  "bottoms",
  "wear",
]);

function isClothingCategory(category = "") {
  const normalized = String(category || "").trim().toLowerCase();
  if (!normalized) return false;
  if (SIZE_REQUIRED_CATEGORIES.has(normalized)) return true;
  return /(cloth|apparel|shirt|jacket|hoodie|dress|wear|top|bottom|coat|blazer|trouser|pant|skirt|sweater|knit)/i.test(
    normalized
  );
}

const productSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    price: { type: Number, required: true, min: 0 },
    description: { type: String, required: true, trim: true },
    stock: { type: Number, default: 0, min: 0 },
    category: {
      type: String,
      required: true,
      trim: true,
      default: "Fashion",
    },
    sizes: {
      type: [String],
      validate: {
        validator(arr) {
          if (!Array.isArray(arr)) return false;
          return arr.every((s) =>
            ALLOWED_SIZES.includes(String(s || "").trim())
          );
        },
        message: "Invalid size value for product.",
      },
      default: [],
    },
    images: [{ type: String }],
    isDeleted: { type: Boolean, default: false },
  },
  { timestamps: true, collection: "products" }
);

// Mongoose 9 no longer passes `next` to pre middleware: calling next() threw
// "next is not a function" and made every Product.create() fail.
productSchema.pre("validate", function normalizeSizesByCategory() {
  const clothing = isClothingCategory(this.category);

  if (!clothing) {
    this.sizes = [];
    return;
  }

  const incoming = Array.isArray(this.sizes) ? this.sizes : [];
  const cleaned = incoming
    .map((s) => String(s || "").trim())
    .filter((s) => CLOTHING_SIZES.includes(s));

  this.sizes = cleaned.length > 0 ? [...new Set(cleaned)] : [...CLOTHING_SIZES];
});

module.exports =
  mongoose.models.Product || mongoose.model("Product", productSchema);
module.exports.CLOTHING_SIZES = CLOTHING_SIZES;
module.exports.isClothingCategory = isClothingCategory;