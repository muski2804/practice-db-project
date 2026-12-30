import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { toast } from "react-toastify";
import Sidebar from "../../components/Sidebar";
import { PRODUCTS } from "../../data/products";
import { BACKEND_URL } from "../../config.js";

const API_BASE = BACKEND_URL;

const extractImageList = (product) => {
  if (!product) return [];
  const rawList = [];

  if (Array.isArray(product.images)) {
    for (const item of product.images) {
      if (typeof item === "string") rawList.push(item);
      else if (item?.url) rawList.push(item.url);
      else if (item?.path) rawList.push(item.path);
    }
  }

  for (const field of [product.image, product.imageUrl, product.photo, product.thumbnail]) {
    if (typeof field === "string" && field.trim()) {
      rawList.push(field.trim());
    }
  }

  return [...new Set(rawList.filter(Boolean))];
};

const getImageUrl = (img) => {
  if (!img) return "";
  if (
    img.startsWith("http://") ||
    img.startsWith("https://") ||
    img.startsWith("blob:") ||
    img.startsWith("data:")
  ) {
    return img;
  }
  const normalized = String(img).replace(/\\/g, "/");
  return `${API_BASE}${normalized.startsWith("/") ? "" : "/"}${normalized}`;
};

export default function Inventory() {
  const [searchParams, setSearchParams] = useSearchParams();
  const targetProductId = searchParams.get("productId");
  const viewMode = searchParams.get("view");

  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [highlightedId, setHighlightedId] = useState(null);

  // Product details modal state
  const [detailProduct, setDetailProduct] = useState(null);
  const [activeDetailImage, setActiveDetailImage] = useState("");

  // Product editing state + uploaded file
  const [editingProductId, setEditingProductId] = useState(null);
  const [editImageFile, setEditImageFile] = useState(null);
  const [editForm, setEditForm] = useState({
    name: "",
    price: "",
    stock: 0,
    category: "Fashion",
    image: "",
  });

  const rowRefs = useRef({});
  const handledQueryKeyRef = useRef("");

  const token = localStorage.getItem("token");
  const authHeaders = token ? { Authorization: `Bearer ${token}` } : {};

  const openDetailsModal = (product) => {
    const imgs = extractImageList(product).map(getImageUrl).filter(Boolean);
    setDetailProduct(product);
    setActiveDetailImage(imgs[0] || "");
  };

  const closeDetailsModal = () => {
    setDetailProduct(null);
    setActiveDetailImage("");
    if (viewMode === "details") {
      const next = new URLSearchParams(searchParams);
      next.delete("view");
      setSearchParams(next, { replace: true });
    }
  };

  const fetchProducts = async () => {
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/products`, {
        headers: {
          "Content-Type": "application/json",
          ...authHeaders,
        },
      });
      if (res.ok) {
        const data = await res.json();
        const list = Array.isArray(data.products)
          ? data.products
          : Array.isArray(data)
          ? data
          : [];
        if (list.length > 0) {
          setProducts(
            list.map((p, idx) => ({
              ...p,
              _id: String(p._id || p.id || `item_${idx}`),
              stock: p.stock !== undefined ? p.stock : 10,
            }))
          );
          setLoading(false);
          return;
        }
      }
    } catch (err) {
      console.error("Using local catalog fallback:", err);
    }

    setProducts(
      (Array.isArray(PRODUCTS) ? PRODUCTS : []).map((p, idx) => ({
        ...p,
        _id: String(p._id || p.id || `item_${idx}`),
        stock: p.stock !== undefined ? p.stock : 10,
      }))
    );
    setLoading(false);
  };

  useEffect(() => {
    fetchProducts();
  }, []);

  const openEditProduct = (product) => {
    const imgs = extractImageList(product);
    setEditingProductId(product._id);
    setEditImageFile(null);
    setEditForm({
      name: product.name || product.title || "",
      price: product.price ?? 0,
      stock: product.stock ?? 0,
      category: product.category || "Fashion",
      image: imgs[0] || "",
    });
  };

  // Focus, scroll to, and open details/editor for ?productId=...
  useEffect(() => {
    if (loading || !targetProductId || products.length === 0) return;

    const queryKey = `${targetProductId}::${viewMode || ""}`;
    if (handledQueryKeyRef.current === queryKey) return;

    const cleanTarget = String(targetProductId).replace(/^product_/, "").trim();
    const match = products.find(
      (p) =>
        String(p._id) === cleanTarget ||
        String(p.id || "") === cleanTarget
    );

    if (match) {
      handledQueryKeyRef.current = queryKey;
      setHighlightedId(match._id);

      if (viewMode === "details" || !viewMode) {
        openDetailsModal(match);
      } else if (viewMode === "edit") {
        openEditProduct(match);
      }

      requestAnimationFrame(() => {
        const el = rowRefs.current[match._id];
        if (el) {
          el.scrollIntoView({ behavior: "smooth", block: "center" });
        }
      });
    }
  }, [loading, targetProductId, viewMode, products]);

  const handleStockUpdate = async (id, newStockVal) => {
    const stock = Math.max(0, Number(newStockVal));
    if (Number.isNaN(stock)) return;

    setProducts((prev) =>
      prev.map((p) => (p._id === id ? { ...p, stock } : p))
    );

    try {
      await fetch(`${API_BASE}/api/products/${id}`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          ...authHeaders,
        },
        body: JSON.stringify({ stock }),
      });
    } catch (err) {
      console.error("Stock sync error:", err);
      toast.error("Failed to sync stock with server");
    }
  };

  const executeDeleteProduct = async (product) => {
    const id = product._id;
    try {
      const res = await fetch(`${API_BASE}/api/products/soft-delete/${id}`, {
        method: "PATCH",
        headers: authHeaders,
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.message || "Failed to delete product");
      }
      setProducts((prev) => prev.filter((p) => p._id !== id));
      if (editingProductId === id) {
        setEditingProductId(null);
        setEditImageFile(null);
      }
      if (highlightedId === id) setHighlightedId(null);
      if (detailProduct?._id === id) closeDetailsModal();
      toast.success(`"${product.name || product.title || "Product"}" deleted`);
    } catch (err) {
      console.error("Delete product error:", err);
      toast.error(err.message || "Failed to delete product");
    }
  };

  const confirmDeleteToast = (product) => {
    const label = product.name || product.title || "this product";
    const toastId = `delete-confirm-${product._id}`;

    toast.warn(
      ({ closeToast }) => (
        <div style={{ display: "flex", flexDirection: "column", gap: "10px", color: "#111" }}>
          <div style={{ fontSize: "13px", fontWeight: 600, lineHeight: 1.4 }}>
            Are you sure you want to delete <span>"{label}"</span>?
          </div>
          <div style={{ display: "flex", justifyContent: "flex-end", gap: "8px" }}>
            <button
              type="button"
              onClick={closeToast}
              style={{
                background: "#e5e5e5",
                color: "#111",
                border: "1px solid #ccc",
                padding: "5px 12px",
                borderRadius: "4px",
                fontSize: "12px",
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                closeToast();
                executeDeleteProduct(product);
              }}
              style={{
                background: "#000000",
                color: "#ffffff",
                border: "none",
                padding: "5px 12px",
                borderRadius: "4px",
                fontSize: "12px",
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              Delete
            </button>
          </div>
        </div>
      ),
      {
        toastId,
        position: "top-center",
        autoClose: false,
        closeOnClick: false,
        draggable: false,
        closeButton: false,
      }
    );
  };

  const handleEditImageFile = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setEditImageFile(file);
    const previewUrl = URL.createObjectURL(file);
    setEditForm((prev) => ({ ...prev, image: previewUrl }));
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (!editingProductId) return;

    const nextPrice = editForm.price === "" ? 0 : Math.max(0, Number(editForm.price));
    const nextStock = editForm.stock === "" ? 0 : Math.max(0, Number(editForm.stock));

    if (Number.isNaN(nextPrice) || Number.isNaN(nextStock)) {
      toast.error("Please enter valid price and stock numbers.");
      return;
    }

    const formData = new FormData();
    formData.append("name", editForm.name.trim());
    formData.append("price", String(nextPrice));
    formData.append("stock", String(nextStock));
    formData.append("category", editForm.category.trim() || "Fashion");

    if (editImageFile) {
      formData.append("images", editImageFile);
    }

    setSaving(true);
    try {
      const res = await fetch(`${API_BASE}/api/products/${editingProductId}`, {
        method: "PUT",
        headers: authHeaders,
        body: formData,
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Failed to update product");

      const savedProduct = data.product || data;
      const normalizedSaved = {
        ...savedProduct,
        _id: String(savedProduct._id || editingProductId),
      };

      setProducts((prev) =>
        prev.map((p) => (p._id === editingProductId ? normalizedSaved : p))
      );
      if (detailProduct?._id === editingProductId) {
        openDetailsModal(normalizedSaved);
      }
      setEditingProductId(null);
      setEditImageFile(null);
      toast.success("Product updated successfully");
    } catch (err) {
      console.error("Update product error:", err);
      toast.error(err.message || "Failed to update product");
    } finally {
      setSaving(false);
    }
  };

  const handleActionSelect = (product, actionValue) => {
    if (actionValue === "details") {
      openDetailsModal(product);
    } else if (actionValue === "edit") {
      openEditProduct(product);
    } else if (actionValue === "delete") {
      confirmDeleteToast(product);
    }
  };

  const detailImages = detailProduct
    ? extractImageList(detailProduct).map(getImageUrl).filter(Boolean)
    : [];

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
              Catalog & Stock Control
            </span>
            <h1 style={{ color: "#fff", margin: "4px 0 0 0", fontSize: "24px" }}>
              Products Inventory ({products.length})
            </h1>
          </div>
          <button
            type="button"
            onClick={fetchProducts}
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
            Sync Inventory
          </button>
        </header>

        {editingProductId && (
          <form
            onSubmit={handleSaveEdit}
            style={{
              background: "#111",
              border: "1px solid #ffffff",
              borderRadius: "8px",
              padding: "18px",
              marginBottom: "20px",
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))",
              gap: "12px",
              alignItems: "center",
            }}
          >
            <input
              type="text"
              placeholder="Product Name"
              value={editForm.name}
              onChange={(e) => setEditForm((prev) => ({ ...prev, name: e.target.value }))}
              style={{
                background: "#000",
                color: "#fff",
                border: "1px solid #333",
                padding: "8px 10px",
                borderRadius: "6px",
                fontSize: "13px",
              }}
            />
            <input
              type="number"
              min="0"
              step="any"
              placeholder="Price ($)"
              value={editForm.price}
              onChange={(e) => setEditForm((prev) => ({ ...prev, price: e.target.value }))}
              style={{
                background: "#000",
                color: "#fff",
                border: "1px solid #333",
                padding: "8px 10px",
                borderRadius: "6px",
                fontSize: "13px",
              }}
            />
            <input
              type="number"
              min="0"
              placeholder="Stock"
              value={editForm.stock}
              onChange={(e) => setEditForm((prev) => ({ ...prev, stock: e.target.value }))}
              style={{
                background: "#000",
                color: "#fff",
                border: "1px solid #333",
                padding: "8px 10px",
                borderRadius: "6px",
                fontSize: "13px",
              }}
            />
            <select
              value={editForm.category}
              onChange={(e) => setEditForm((prev) => ({ ...prev, category: e.target.value }))}
              style={{
                background: "#000",
                color: "#fff",
                border: "1px solid #333",
                padding: "8px 10px",
                borderRadius: "6px",
                fontSize: "13px",
              }}
            >
              <option value="Clothing">Clothing</option>
              <option value="Shoes">Shoes</option>
              <option value="Perfume">Perfume</option>
              <option value="Accessories">Accessories</option>
              <option value="Fashion">Fashion</option>
            </select>
            <input
              type="file"
              accept="image/*"
              onChange={handleEditImageFile}
              style={{ color: "#ccc", fontSize: "12px" }}
            />
            <div style={{ display: "flex", gap: "8px" }}>
              <button
                type="submit"
                disabled={saving}
                style={{
                  background: "#fff",
                  color: "#000",
                  border: "none",
                  padding: "8px 14px",
                  borderRadius: "6px",
                  fontSize: "12px",
                  fontWeight: "700",
                  cursor: "pointer",
                }}
              >
                {saving ? "Saving..." : "Save Changes"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setEditingProductId(null);
                  setEditImageFile(null);
                }}
                style={{
                  background: "#000",
                  color: "#aaa",
                  border: "1px solid #333",
                  padding: "8px 12px",
                  borderRadius: "6px",
                  fontSize: "12px",
                  cursor: "pointer",
                }}
              >
                Cancel
              </button>
            </div>
          </form>
        )}

        {loading ? (
          <p style={{ color: "#888" }}>Loading product catalog...</p>
        ) : (
          <div
            style={{
              background: "#111",
              border: "1px solid #222",
              borderRadius: "8px",
              padding: "20px",
              overflowX: "auto",
            }}
          >
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "13px" }}>
              <thead>
                <tr style={{ borderBottom: "1px solid #222", color: "#888", textAlign: "left" }}>
                  <th style={{ padding: "12px" }}>Image</th>
                  <th style={{ padding: "12px" }}>Product Name</th>
                  <th style={{ padding: "12px" }}>Price</th>
                  <th style={{ padding: "12px" }}>Availability Status</th>
                  <th style={{ padding: "12px" }}>Adjust Stock Units</th>
                  <th style={{ padding: "12px" }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {products.map((p) => {
                  const stock = p.stock !== undefined ? p.stock : 10;
                  const imgs = extractImageList(p).map(getImageUrl).filter(Boolean);
                  const imgSrc = imgs[0] || "";
                  const isHighlighted = highlightedId === p._id;

                  return (
                    <tr
                      key={p._id}
                      ref={(el) => {
                        rowRefs.current[p._id] = el;
                      }}
                      style={{
                        borderBottom: "1px solid #1a1a1a",
                        backgroundColor: isHighlighted ? "#1f1f23" : "transparent",
                        outline: isHighlighted ? "1px solid #ffffff" : "none",
                      }}
                    >
                      <td style={{ padding: "12px" }}>
                        <button
                          type="button"
                          onClick={() => openDetailsModal(p)}
                          style={{
                            padding: "3px",
                            border: "1px solid #333",
                            background: "#18181b",
                            borderRadius: "6px",
                            cursor: "pointer",
                            width: "56px",
                            height: "56px",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            overflow: "hidden",
                            boxSizing: "border-box",
                          }}
                        >
                          {imgSrc ? (
                            <img
                              src={imgSrc}
                              alt={p.name || p.title}
                              style={{
                                width: "100%",
                                height: "100%",
                                objectFit: "contain",
                                objectPosition: "center",
                                display: "block",
                              }}
                            />
                          ) : (
                            <span style={{ color: "#666", fontSize: "11px" }}>No Img</span>
                          )}
                        </button>
                      </td>
                      <td style={{ padding: "12px" }}>
                        <button
                          type="button"
                          onClick={() => openDetailsModal(p)}
                          style={{
                            background: "transparent",
                            border: "none",
                            padding: 0,
                            fontWeight: "bold",
                            color: "#fff",
                            cursor: "pointer",
                            textDecoration: "underline",
                            textAlign: "left",
                          }}
                        >
                          {p.name || p.title}
                        </button>
                      </td>
                      <td style={{ padding: "12px", color: "#fff" }}>
                        ${Number(p.price || 0).toFixed(2)}
                      </td>
                      <td style={{ padding: "12px" }}>
                        <span
                          style={{
                            padding: "4px 10px",
                            borderRadius: "4px",
                            fontSize: "11px",
                            fontWeight: "bold",
                            background:
                              stock === 0
                                ? "rgba(239,68,68,0.15)"
                                : stock <= 5
                                ? "rgba(234,179,8,0.15)"
                                : "rgba(34,197,94,0.15)",
                            color:
                              stock === 0 ? "#ef4444" : stock <= 5 ? "#eab308" : "#22c55e",
                          }}
                        >
                          {stock === 0
                            ? "OUT OF STOCK"
                            : stock <= 5
                            ? `LOW STOCK (${stock})`
                            : `IN STOCK (${stock})`}
                        </span>
                      </td>
                      <td style={{ padding: "12px" }}>
                        <input
                          type="number"
                          min="0"
                          value={stock}
                          onChange={(e) => handleStockUpdate(p._id, e.target.value)}
                          style={{
                            background: "#000",
                            color: "#fff",
                            border: "1px solid #333",
                            padding: "6px 10px",
                            borderRadius: "4px",
                            width: "75px",
                            textAlign: "center",
                          }}
                        />
                      </td>
                      <td style={{ padding: "12px" }}>
                        <select
                          aria-label={`Actions for ${p.name || p.title}`}
                          value=""
                          onChange={(e) => handleActionSelect(p, e.target.value)}
                          style={{
                            background: "#000",
                            color: "#fff",
                            border: "1px solid #333",
                            padding: "6px 10px",
                            borderRadius: "4px",
                            fontSize: "12px",
                            cursor: "pointer",
                          }}
                        >
                          <option value="" disabled>
                            Select Action
                          </option>
                          <option value="details">View Details</option>
                          <option value="edit">Edit</option>
                          <option value="delete">Delete</option>
                        </select>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {detailProduct && (
          <div
            onClick={closeDetailsModal}
            style={{
              position: "fixed",
              inset: 0,
              backgroundColor: "rgba(0,0,0,0.8)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              zIndex: 2000,
              padding: "20px",
            }}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                width: "100%",
                maxWidth: "640px",
                maxHeight: "92vh",
                overflowY: "auto",
                backgroundColor: "#111111",
                border: "1px solid #3f3f46",
                borderRadius: "10px",
                padding: "20px",
                color: "#f5f5f5",
                boxSizing: "border-box",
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
                <div>
                  <div style={{ fontSize: "11px", color: "#a1a1aa", textTransform: "uppercase" }}>
                    Inventory Product Details
                  </div>
                  <h2 style={{ margin: "4px 0 0", fontSize: "20px" }}>
                    {detailProduct.name || detailProduct.title}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={closeDetailsModal}
                  style={{
                    background: "transparent",
                    color: "#e4e4e7",
                    border: "1px solid #3f3f46",
                    borderRadius: "6px",
                    padding: "6px 12px",
                    cursor: "pointer",
                  }}
                >
                  Close
                </button>
              </div>

              {activeDetailImage ? (
                <div
                  style={{
                    width: "100%",
                    height: "360px",
                    backgroundColor: "#18181b",
                    borderRadius: "8px",
                    border: "1px solid #27272a",
                    padding: "10px",
                    marginBottom: "12px",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    overflow: "hidden",
                    boxSizing: "border-box",
                  }}
                >
                  <img
                    src={activeDetailImage}
                    alt={detailProduct.name || detailProduct.title}
                    style={{
                      width: "100%",
                      height: "100%",
                      objectFit: "contain",
                      objectPosition: "center",
                      display: "block",
                    }}
                  />
                </div>
              ) : (
                <div
                  style={{
                    height: "200px",
                    borderRadius: "8px",
                    border: "1px dashed #3f3f46",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    color: "#71717a",
                    marginBottom: "12px",
                  }}
                >
                  No product image available
                </div>
              )}

              {detailImages.length > 1 && (
                <div style={{ display: "flex", gap: "8px", marginBottom: "14px", flexWrap: "wrap" }}>
                  {detailImages.map((src, i) => (
                    <button
                      key={`${src}-${i}`}
                      type="button"
                      onClick={() => setActiveDetailImage(src)}
                      style={{
                        padding: "2px",
                        border: activeDetailImage === src ? "2px solid #fff" : "1px solid #3f3f46",
                        borderRadius: "6px",
                        overflow: "hidden",
                        background: "#18181b",
                        cursor: "pointer",
                        width: "60px",
                        height: "60px",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        boxSizing: "border-box",
                      }}
                    >
                      <img
                        src={src}
                        alt={`Preview ${i + 1}`}
                        style={{
                          width: "100%",
                          height: "100%",
                          objectFit: "contain",
                          display: "block",
                        }}
                      />
                    </button>
                  ))}
                </div>
              )}

              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "1fr 1fr",
                  gap: "8px 16px",
                  marginBottom: "12px",
                  fontSize: "14px",
                }}
              >
                <div><strong>Category:</strong> {detailProduct.category || "Fashion"}</div>
                <div><strong>Price:</strong> ${Number(detailProduct.price || 0).toFixed(2)}</div>
                <div><strong>Stock:</strong> {detailProduct.stock ?? 0} units</div>
                <div><strong>Material:</strong> {detailProduct.material || detailProduct.fabric || "N/A"}</div>
                <div><strong>Color:</strong> {detailProduct.color || "N/A"}</div>
                <div>
                  <strong>Sizes:</strong>{" "}
                  {Array.isArray(detailProduct.sizes) && detailProduct.sizes.length
                    ? detailProduct.sizes.join(", ")
                    : "N/A"}
                </div>
              </div>

              <p style={{ margin: "0 0 16px", fontSize: "13px", color: "#d4d4d8", lineHeight: 1.55 }}>
                {detailProduct.description || "No description available."}
              </p>

              <div style={{ display: "flex", justifyContent: "space-between", gap: "10px", flexWrap: "wrap" }}>
                <Link
                  to={`/product/${detailProduct._id}`}
                  style={{
                    color: "#e4e4e7",
                    border: "1px solid #3f3f46",
                    borderRadius: "6px",
                    padding: "8px 14px",
                    fontSize: "12px",
                    textDecoration: "none",
                  }}
                >
                  Open Storefront Details Page
                </Link>

                <button
                  type="button"
                  onClick={() => {
                    const target = detailProduct;
                    closeDetailsModal();
                    openEditProduct(target);
                  }}
                  style={{
                    background: "#ffffff",
                    color: "#000000",
                    border: "none",
                    borderRadius: "6px",
                    padding: "8px 14px",
                    fontWeight: 700,
                    fontSize: "12px",
                    cursor: "pointer",
                  }}
                >
                  Edit Product
                </button>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}