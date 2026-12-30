import { useEffect, useState } from "react";
import { useParams, Link, useNavigate } from "react-router-dom";
import { useDispatch, useSelector } from "react-redux";
import { toast } from "react-toastify";
import Sidebar from "../components/Sidebar";
import { addToCart } from "../redux/cartSlice";
import API from "../services/api";
import { getProductSizes } from "../utils/productSizes";

const BACKEND_URL = "http://127.0.0.1:5000";

function resolveImageUrl(imagePath) {
  if (!imagePath) return "";
  if (imagePath.startsWith("http") || imagePath.startsWith("blob:")) {
    return imagePath;
  }
  const normalized = String(imagePath).replace(/\\/g, "/");
  return `${BACKEND_URL}${normalized.startsWith("/") ? "" : "/"}${normalized}`;
}

function ProductDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const cartItems = useSelector((state) => state.cart?.items || []);

  const [product, setProduct] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selectedSize, setSelectedSize] = useState("");
  const [quantity, setQuantity] = useState(1);
  const [added, setAdded] = useState(false);

  useEffect(() => {
    let isMounted = true;

    const fetchProduct = async () => {
      try {
        setLoading(true);
        setError("");
        setProduct(null);

        const { data } = await API.get(`/products/${id}`, {
          skipErrorToast: true,
        });

        // Support common API response shapes: { product }, { data }, or direct object
        const fetched =
          data?.product && typeof data.product === "object"
            ? data.product
            : data?.data && typeof data.data === "object"
            ? data.data
            : data;

        const hasValidProduct =
          fetched &&
          typeof fetched === "object" &&
          (fetched._id || fetched.id || fetched.name || fetched.title);

        if (!isMounted) return;

        if (hasValidProduct) {
          setProduct(fetched);
          const availableSizes = getProductSizes(fetched);
          setSelectedSize(availableSizes[0] || "");
        } else {
          setError("Product not found.");
        }
      } catch (err) {
        if (!isMounted) return;
        const message =
          err?.response?.data?.message ||
          err?.message ||
          "Failed to load product details.";
        setError(message);
      } finally {
        if (isMounted) setLoading(false);
      }
    };

    if (id) {
      fetchProduct();
    } else {
      setError("No product ID provided.");
      setLoading(false);
    }

    return () => {
      isMounted = false;
    };
  }, [id]);

  const productId = product?._id ?? product?.id ?? id;
  const productName = product?.name || product?.title || "Untitled Product";
  const productPrice = Number(product?.price ?? 0);
  const productCategory = product?.category || "General";
  const rawImage =
    product?.image ||
    (Array.isArray(product?.images) ? product.images[0] : "");
  const productImage = resolveImageUrl(rawImage);
  const sizes = product ? getProductSizes(product) : [];
  const hasSizes = sizes.length > 0;

  useEffect(() => {
    if (!product) return;
    if (!hasSizes) {
      setSelectedSize("");
    } else if (!sizes.includes(selectedSize)) {
      setSelectedSize(sizes[0]);
    }
  }, [product, sizes, hasSizes, selectedSize]);

  const rawStock = Number(product?.stock ?? product?.countInStock ?? 0);
  const stock = Number.isFinite(rawStock) && rawStock >= 0 ? rawStock : 0;

  const existingCartItem = product
    ? cartItems.find(
        (item) =>
          String(item._id ?? item.id) === String(productId) &&
          (!hasSizes || !item.size || item.size === selectedSize)
      )
    : null;

  const currentInCartQty = existingCartItem
    ? Number(existingCartItem.quantity ?? existingCartItem.qty ?? 1)
    : 0;
  const remainingStock = Math.max(0, stock - currentInCartQty);

  useEffect(() => {
    setQuantity((prev) => {
      if (remainingStock <= 0) return 1;
      return Math.min(Math.max(1, prev), remainingStock);
    });
  }, [remainingStock]);

  const handleAddToCart = () => {
    if (!product) return;

    if (hasSizes && !selectedSize) {
      toast.error("Please select a size before adding to bag.");
      return;
    }

    if (stock <= 0) {
      toast.error(`${productName} is out of stock.`);
      return;
    }

    if (remainingStock <= 0) {
      toast.warning(
        `Only ${stock} in stock. Max quantity already in your bag.`
      );
      return;
    }

    const qtyToAdd = Math.min(quantity, remainingStock);

    dispatch(
      addToCart({
        ...product,
        _id: productId,
        id: productId,
        name: productName,
        price: productPrice,
        category: productCategory,
        image: productImage,
        ...(hasSizes ? { size: selectedSize, sizes } : { size: "", sizes: [] }),
        stock,
        quantity: qtyToAdd,
      })
    );

    setAdded(true);
    setQuantity(1);

    setTimeout(() => {
      setAdded(false);
    }, 2000);
  };

  return (
    <div
      className="dashboard-layout"
      style={{ width: "100%", overflowX: "hidden" }}
    >
      <Sidebar />

      <main
        className="main-content"
        style={{
          marginLeft: "260px",
          width: "calc(100% - 260px)",
          paddingBottom: "90px",
          boxSizing: "border-box",
        }}
      >
        <header className="page-header">
          <div>
            <div className="sub-heading">Product Details</div>
            <h2>Item #{id}</h2>
          </div>

          <button
            type="button"
            onClick={() => navigate(-1)}
            className="soft-pill"
            style={{ cursor: "pointer" }}
          >
            ← Back
          </button>
        </header>

        {loading ? (
          <div className="admin-loading">Loading product details...</div>
        ) : error || !product ? (
          <div
            className="content-card"
            style={{ padding: "36px", textAlign: "center" }}
          >
            <h2 style={{ marginBottom: "10px" }}>Product Unavailable</h2>
            <p style={{ marginBottom: "20px", color: "#52525b" }}>
              {error || "Could not find this product."}
            </p>
            <Link to="/shop" className="hero-btn" style={{ marginTop: 0 }}>
              Back to Shop
            </Link>
          </div>
        ) : (
          <div
            className="content-card"
            style={{
              display: "grid",
              gridTemplateColumns: "1fr 1fr",
              gap: "40px",
              padding: "36px",
            }}
          >
            <div
              style={{
                borderRadius: "8px",
                overflow: "hidden",
                backgroundColor: "#f4f4f5",
                height: "500px",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              {productImage ? (
                <img
                  src={productImage}
                  alt={productName}
                  style={{
                    width: "100%",
                    height: "100%",
                    objectFit: "contain",
                    objectPosition: "center",
                    display: "block",
                  }}
                />
              ) : (
                <span style={{ color: "#71717a", fontSize: "14px" }}>
                  No Image Available
                </span>
              )}
            </div>

            <div
              style={{
                display: "flex",
                flexDirection: "column",
                justifyContent: "center",
              }}
            >
              <small
                style={{
                  color: "#71717a",
                  fontWeight: 800,
                  letterSpacing: "1.5px",
                }}
              >
                {productCategory}
                {product.sku ? ` • SKU: ${product.sku}` : ""}
              </small>

              <h1
                style={{
                  fontSize: "28px",
                  fontWeight: 900,
                  textTransform: "uppercase",
                  margin: "10px 0",
                }}
              >
                {productName}
              </h1>

              <div
                style={{
                  fontSize: "24px",
                  fontWeight: 900,
                  marginBottom: "14px",
                }}
              >
                ${productPrice.toFixed(2)}
              </div>

              <div
                style={{
                  fontSize: "12px",
                  fontWeight: 800,
                  textTransform: "uppercase",
                  letterSpacing: "1px",
                  marginBottom: "18px",
                  color: stock > 0 ? "#111111" : "#cc0000",
                }}
              >
                {stock > 0
                  ? `${stock} in stock (${currentInCartQty} in bag, ${remainingStock} available to add)`
                  : "Out of stock"}
              </div>

              {product.description && (
                <p
                  style={{
                    color: "#52525b",
                    marginBottom: "24px",
                    lineHeight: "1.6",
                  }}
                >
                  {product.description}
                </p>
              )}

              {hasSizes && (
                <div style={{ marginBottom: "24px" }}>
                  <label
                    style={{
                      display: "block",
                      fontSize: "11px",
                      fontWeight: 800,
                      textTransform: "uppercase",
                      marginBottom: "8px",
                    }}
                  >
                    Select Size: {selectedSize}
                  </label>

                  <div
                    style={{
                      display: "flex",
                      gap: "10px",
                      flexWrap: "wrap",
                    }}
                  >
                    {sizes.map((size) => (
                      <button
                        type="button"
                        key={size}
                        onClick={() => setSelectedSize(size)}
                        style={{
                          minWidth: "64px",
                          height: "42px",
                          padding: "0 12px",
                          border: "1px solid #0f0f0f",
                          background:
                            selectedSize === size ? "#0f0f0f" : "#ffffff",
                          color:
                            selectedSize === size ? "#ffffff" : "#0f0f0f",
                          fontWeight: 800,
                          cursor: "pointer",
                          borderRadius: "6px",
                        }}
                      >
                        {size}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {remainingStock > 0 && (
                <div style={{ marginBottom: "24px" }}>
                  <label
                    style={{
                      display: "block",
                      fontSize: "11px",
                      fontWeight: 800,
                      textTransform: "uppercase",
                      marginBottom: "8px",
                    }}
                  >
                    Quantity (Max {remainingStock}):
                  </label>

                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "12px",
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                      disabled={quantity <= 1}
                      style={{
                        width: "38px",
                        height: "38px",
                        border: "1px solid #0f0f0f",
                        background: "#ffffff",
                        color: "#0f0f0f",
                        fontWeight: 800,
                        cursor: quantity <= 1 ? "not-allowed" : "pointer",
                        opacity: quantity <= 1 ? 0.4 : 1,
                        borderRadius: "6px",
                      }}
                    >
                      -
                    </button>

                    <span
                      style={{
                        fontWeight: 800,
                        minWidth: "24px",
                        textAlign: "center",
                      }}
                    >
                      {quantity}
                    </span>

                    <button
                      type="button"
                      onClick={() =>
                        setQuantity((q) => Math.min(remainingStock, q + 1))
                      }
                      disabled={quantity >= remainingStock}
                      style={{
                        width: "38px",
                        height: "38px",
                        border: "1px solid #0f0f0f",
                        background: "#ffffff",
                        color: "#0f0f0f",
                        fontWeight: 800,
                        cursor:
                          quantity >= remainingStock ? "not-allowed" : "pointer",
                        opacity: quantity >= remainingStock ? 0.4 : 1,
                        borderRadius: "6px",
                      }}
                    >
                      +
                    </button>
                  </div>
                </div>
              )}

              <div
                style={{
                  display: "flex",
                  gap: "14px",
                  flexWrap: "wrap",
                }}
              >
                <button
                  type="button"
                  onClick={handleAddToCart}
                  disabled={remainingStock <= 0}
                  className="auth-submit"
                  style={{
                    flex: 1,
                    marginTop: 0,
                    opacity: remainingStock <= 0 ? 0.45 : 1,
                    cursor: remainingStock <= 0 ? "not-allowed" : "pointer",
                  }}
                >
                  {stock <= 0
                    ? "OUT OF STOCK"
                    : remainingStock <= 0
                    ? "MAX STOCK IN BAG"
                    : added
                    ? "ADDED TO BAG ✓"
                    : hasSizes
                    ? `ADD (${selectedSize}) TO BAG`
                    : "ADD TO BAG"}
                </button>

                <Link
                  to="/cart"
                  className="hero-btn"
                  style={{
                    marginTop: 0,
                    textAlign: "center",
                  }}
                >
                  Go to Bag
                </Link>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

export default ProductDetail;