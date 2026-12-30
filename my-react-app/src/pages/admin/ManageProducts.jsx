import { useEffect, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import axios from "axios";
import { toast } from "react-toastify";
import Sidebar from "../../components/Sidebar";
import {
  setProducts,
  addProduct,
  updateProductInStore,
  removeProductFromStore,
} from "../../redux/productSlice";
import { BACKEND_URL } from "../../config.js";

const API_BASE = BACKEND_URL;
const PRODUCTS_API = `${API_BASE}/api/products`;
const CATEGORIES_API = `${API_BASE}/api/categories`;

const DEFAULT_CATEGORIES = [
  "Clothing",
  "Shoes",
  "Perfume",
  "Accessories",
  "Fashion",
];

const SIZE_OPTIONS = ["Small", "Medium", "Large", "XL"];

const getImageUrl = (img) => {
  if (!img) return "";
  if (img.startsWith("http://") || img.startsWith("https://")) return img;
  const normalized = String(img).replace(/\\/g, "/");
  return `${API_BASE}${normalized.startsWith("/") ? "" : "/"}${normalized}`;
};

const getProductId = (item) => item?._id || item?.id;

const extractCategoryNames = (data) => {
  const rawList = Array.isArray(data)
    ? data
    : Array.isArray(data?.categories)
    ? data.categories
    : Array.isArray(data?.data)
    ? data.data
    : [];

  const names = rawList
    .map((entry) => (typeof entry === "string" ? entry : entry?.name))
    .map((val) => (typeof val === "string" ? val.trim() : ""))
    .filter(Boolean);

  return names.length > 0 ? Array.from(new Set(names)) : DEFAULT_CATEGORIES;
};

const normalizeSizes = (rawSizes) => {
  if (Array.isArray(rawSizes) && rawSizes.length > 0) {
    return SIZE_OPTIONS.filter((s) => rawSizes.includes(s));
  }
  return [...SIZE_OPTIONS];
};

export default function ManageProducts() {
  const dispatch = useDispatch();
  const products = useSelector((state) => state.products?.items || []);

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  // Categories state from backend (/api/categories) + filter dropdown state
  const [categories, setCategories] = useState(DEFAULT_CATEGORIES);
  const [filterCategory, setFilterCategory] = useState("ALL");

  // Track IDs of products created during this session for the "Recently Added" box
  const [recentlyAddedIds, setRecentlyAddedIds] = useState([]);

  // Form states (stays open on this page for Add, Update, and Delete)
  const [editingId, setEditingId] = useState(null);
  const [name, setName] = useState("");
  const [price, setPrice] = useState("");
  const [stock, setStock] = useState("");
  const [category, setCategory] = useState("");
  const [sizes, setSizes] = useState([...SIZE_OPTIONS]);
  const [description, setDescription] = useState("");
  const [images, setImages] = useState([]);
  const [fileInputKey, setFileInputKey] = useState(0);

  const [stockDrafts, setStockDrafts] = useState({});

  const getAuthHeaders = () => {
    const token = localStorage.getItem("token");
    return token ? { Authorization: `Bearer ${token}` } : {};
  };

  const resetForm = () => {
    setEditingId(null);
    setName("");
    setPrice("");
    setStock("");
    setCategory("");
    setSizes([...SIZE_OPTIONS]);
    setDescription("");
    setImages([]);
    setFileInputKey((k) => k + 1);
  };

  const toggleSize = (size) => {
    setSizes((prev) =>
      prev.includes(size) ? prev.filter((item) => item !== size) : [...prev, size]
    );
  };

  const fetchCategories = async () => {
    try {
      const res = await axios.get(CATEGORIES_API, { headers: getAuthHeaders() });
      const loaded = extractCategoryNames(res.data);
      setCategories(loaded);
    } catch {
      setCategories(DEFAULT_CATEGORIES);
    }
  };

  const fetchProducts = async () => {
    setLoading(true);
    try {
      const res = await axios.get(PRODUCTS_API, { headers: getAuthHeaders() });
      const list = Array.isArray(res.data?.products)
        ? res.data.products
        : Array.isArray(res.data)
        ? res.data
        : [];
      dispatch(setProducts(list));
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to load products");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCategories();
    fetchProducts();
  }, []);

  const recentlyAddedProducts = recentlyAddedIds
    .map((id) => products.find((p) => String(getProductId(p)) === String(id)))
    .filter(Boolean);

  const visibleProducts =
    filterCategory === "ALL"
      ? products
      : products.filter(
          (p) =>
            String(p.category || "Fashion").toLowerCase() ===
            String(filterCategory).toLowerCase()
        );

  // Load a product into the form to update it
  const handleSelectForEdit = (product) => {
    const id = getProductId(product);
    const prodCategory = product.category || "";
    if (prodCategory && !categories.includes(prodCategory)) {
      setCategories((prev) => [...prev, prodCategory]);
    }
    setEditingId(id);
    setName(product.name || product.title || "");
    setPrice(product.price ?? "");
    setStock(product.stock ?? 0);
    setCategory(prodCategory);
    setSizes(normalizeSizes(product.sizes));
    setDescription(product.description || "");
    setImages([]);
    setFileInputKey((k) => k + 1);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  // Update category directly from a product row/card dropdown
  const handleRowCategoryChange = async (product, nextCategory) => {
    const id = getProductId(product);
    try {
      const res = await axios.put(
        `${PRODUCTS_API}/${id}`,
        { category: nextCategory },
        {
          headers: {
            "Content-Type": "application/json",
            ...getAuthHeaders(),
          },
        }
      );
      dispatch(
        updateProductInStore(
          res.data?.product || { _id: id, category: nextCategory }
        )
      );
      if (String(editingId) === String(id)) {
        setCategory(nextCategory);
      }
      toast.success(`Category set to ${nextCategory}`);
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to update category");
    }
  };

  // Submit form: CREATE (POST) or UPDATE (PUT) with FormData
  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!name.trim() || price === "" || !description.trim()) {
      return toast.error("Name, price, and description are required");
    }
    if (sizes.length === 0) {
      return toast.error("Select at least one size (Small, Medium, Large, XL)");
    }

    const resolvedCategory = category.trim() || categories[0] || "Clothing";
    const resolvedStock = stock === "" ? 0 : Math.max(0, Number(stock));

    setSubmitting(true);
    try {
      const formData = new FormData();
      formData.append("name", name.trim());
      formData.append("price", String(Number(price)));
      formData.append("stock", String(resolvedStock));
      formData.append("category", resolvedCategory);
      formData.append("sizes", JSON.stringify(sizes));
      formData.append("description", description.trim());

      Array.from(images).forEach((file) => {
        formData.append("images", file);
      });

      if (editingId) {
        const res = await axios.put(`${PRODUCTS_API}/${editingId}`, formData, {
          headers: getAuthHeaders(),
        });

        const updated = res.data?.product || {
          _id: editingId,
          name: name.trim(),
          price: Number(price),
          stock: resolvedStock,
          category: resolvedCategory,
          sizes,
          description: description.trim(),
        };
        dispatch(updateProductInStore(updated));
        toast.success(res.data?.message || "Product updated successfully!");
        resetForm();
      } else {
        const res = await axios.post(PRODUCTS_API, formData, {
          headers: getAuthHeaders(),
        });

        const created = res.data?.product || {
          ...res.data,
          sizes: res.data?.sizes || sizes,
        };
        const createdId = getProductId(created);
        dispatch(addProduct(created));

        if (createdId) {
          setRecentlyAddedIds((prev) => [
            createdId,
            ...prev.filter((itemId) => String(itemId) !== String(createdId)),
          ]);
        }

        toast.success("New product is added successfully!");
        resetForm();
      }
    } catch (err) {
      toast.error(
        err.response?.data?.message ||
          (editingId ? "Failed to update product" : "Failed to add product")
      );
    } finally {
      setSubmitting(false);
    }
  };

  // Quick stock update (PUT /api/products/:id)
  const handleQuickStock = async (product) => {
    const id = getProductId(product);
    const raw =
      stockDrafts[id] !== undefined ? stockDrafts[id] : product.stock ?? 0;
    const nextStock = Math.max(0, Number(raw));

    if (Number.isNaN(nextStock)) {
      return toast.error("Enter a valid stock number");
    }

    try {
      const res = await axios.put(
        `${PRODUCTS_API}/${id}`,
        { stock: nextStock },
        {
          headers: {
            "Content-Type": "application/json",
            ...getAuthHeaders(),
          },
        }
      );
      dispatch(
        updateProductInStore(res.data?.product || { _id: id, stock: nextStock })
      );
      toast.success("Stock updated!");
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to update stock");
    }
  };

  // Soft Delete product (PATCH /api/products/soft-delete/:id)
  const handleDeleteProduct = async (id) => {
    try {
      const res = await axios.patch(
        `${PRODUCTS_API}/soft-delete/${id}`,
        {},
        { headers: getAuthHeaders() }
      );
      dispatch(removeProductFromStore(id));
      setRecentlyAddedIds((prev) =>
        prev.filter((itemId) => String(itemId) !== String(id))
      );
      if (editingId === id) resetForm();
      toast.success(res.data?.message || "Product deleted successfully!");
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to delete product");
    }
  };

  const inputStyle = {
    background: "#000",
    color: "#fff",
    border: "1px solid #333",
    padding: "10px 12px",
    borderRadius: "6px",
    fontSize: "13px",
    width: "100%",
    boxSizing: "border-box",
  };

  const selectStyle = {
    background: "#000",
    color: "#fff",
    border: "1px solid #333",
    padding: "10px 12px",
    borderRadius: "6px",
    fontSize: "13px",
    width: "100%",
    boxSizing: "border-box",
    cursor: "pointer",
  };

  return (
    <div
      style={{
        display: "flex",
        minHeight: "100vh",
        background: "#000000",
        color: "#f5f5f5",
        fontFamily: "sans-serif",
      }}
    >
      <Sidebar />
      <main
        style={{
          padding: "35px",
          flex: 1,
          marginLeft: "260px",
          boxSizing: "border-box",
          backgroundColor: "#000000",
        }}
      >
        <header
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            borderBottom: "1px solid #222",
            paddingBottom: "20px",
            marginBottom: "25px",
          }}
        >
          <div>
            <span
              style={{
                color: "#888",
                fontSize: "11px",
                letterSpacing: "2px",
                fontWeight: "700",
                textTransform: "uppercase",
              }}
            >
              Product Operations
            </span>
            <h1 style={{ color: "#fff", margin: "4px 0 0 0", fontSize: "24px" }}>
              Add / Update / Delete Products
            </h1>
          </div>
          <button
            type="button"
            onClick={() => {
              fetchCategories();
              fetchProducts();
            }}
            style={{
              background: "#111",
              color: "#fff",
              border: "1px solid #333",
              padding: "8px 14px",
              borderRadius: "6px",
              cursor: "pointer",
              fontSize: "12px",
              fontWeight: "bold",
            }}
          >
            🔄 Refresh List
          </button>
        </header>

        {/* Dedicated Form Box (Always visible on this page) */}
        <section
          style={{
            background: "#111",
            border: "1px solid #222",
            borderRadius: "8px",
            padding: "20px",
            marginBottom: "24px",
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              flexWrap: "wrap",
              gap: "8px",
              marginBottom: "10px",
            }}
          >
            <h2
              style={{
                margin: 0,
                fontSize: "15px",
                color: "#fff",
                letterSpacing: "1px",
                textTransform: "uppercase",
              }}
            >
              {editingId ? `Editing Product (#${editingId})` : "Product Form"}
            </h2>
            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                style={{
                  background: "#000",
                  color: "#ccc",
                  border: "1px solid #444",
                  padding: "6px 12px",
                  borderRadius: "6px",
                  cursor: "pointer",
                  fontSize: "12px",
                }}
              >
                Switch to Add New
              </button>
            )}
          </div>

          {/* Mention available categories */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              flexWrap: "wrap",
              gap: "6px",
              marginBottom: "16px",
              fontSize: "12px",
              color: "#a1a1aa",
            }}
          >
            <strong style={{ color: "#e4e4e7" }}>Categories:</strong>
            {categories.map((cat) => (
              <span
                key={cat}
                style={{
                  background: "#000",
                  color: "#fff",
                  border: "1px solid #2e2e32",
                  padding: "2px 8px",
                  borderRadius: "4px",
                  fontSize: "11px",
                }}
              >
                {cat}
              </span>
            ))}
          </div>

          <form
            onSubmit={handleSubmit}
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
              gap: "12px",
            }}
          >
            <input
              type="text"
              placeholder="Product Name *"
              value={name}
              onChange={(e) => setName(e.target.value)}
              style={inputStyle}
              required
            />
            <input
              type="number"
              placeholder="Price ($) *"
              min="0"
              step="any"
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              style={inputStyle}
              required
            />
            <input
              type="number"
              placeholder="Stock Units (default 0)"
              min="0"
              value={stock}
              onChange={(e) => setStock(e.target.value)}
              style={inputStyle}
            />

            {/* Dropdown menu for Category on Add / Update */}
            <div>
              <select
                aria-label="Product Category"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                required
                style={{
                  ...selectStyle,
                  color: category ? "#fff" : "#888",
                }}
              >
                <option value="" disabled style={{ background: "#000", color: "#888" }}>
                  Category
                </option>
                {categories.map((cat) => (
                  <option
                    key={cat}
                    value={cat}
                    style={{ background: "#000", color: "#fff" }}
                  >
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            {/* Available Sizes selector (Small, Medium, Large, XL) */}
            <div
              style={{
                gridColumn: "1 / -1",
                background: "#000",
                border: "1px solid #333",
                borderRadius: "6px",
                padding: "10px 12px",
                display: "flex",
                alignItems: "center",
                flexWrap: "wrap",
                gap: "10px",
              }}
            >
              <span style={{ fontSize: "12px", color: "#a1a1aa", fontWeight: "700" }}>
                Sizes:
              </span>
              {SIZE_OPTIONS.map((size) => {
                const active = sizes.includes(size);
                return (
                  <button
                    type="button"
                    key={size}
                    onClick={() => toggleSize(size)}
                    aria-pressed={active}
                    style={{
                      background: active ? "#ffffff" : "#111111",
                      color: active ? "#000000" : "#a1a1aa",
                      border: active ? "1px solid #ffffff" : "1px solid #333333",
                      padding: "5px 12px",
                      borderRadius: "4px",
                      cursor: "pointer",
                      fontSize: "12px",
                      fontWeight: "700",
                    }}
                  >
                    {size}
                  </button>
                );
              })}
            </div>

            <textarea
              placeholder="Description *"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={2}
              style={{ ...inputStyle, gridColumn: "1 / -1" }}
              required
            />

            {/* Image file input available for both Add and Edit */}
            <div style={{ gridColumn: "1 / -1" }}>
              <input
                key={fileInputKey}
                type="file"
                multiple
                accept="image/*"
                onChange={(e) => setImages(e.target.files)}
                style={{ color: "#aaa", fontSize: "12px" }}
              />
            </div>

            <div style={{ gridColumn: "1 / -1", display: "flex", gap: "10px" }}>
              <button
                type="submit"
                disabled={submitting}
                style={{
                  background: "#fff",
                  color: "#000",
                  border: "none",
                  padding: "10px 18px",
                  borderRadius: "6px",
                  cursor: "pointer",
                  fontSize: "12px",
                  fontWeight: "800",
                  letterSpacing: "1px",
                  textTransform: "uppercase",
                }}
              >
                {submitting
                  ? editingId
                    ? "Updating..."
                    : "Adding..."
                  : editingId
                  ? "Update Product"
                  : "Add Product"}
              </button>
              <button
                type="button"
                onClick={resetForm}
                style={{
                  background: "#000",
                  color: "#aaa",
                  border: "1px solid #333",
                  padding: "10px 14px",
                  borderRadius: "6px",
                  cursor: "pointer",
                  fontSize: "12px",
                  fontWeight: "700",
                }}
              >
                Clear
              </button>
            </div>
          </form>
        </section>

        {/* Recently Added Products Section */}
        {recentlyAddedProducts.length > 0 && (
          <section
            style={{
              background: "#111",
              border: "1px solid #27272a",
              borderRadius: "8px",
              padding: "20px",
              marginBottom: "24px",
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                marginBottom: "14px",
              }}
            >
              <h2
                style={{
                  margin: 0,
                  fontSize: "14px",
                  color: "#fff",
                  letterSpacing: "1px",
                  textTransform: "uppercase",
                }}
              >
                Recently Added ({recentlyAddedProducts.length})
              </h2>
              <button
                type="button"
                onClick={() => setRecentlyAddedIds([])}
                style={{
                  background: "#000",
                  color: "#a1a1aa",
                  border: "1px solid #333",
                  padding: "5px 10px",
                  borderRadius: "4px",
                  cursor: "pointer",
                  fontSize: "11px",
                }}
              >
                Clear Recent
              </button>
            </div>

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))",
                gap: "12px",
              }}
            >
              {recentlyAddedProducts.map((item) => {
                const id = getProductId(item);
                const imgSrc = getImageUrl(item.image || item.images?.[0] || "");
                const itemCategory = item.category || "Fashion";
                const itemSizes = normalizeSizes(item.sizes);
                return (
                  <div
                    key={id}
                    style={{
                      background: "#000",
                      border: "1px solid #27272a",
                      borderRadius: "6px",
                      padding: "12px",
                      display: "flex",
                      flexDirection: "column",
                      gap: "10px",
                    }}
                  >
                    <div style={{ display: "flex", gap: "10px", alignItems: "center" }}>
                      {imgSrc ? (
                        <img
                          src={imgSrc}
                          alt={item.name || item.title}
                          style={{
                            width: "48px",
                            height: "48px",
                            objectFit: "cover",
                            borderRadius: "4px",
                            border: "1px solid #333",
                          }}
                        />
                      ) : (
                        <div
                          style={{
                            width: "48px",
                            height: "48px",
                            background: "#111",
                            border: "1px solid #27272a",
                            borderRadius: "4px",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            color: "#666",
                            fontSize: "10px",
                          }}
                        >
                          No Img
                        </div>
                      )}

                      <div style={{ minWidth: 0, flex: 1 }}>
                        <span
                          style={{
                            display: "inline-block",
                            fontSize: "10px",
                            fontWeight: "800",
                            letterSpacing: "0.08em",
                            textTransform: "uppercase",
                            background: "#ffffff",
                            color: "#000000",
                            padding: "2px 6px",
                            borderRadius: "3px",
                            marginBottom: "4px",
                          }}
                        >
                          Recently Added
                        </span>
                        <div
                          style={{
                            fontSize: "14px",
                            fontWeight: "700",
                            color: "#fff",
                            whiteSpace: "nowrap",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                          }}
                        >
                          {item.name || item.title}
                        </div>
                        <div style={{ fontSize: "12px", color: "#a1a1aa" }}>
                          {itemCategory} • ${Number(item.price || 0).toFixed(2)} •
                          Stock: {item.stock ?? 0}
                        </div>
                        <div style={{ fontSize: "11px", color: "#71717a", marginTop: "2px" }}>
                          Sizes: {itemSizes.join(", ")}
                        </div>
                      </div>
                    </div>

                    <select
                      aria-label={`Category for ${item.name || item.title}`}
                      value={itemCategory}
                      onChange={(e) => handleRowCategoryChange(item, e.target.value)}
                      style={{
                        background: "#111",
                        color: "#fff",
                        border: "1px solid #333",
                        padding: "5px 8px",
                        borderRadius: "4px",
                        fontSize: "11px",
                        cursor: "pointer",
                      }}
                    >
                      {categories.map((cat) => (
                        <option key={cat} value={cat}>
                          Category: {cat}
                        </option>
                      ))}
                    </select>

                    <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                      <button
                        type="button"
                        onClick={() => handleSelectForEdit(item)}
                        style={{
                          background: "#222",
                          color: "#fff",
                          border: "1px solid #444",
                          padding: "5px 9px",
                          borderRadius: "4px",
                          cursor: "pointer",
                          fontSize: "11px",
                          fontWeight: "bold",
                        }}
                      >
                        Edit in Form
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteProduct(id)}
                        style={{
                          background: "rgba(239,68,68,0.15)",
                          color: "#ef4444",
                          border: "1px solid rgba(239,68,68,0.4)",
                          padding: "5px 9px",
                          borderRadius: "4px",
                          cursor: "pointer",
                          fontSize: "11px",
                          fontWeight: "bold",
                        }}
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Product List for Selecting to Update or Delete */}
        <section
          style={{
            background: "#111",
            border: "1px solid #222",
            borderRadius: "8px",
            padding: "20px",
            overflowX: "auto",
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              flexWrap: "wrap",
              gap: "12px",
              marginBottom: "14px",
            }}
          >
            <h2
              style={{
                margin: 0,
                fontSize: "14px",
                color: "#fff",
                letterSpacing: "1px",
                textTransform: "uppercase",
              }}
            >
              Products ({visibleProducts.length}) — Select to Edit, Update Stock, or
              Delete
            </h2>

            {/* Dropdown to filter / view products by category */}
            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <label
                htmlFor="filterCategorySelect"
                style={{ fontSize: "12px", color: "#a1a1aa" }}
              >
                Category:
              </label>
              <select
                id="filterCategorySelect"
                value={filterCategory}
                onChange={(e) => setFilterCategory(e.target.value)}
                style={{
                  background: "#000",
                  color: "#fff",
                  border: "1px solid #333",
                  padding: "6px 10px",
                  borderRadius: "6px",
                  fontSize: "12px",
                  cursor: "pointer",
                }}
              >
                <option value="ALL">All Categories</option>
                {categories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {loading ? (
            <p style={{ color: "#888" }}>Loading products...</p>
          ) : visibleProducts.length === 0 ? (
            <p style={{ color: "#888" }}>No products found.</p>
          ) : (
            <table
              style={{
                width: "100%",
                borderCollapse: "collapse",
                fontSize: "13px",
              }}
            >
              <thead>
                <tr
                  style={{
                    borderBottom: "1px solid #222",
                    color: "#888",
                    textAlign: "left",
                  }}
                >
                  <th style={{ padding: "10px" }}>Image</th>
                  <th style={{ padding: "10px" }}>Name</th>
                  <th style={{ padding: "10px" }}>Category</th>
                  <th style={{ padding: "10px" }}>Sizes</th>
                  <th style={{ padding: "10px" }}>Price</th>
                  <th style={{ padding: "10px" }}>Stock</th>
                  <th style={{ padding: "10px" }}>Update & Delete</th>
                </tr>
              </thead>
              <tbody>
                {visibleProducts.map((p) => {
                  const id = getProductId(p);
                  const imgSrc = getImageUrl(p.image || p.images?.[0] || "");
                  const prodCategory = p.category || "Fashion";
                  const prodSizes = normalizeSizes(p.sizes);
                  const isRecent = recentlyAddedIds.some(
                    (itemId) => String(itemId) === String(id)
                  );
                  const draftVal =
                    stockDrafts[id] !== undefined ? stockDrafts[id] : p.stock ?? 0;

                  return (
                    <tr key={id} style={{ borderBottom: "1px solid #1a1a1a" }}>
                      <td style={{ padding: "10px" }}>
                        {imgSrc ? (
                          <img
                            src={imgSrc}
                            alt={p.name || p.title}
                            style={{
                              width: "40px",
                              height: "40px",
                              objectFit: "cover",
                              borderRadius: "4px",
                              border: "1px solid #333",
                            }}
                          />
                        ) : (
                          <span style={{ color: "#666", fontSize: "11px" }}>
                            No Img
                          </span>
                        )}
                      </td>
                      <td style={{ padding: "10px", fontWeight: "bold", color: "#fff" }}>
                        {p.name || p.title}
                        {isRecent && (
                          <span
                            style={{
                              marginLeft: "8px",
                              fontSize: "10px",
                              fontWeight: "800",
                              textTransform: "uppercase",
                              background: "#ffffff",
                              color: "#000000",
                              padding: "2px 6px",
                              borderRadius: "3px",
                            }}
                          >
                            Recently Added
                          </span>
                        )}
                      </td>
                      <td style={{ padding: "10px" }}>
                        <select
                          aria-label={`Category for ${p.name || p.title}`}
                          value={prodCategory}
                          onChange={(e) =>
                            handleRowCategoryChange(p, e.target.value)
                          }
                          style={{
                            background: "#000",
                            color: "#fff",
                            border: "1px solid #333",
                            padding: "5px 8px",
                            borderRadius: "4px",
                            fontSize: "12px",
                            cursor: "pointer",
                          }}
                        >
                          {categories.map((cat) => (
                            <option key={cat} value={cat}>
                              {cat}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td style={{ padding: "10px", color: "#d4d4d8", fontSize: "12px" }}>
                        {prodSizes.join(", ")}
                      </td>
                      <td style={{ padding: "10px", color: "#fff" }}>
                        ${Number(p.price || 0).toFixed(2)}
                      </td>
                      <td style={{ padding: "10px" }}>
                        <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                          <input
                            type="number"
                            min="0"
                            aria-label={`Stock for ${p.name || p.title}`}
                            value={draftVal}
                            onChange={(e) =>
                              setStockDrafts((prev) => ({
                                ...prev,
                                [id]: e.target.value,
                              }))
                            }
                            style={{
                              width: "64px",
                              background: "#000",
                              color: "#fff",
                              border: "1px solid #333",
                              padding: "4px 6px",
                              borderRadius: "4px",
                              fontSize: "12px",
                            }}
                          />
                          <button
                            type="button"
                            onClick={() => handleQuickStock(p)}
                            style={{
                              background: "#222",
                              color: "#fff",
                              border: "1px solid #444",
                              padding: "4px 8px",
                              borderRadius: "4px",
                              cursor: "pointer",
                              fontSize: "11px",
                            }}
                          >
                            Save
                          </button>
                        </div>
                      </td>
                      <td style={{ padding: "10px" }}>
                        <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                          <button
                            type="button"
                            onClick={() => handleSelectForEdit(p)}
                            style={{
                              background: "#222",
                              color: "#fff",
                              border: "1px solid #444",
                              padding: "5px 10px",
                              borderRadius: "4px",
                              cursor: "pointer",
                              fontSize: "11px",
                              fontWeight: "bold",
                            }}
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteProduct(id)}
                            style={{
                              background: "rgba(239,68,68,0.15)",
                              color: "#ef4444",
                              border: "1px solid rgba(239,68,68,0.4)",
                              padding: "5px 10px",
                              borderRadius: "4px",
                              cursor: "pointer",
                              fontSize: "11px",
                              fontWeight: "bold",
                            }}
                          >
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </section>
      </main>
    </div>
  );
}