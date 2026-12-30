
const express = require("express");
const multer = require("multer");
const path = require("path");
const fs = require("fs");

const router = express.Router();

const { protect, adminOnly } = require("../middleware/authMiddleware");

const {
  createProduct,
  getProducts,
  getProductById,
  updateProduct,
  softDeleteProduct,
  hardDeleteProduct,
  getAdminRequests,
  handleAdminCommand,
} = require("../controllers/productController");

const uploadDir = path.join(__dirname, "..", "uploads");

fs.mkdirSync(uploadDir, { recursive: true });

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    cb(null, uploadDir);
  },

  filename: (_req, file, cb) => {
    const uniqueSuffix = `${Date.now()}-${Math.round(
      Math.random() * 1e9
    )}`;

    cb(
      null,
      `${uniqueSuffix}${path.extname(file.originalname)}`
    );
  },
});

const upload = multer({ storage });

const uploadProductImages = (req, res, next) => {
  upload.array("images", 5)(req, res, (err) => {
    if (!err) return next();

    upload.single("image")(req, res, (singleErr) => {
      if (singleErr) {
        return res.status(400).json({
          success: false,
          message: singleErr.message || "File upload failed",
        });
      }

      next();
    });
  });
};

// ========================================
// PUBLIC ROUTES
// ========================================

router.get("/", getProducts);

// ========================================
// ADMIN STATIC ROUTES
// Keep these before /:id
// ========================================

router.get("/requests", protect, adminOnly, getAdminRequests);

router.post("/commands", protect, adminOnly, handleAdminCommand);

// ========================================
// PUBLIC PRODUCT DETAILS
// ========================================

router.get("/:id", getProductById);

// ========================================
// ADMIN PRODUCT OPERATIONS
// ========================================

router.post(
  "/",
  protect,
  adminOnly,
  uploadProductImages,
  createProduct
);

router.put(
  "/:id",
  protect,
  adminOnly,
  uploadProductImages,
  updateProduct
);

router.patch(
  "/soft-delete/:id",
  protect,
  adminOnly,
  softDeleteProduct
);

router.delete(
  "/hard-delete/:id",
  protect,
  adminOnly,
  hardDeleteProduct
);

module.exports = router;
