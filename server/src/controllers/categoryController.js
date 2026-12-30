const Category = require('../models/categoryModel');

const createSlug = (value) =>
  String(value || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

// GET /api/categories
exports.getAllCategories = async (req, res) => {
  try {
    const categories = await Category.find({ isActive: true }).sort({ name: 1 });
    return res.status(200).json({
      success: true,
      count: categories.length,
      categories,
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

// POST /api/categories
exports.createCategory = async (req, res) => {
  try {
    const cleanName = String(req.body?.name || '').trim();
    const cleanDescription = String(req.body?.description || '').trim();

    if (!cleanName) {
      return res.status(400).json({
        success: false,
        message: 'Category name is required',
      });
    }

    const slug = createSlug(cleanName);
    const existing = await Category.findOne({
      $or: [{ name: new RegExp(`^${cleanName}$`, 'i') }, { slug }],
    });

    if (existing) {
      return res.status(409).json({
        success: false,
        message: 'Category already exists',
      });
    }

    const category = await Category.create({
      name: cleanName,
      slug,
      description: cleanDescription,
    });

    return res.status(201).json({
      success: true,
      message: 'Category created successfully',
      category,
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

// PUT /api/categories/:id
exports.updateCategory = async (req, res) => {
  try {
    const updates = {};
    if (req.body?.name !== undefined) {
      const cleanName = String(req.body.name).trim();
      if (!cleanName) {
        return res.status(400).json({ success: false, message: 'Category name cannot be empty' });
      }
      updates.name = cleanName;
      updates.slug = createSlug(cleanName);
    }
    if (req.body?.description !== undefined) {
      updates.description = String(req.body.description).trim();
    }
    if (req.body?.isActive !== undefined) {
      updates.isActive = Boolean(req.body.isActive);
    }

    const category = await Category.findByIdAndUpdate(req.params.id, updates, {
      new: true,
      runValidators: true,
    });

    if (!category) {
      return res.status(404).json({ success: false, message: 'Category not found' });
    }

    return res.status(200).json({
      success: true,
      message: 'Category updated successfully',
      category,
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

// DELETE /api/categories/:id
exports.deleteCategory = async (req, res) => {
  try {
    const category = await Category.findByIdAndDelete(req.params.id);
    if (!category) {
      return res.status(404).json({ success: false, message: 'Category not found' });
    }

    return res.status(200).json({
      success: true,
      message: 'Category deleted successfully',
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};