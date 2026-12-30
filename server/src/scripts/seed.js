require("dotenv").config();

const fs = require("fs");
const path = require("path");
const axios = require("axios");
const FormData = require("form-data");

const API_URL = process.env.SEED_PRODUCTS_URL || "http://127.0.0.1:5000/api/products";
const TEMP_DIR = path.resolve(__dirname, "../../temp_multer_images");

// Minimal valid 1x1 PNG buffer so Multer receives real image files
const SAMPLE_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64"
);

const CATALOG_ITEMS = [
  { name: "Obsidian Tailored Blazer", price: 149.0, category: "Outerwear", stock: 25, file: "item-01-blazer.png" },
  { name: "Noir Pleated Trousers", price: 89.0, category: "Bottoms", stock: 40, file: "item-02-trousers.png" },
  { name: "Alabaster Silk Shirt", price: 95.0, category: "Tops", stock: 30, file: "item-03-silk-shirt.png" },
  { name: "Slate Wool Trench Coat", price: 210.0, category: "Outerwear", stock: 15, file: "item-04-trench.png" },
  { name: "Charcoal Ribbed Knit", price: 74.0, category: "Knitwear", stock: 35, file: "item-05-knit.png" },
  { name: "Ivory Structured Tote", price: 120.0, category: "Accessories", stock: 20, file: "item-06-tote.png" },
  { name: "Monochrome Oversized Tee", price: 42.0, category: "Tops", stock: 60, file: "item-07-tee.png" },
  { name: "Onyx Cropped Leather Jacket", price: 245.0, category: "Outerwear", stock: 12, file: "item-08-leather-jacket.png" },
  { name: "Ash Wide-Leg Linen Pants", price: 92.0, category: "Bottoms", stock: 32, file: "item-09-linen-pants.png" },
  { name: "Pearl Satin Midi Skirt", price: 105.0, category: "Bottoms", stock: 24, file: "item-10-midi-skirt.png" },
  { name: "Graphite Mock-Neck Sweater", price: 79.0, category: "Knitwear", stock: 28, file: "item-11-mock-neck.png" },
  { name: "Jet Minimalist Chelsea Boots", price: 165.0, category: "Footwear", stock: 18, file: "item-12-chelsea-boots.png" },
  { name: "Chalk Poplin Button-Down", price: 68.0, category: "Tops", stock: 45, file: "item-13-poplin-shirt.png" },
  { name: "Smoke Double-Breasted Coat", price: 230.0, category: "Outerwear", stock: 14, file: "item-14-coat.png" },
  { name: "Stone Tailored Shorts", price: 64.0, category: "Bottoms", stock: 30, file: "item-15-shorts.png" },
  { name: "Eclipse Cashmere Cardigan", price: 158.0, category: "Knitwear", stock: 16, file: "item-16-cardigan.png" },
  { name: "Silver Architectural Cuff", price: 54.0, category: "Accessories", stock: 50, file: "item-17-cuff.png" },
  { name: "Carbon Slim Ankle Jeans", price: 84.0, category: "Bottoms", stock: 38, file: "item-18-jeans.png" },
  { name: "Snow Sculpted Crossbody Bag", price: 112.0, category: "Accessories", stock: 22, file: "item-19-crossbody.png" },
  { name: "Shadow Pointed Slingbacks", price: 135.0, category: "Footwear", stock: 19, file: "item-20-slingbacks.png" },
];

async function seedWithMulter() {
  fs.mkdirSync(TEMP_DIR, { recursive: true });

  const token = process.env.ADMIN_TOKEN || "";
  let created = 0;
  let failed = 0;

  try {
    for (const item of CATALOG_ITEMS) {
      const filePath = path.join(TEMP_DIR, item.file);
      fs.writeFileSync(filePath, SAMPLE_PNG);

      const form = new FormData();
      form.append("name", item.name);
      form.append("price", String(item.price));
      form.append("category", item.category);
      // createProduct requires a description.
      form.append(
        "description",
        item.description || `${item.name} from the NovaChic ${item.category} collection.`
      );
      form.append("stock", String(item.stock));
      form.append("image", fs.createReadStream(filePath), {
        filename: item.file,
        contentType: "image/png",
      });

      try {
        const res = await axios.post(API_URL, form, {
          headers: {
            ...form.getHeaders(),
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          maxBodyLength: Infinity,
          maxContentLength: Infinity,
        });
        created += 1;
        console.log(
          `[OK] ${item.name} -> ID: ${res.data?._id || res.data?.product?._id || res.data?.data?._id || res.status}`
        );
      } catch (err) {
        failed += 1;
        console.error(`[ERR] ${item.name}:`, err.response?.data || err.message);
      }
    }
  } finally {
    fs.rmSync(TEMP_DIR, { recursive: true, force: true });
  }

  console.log(`Done. Created: ${created}, Failed: ${failed}`);
  if (failed > 0) {
    process.exitCode = 1;
  }
}

seedWithMulter();