import { useState, useEffect, useCallback } from "react";
import { Link } from "react-router-dom";
import { useDispatch } from "react-redux";
import Sidebar from "../components/Sidebar";
import { addToCart } from "../redux/cartSlice";
import { getProductSizes } from "../utils/productSizes";
import { BACKEND_URL } from "../config.js";

const API_BASE_URL = BACKEND_URL;

const resolveRawImage = (product) => {
  if (!product) return "";
  if (typeof product.image === "string" && product.image.trim()) {
    return product.image.trim();
  }
  if (Array.isArray(product.images)) {
    const firstValid = product.images.find(
      (entry) => typeof entry === "string" && entry.trim()
    );
    if (firstValid) return firstValid.trim();
  }
  return "";
};

const getImageUrl = (img, cacheKey = "") => {
  if (!img) return "";

  let baseUrl = String(img).trim();
  if (
    !baseUrl.startsWith("http://") &&
    !baseUrl.startsWith("https://") &&
    !baseUrl.startsWith("blob:")
  ) {
    const normalized = baseUrl.replace(/\\/g, "/");
    baseUrl = `${API_BASE_URL}${normalized.startsWith("/") ? "" : "/"}${normalized}`;
  }

  if (cacheKey) {
    const separator = baseUrl.includes("?") ? "&" : "?";
    return `${baseUrl}${separator}v=${encodeURIComponent(cacheKey)}`;
  }

  return baseUrl;
};

export default function Shop() {
  const dispatch = useDispatch();

  const [products, setProducts] = useState([]);
  const [selectedCategory, setSelectedCategory] = useState("ALL");
  const [selectedSizes, setSelectedSizes] = useState({});
  const [brokenImageIds, setBrokenImageIds] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [addedKey, setAddedKey] = useState(null);

  const loadProducts = useCallback(async (signal) => {
    try {
      setLoading(true);
      setError("");

      const res = await fetch(`${API_BASE_URL}/api/products`, {
        cache: "no-store",
        signal,
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.message || "Failed to load products");
      }

      const list = Array.isArray(data) ? data : data.products || [];

      if (!signal?.aborted) {
        setProducts(list.filter((p) => !p.isDeleted));
        setBrokenImageIds({});
      }
    } catch (err) {
      if (!signal?.aborted && err.name !== "AbortError") {
        setError(err.message);
      }
    } finally {
      if (!signal?.aborted) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    loadProducts(controller.signal);
    return () => controller.abort();
  }, [loadProducts]);

  const categories = [
    "ALL",
    ...Array.from(
      new Set(
        products
          .map((p) => (typeof p.category === "string" ? p.category.trim() : ""))
          .filter(Boolean)
      )
    ),
  ];

  const visibleProducts =
    selectedCategory === "ALL"
      ? products
      : products.filter(
          (p) =>
            String(p.category || "").toLowerCase() ===
            String(selectedCategory).toLowerCase()
        );

  const handleSelectSize = (cardKey, size) => {
    setSelectedSizes((prev) => ({ ...prev, [cardKey]: size }));
  };

  const handleAddToCart = (product, cardKey) => {
    const productId = product._id ?? product.id ?? cardKey;
    const rawImage = resolveRawImage(product);
    const sizes = getProductSizes(product);
    const hasSizes = sizes.length > 0;
    const chosenSize = hasSizes ? selectedSizes[cardKey] || sizes[0] : "";

    const payload = {
      ...product,
      _id: productId,
      id: productId,
      name: product.name ?? product.title ?? "Item",
      price: Number(product.price ?? 0),
      image: getImageUrl(rawImage, product.updatedAt || ""),
      ...(hasSizes ? { size: chosenSize, sizes } : { size: "", sizes: [] }),
      quantity: 1,
    };

    dispatch(addToCart(payload));

    setAddedKey(cardKey);
    setTimeout(() => {
      setAddedKey((prev) => (prev === cardKey ? null : prev));
    }, 1000);
  };

  return (
    <div
      style={{
        display: "flex",
        minHeight: "100vh",
        width: "100%",
        maxWidth: "100%",
        overflowX: "hidden",
        backgroundColor: "#ffffff",
        color: "#000000",
        boxSizing: "border-box",
      }}
    >
      <Sidebar />

      <main
        style={{
          flex: 1,
          minWidth: 0,
          marginLeft: "260px",
          width: "calc(100% - 260px)",
          maxWidth: "100%",
          padding: "35px",
          backgroundColor: "#ffffff",
          color: "#000000",
          boxSizing: "border-box",
          overflowX: "hidden",
        }}
      >
        <header
          style={{
            borderBottom: "1px solid #e5e5e5",
            paddingBottom: "18px",
            marginBottom: "28px",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: "16px",
            flexWrap: "wrap",
          }}
        >
          <div style={{ minWidth: 0 }}>
            <div
              style={{
                fontSize: "11px",
                fontWeight: 800,
                letterSpacing: "2px",
                textTransform: "uppercase",
                color: "#666666",
              }}
            >
              NovaChic Collection
            </div>

            <h1
              style={{
                margin: "4px 0 0 0",
                fontSize: "24px",
                fontWeight: 900,
                letterSpacing: "-0.5px",
                textTransform: "uppercase",
                color: "#000000",
              }}
            >
              Featured Items
            </h1>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <select
              aria-label="Filter by category"
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              style={{
                padding: "8px 12px",
                borderRadius: "6px",
                border: "1px solid #d4d4d8",
                backgroundColor: "#ffffff",
                color: "#000000",
                fontSize: "12px",
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              {categories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat === "ALL" ? "All Categories" : cat}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => loadProducts()}
              style={{
                padding: "8px 12px",
                borderRadius: "6px",
                border: "1px solid #000000",
                backgroundColor: "#ffffff",
                color: "#000000",
                fontSize: "12px",
                fontWeight: 700,
                cursor: "pointer",
              }}
            >
              Refresh
            </button>
          </div>
        </header>

        {loading && (
          <p style={{ color: "#666666", fontSize: "14px" }}>Loading items...</p>
        )}

        {error && (
          <div
            style={{
              padding: "12px 16px",
              marginBottom: "20px",
              borderRadius: "6px",
              border: "1px solid #cc3333",
              backgroundColor: "#fff0f0",
              color: "#990000",
              fontSize: "13px",
            }}
          >
            {error}
          </div>
        )}

        {!loading && !error && visibleProducts.length === 0 && (
          <p style={{ color: "#666666", fontSize: "14px" }}>
            No products available right now.
          </p>
        )}

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))",
            gap: "20px",
            width: "100%",
            boxSizing: "border-box",
          }}
        >
          {visibleProducts.map((product, index) => {
            const rawId = product._id ?? product.id;
            const cardKey = rawId ?? `shop-item-${index}`;
            const rawImage = resolveRawImage(product);
            const imgSrc =
              !brokenImageIds[cardKey] && rawImage
                ? getImageUrl(rawImage, product.updatedAt || "")
                : "";

            const sizes = getProductSizes(product);
            const hasSizes = sizes.length > 0;
            const chosenSize = hasSizes ? selectedSizes[cardKey] || sizes[0] : "";
            const isAdded = addedKey === cardKey;
            const detailPath = rawId ? `/product/${rawId}` : null;

            const mediaAndTitle = (
              <>
                {imgSrc ? (
                  <div
                    style={{
                      width: "100%",
                      height: "260px",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      overflow: "hidden",
                      backgroundColor: "#f7f7f7",
                      borderRadius: "6px",
                      marginBottom: "12px",
                    }}
                  >
                    <img
                      src={imgSrc}
                      alt={product.name || product.title || "Product"}
                      onError={() =>
                        setBrokenImageIds((prev) => ({
                          ...prev,
                          [cardKey]: true,
                        }))
                      }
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
                      width: "100%",
                      height: "260px",
                      backgroundColor: "#f4f4f5",
                      borderRadius: "6px",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      marginBottom: "12px",
                      color: "#888888",
                      fontSize: "13px",
                    }}
                  >
                    No Image Available
                  </div>
                )}

                <h3
                  style={{
                    margin: "0 0 4px 0",
                    fontSize: "15px",
                    fontWeight: 700,
                    color: "#111111",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                  }}
                >
                  {product.name || product.title}
                </h3>
              </>
            );

            return (
              <div
                key={cardKey}
                style={{
                  minWidth: 0,
                  border: "1px solid #d4d4d8",
                  borderRadius: "8px",
                  padding: "16px",
                  backgroundColor: "#ffffff",
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "space-between",
                  gap: "12px",
                  boxSizing: "border-box",
                }}
              >
                <div style={{ minWidth: 0 }}>
                  {detailPath ? (
                    <Link
                      to={detailPath}
                      style={{ textDecoration: "none", color: "inherit", display: "block" }}
                    >
                      {mediaAndTitle}
                    </Link>
                  ) : (
                    mediaAndTitle
                  )}

                  <p
                    style={{
                      margin: 0,
                      fontSize: "14px",
                      fontWeight: 600,
                      color: "#333333",
                    }}
                  >
                    ${Number(product.price ?? 0).toFixed(2)}
                  </p>

                  {hasSizes && (
                    <div
                      style={{
                        display: "flex",
                        gap: "5px",
                        flexWrap: "wrap",
                        marginTop: "10px",
                      }}
                    >
                      {sizes.map((size) => {
                        const active = chosenSize === size;
                        return (
                          <button
                            type="button"
                            key={size}
                            onClick={() => handleSelectSize(cardKey, size)}
                            style={{
                              padding: "4px 7px",
                              borderRadius: "4px",
                              border: "1px solid #111111",
                              backgroundColor: active ? "#111111" : "#ffffff",
                              color: active ? "#ffffff" : "#111111",
                              fontSize: "10px",
                              fontWeight: 800,
                              cursor: "pointer",
                            }}
                          >
                            {size}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => handleAddToCart(product, cardKey)}
                  style={{
                    width: "100%",
                    padding: "11px 14px",
                    backgroundColor: isAdded ? "#27272a" : "#000000",
                    color: "#ffffff",
                    border: "1px solid #000000",
                    borderRadius: "4px",
                    fontSize: "11px",
                    fontWeight: 800,
                    letterSpacing: "1.2px",
                    textTransform: "uppercase",
                    cursor: "pointer",
                  }}
                >
                  {isAdded
                    ? "Added"
                    : hasSizes
                    ? `Add to Cart (${chosenSize})`
                    : "Add to Cart"}
                </button>
              </div>
            );
          })}
        </div>
      </main>
    </div>
  );
}