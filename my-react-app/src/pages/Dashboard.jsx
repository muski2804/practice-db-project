import { useState, useEffect, useMemo, useCallback } from "react";
import { useNavigate, Link } from "react-router-dom";
import { useDispatch } from "react-redux";
import toast from "react-hot-toast";
import api from "../api/axios";
import Sidebar from "../components/Sidebar";
import { addToCart } from "../redux/cartSlice";

const BACKEND_URL = "http://127.0.0.1:5000";
const DEFAULT_SIZES = ["Small", "Medium", "Large", "XL"];

const TWENTY_ITEMS = [
  { name: "Noir Pleated Trousers", price: 89, category: "Clothing", stock: 40, sizes: [...DEFAULT_SIZES], color: "#1c1917", description: "Relaxed-fit pleated trousers with crisp front creases and a clean minimalist drape." },
  { name: "Alabaster Silk Shirt", price: 95, category: "Clothing", stock: 30, sizes: [...DEFAULT_SIZES], color: "#f5f5f4", description: "Lustrous alabaster button-down shirt crafted with a smooth, breathable finish." },
  { name: "Slate Wool Trench Coat", price: 210, category: "Fashion", stock: 15, sizes: [...DEFAULT_SIZES], color: "#475569", description: "Full-length slate trench silhouette designed for layered structure and cool weather." },
  { name: "Charcoal Ribbed Knit", price: 74, category: "Clothing", stock: 35, sizes: [...DEFAULT_SIZES], color: "#27272a", description: "Fine-gauge charcoal knit top with subtle rib texture and a close modern fit." },
  { name: "Ivory Structured Tote", price: 120, category: "Accessories", stock: 20, sizes: [...DEFAULT_SIZES], color: "#fafaf9", description: "Architectural ivory tote bag with reinforced handles and spacious daily interior." },
  { name: "Monochrome Oversized Tee", price: 42, category: "Clothing", stock: 60, sizes: [...DEFAULT_SIZES], color: "#3f3f46", description: "Heavyweight monochrome cotton jersey tee with a boxy, contemporary cut." },
  { name: "Onyx Cropped Leather Jacket", price: 245, category: "Fashion", stock: 12, sizes: [...DEFAULT_SIZES], color: "#09090b", description: "Cropped onyx jacket featuring clean seams, minimal hardware, and sharp proportions." },
  { name: "Ash Wide-Leg Linen Pants", price: 92, category: "Clothing", stock: 32, sizes: [...DEFAULT_SIZES], color: "#a1a1aa", description: "Breathable ash-toned wide-leg trousers made for effortless warm-weather movement." },
  { name: "Pearl Satin Midi Skirt", price: 105, category: "Clothing", stock: 24, sizes: [...DEFAULT_SIZES], color: "#e4e4e7", description: "Fluid pearl-toned satin midi skirt with a soft sheen and bias-cut movement." },
  { name: "Graphite Mock-Neck Sweater", price: 79, category: "Clothing", stock: 28, sizes: [...DEFAULT_SIZES], color: "#334155", description: "Minimalist graphite mock-neck pullover with ribbed cuffs and hem." },
  { name: "Jet Minimalist Chelsea Boots", price: 165, category: "Shoes", stock: 18, sizes: [...DEFAULT_SIZES], color: "#18181b", description: "Sleek jet ankle boots with elastic side panels and a durable low-profile sole." },
  { name: "Chalk Poplin Button-Down", price: 68, category: "Clothing", stock: 45, sizes: [...DEFAULT_SIZES], color: "#f4f4f5", description: "Crisp chalk poplin shirt tailored for clean tuck-ins or casual layering." },
  { name: "Smoke Double-Breasted Coat", price: 230, category: "Fashion", stock: 14, sizes: [...DEFAULT_SIZES], color: "#52525b", description: "Double-breasted smoke coat with wide lapels and structured shoulders." },
  { name: "Stone Tailored Shorts", price: 64, category: "Clothing", stock: 30, sizes: [...DEFAULT_SIZES], color: "#d6d3d1", description: "Mid-thigh stone tailored shorts finished with clean welt pockets and sharp lines." },
  { name: "Eclipse Cashmere Cardigan", price: 158, category: "Clothing", stock: 16, sizes: [...DEFAULT_SIZES], color: "#1e293b", description: "Soft eclipse-toned knit cardigan with tonal buttons and a refined drape." },
  { name: "Silver Architectural Cuff", price: 54, category: "Accessories", stock: 50, sizes: [...DEFAULT_SIZES], color: "#cbd5e1", description: "Sculpted silver-tone cuff bracelet with a smooth, high-polish minimalist profile." },
  { name: "Carbon Slim Ankle Jeans", price: 84, category: "Clothing", stock: 38, sizes: [...DEFAULT_SIZES], color: "#262626", description: "Washed carbon denim cut to a slim ankle length for a clean silhouette." },
  { name: "Snow Sculpted Crossbody Bag", price: 112, category: "Accessories", stock: 22, sizes: [...DEFAULT_SIZES], color: "#ffffff", description: "Compact snow-white crossbody bag with an adjustable strap and structured form." },
  { name: "Shadow Pointed Slingbacks", price: 135, category: "Shoes", stock: 19, sizes: [...DEFAULT_SIZES], color: "#57534e", description: "Pointed-toe shadow slingback flats with a sleek strap and refined heel height." },
];

function resolveProductImage(img) {
  if (!img) return "";
  if (img.startsWith("http://") || img.startsWith("https://")) return img;
  const normalized = String(img).replace(/\\/g, "/");
  return `${BACKEND_URL}${normalized.startsWith("/") ? "" : "/"}${normalized}`;
}

function getProductSizes(product) {
  if (Array.isArray(product?.sizes) && product.sizes.length > 0) {
    return product.sizes;
  }
  return DEFAULT_SIZES;
}

function createDistinctPngFile(index, label, bgColor) {
  const canvas = document.createElement("canvas");
  canvas.width = 300;
  canvas.height = 300;
  const ctx = canvas.getContext("2d");

  ctx.fillStyle = bgColor;
  ctx.fillRect(0, 0, 300, 300);

  const lightBg = [
    "#ffffff",
    "#fafaf9",
    "#f5f5f4",
    "#f4f4f5",
    "#e4e4e7",
    "#d6d3d1",
    "#cbd5e1",
  ].includes(bgColor);

  ctx.fillStyle = lightBg ? "#111111" : "#ffffff";
  ctx.font = "bold 18px sans-serif";
  ctx.fillText(`#${String(index + 1).padStart(2, "0")} NOVACHIC`, 24, 50);

  ctx.font = "14px sans-serif";
  ctx.fillText(label.slice(0, 26), 24, 150);

  return new Promise((resolve) => {
    canvas.toBlob((blob) => {
      resolve(
        new File([blob], `novachic-${String(index + 1).padStart(2, "0")}.png`, {
          type: "image/png",
        })
      );
    }, "image/png");
  });
}

function getCurrentUserInfo() {
  let parsedUser = null;
  try {
    const raw = localStorage.getItem("user");
    parsedUser = raw ? JSON.parse(raw) : null;
  } catch {
    parsedUser = null;
  }

  const id = String(
    parsedUser?._id ||
      parsedUser?.id ||
      localStorage.getItem("userId") ||
      ""
  ).trim();

  const email = String(
    parsedUser?.email ||
      localStorage.getItem("email") ||
      ""
  )
    .trim()
    .toLowerCase();

  const username = String(
    parsedUser?.username ||
      parsedUser?.name ||
      localStorage.getItem("username") ||
      "Member"
  ).trim();

  return {
    id,
    email,
    username,
    usernameLower: username.toLowerCase(),
  };
}

function isOrderOwnedByUser(order, currentUser) {
  if (!order || !currentUser) return false;

  const orderUserId = String(
    order.userId?._id ||
      order.userId ||
      order.user?._id ||
      order.user ||
      ""
  ).trim();

  const orderEmail = String(
    order.email ||
      order.customerEmail ||
      order.user?.email ||
      order.shippingAddress?.email ||
      ""
  )
    .trim()
    .toLowerCase();

  const orderUsername = String(
    order.username ||
      order.customerName ||
      order.user?.username ||
      order.user?.name ||
      ""
  )
    .trim()
    .toLowerCase();

  if (currentUser.id && orderUserId) {
    return orderUserId === currentUser.id;
  }
  if (currentUser.email && orderEmail) {
    return orderEmail === currentUser.email;
  }
  if (
    currentUser.usernameLower &&
    currentUser.usernameLower !== "member" &&
    orderUsername
  ) {
    return orderUsername === currentUser.usernameLower;
  }

  return false;
}

export default function Dashboard() {
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const [orders, setOrders] = useState([]);
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [seeding, setSeeding] = useState(false);
  const [selectedSizes, setSelectedSizes] = useState({});

  const currentUser = useMemo(() => getCurrentUserInfo(), []);
  const username = currentUser.username || "Member";

  const redirectToShopCatalog = useCallback(() => {
    navigate("/shop", { replace: true });
  }, [navigate]);

  const fetchData = useCallback(async () => {
    try {
      setLoading(true);
      const [ordersRes, productsRes] = await Promise.allSettled([
        api.get("/orders"),
        api.get("/products"),
      ]);

      if (ordersRes.status === "fulfilled") {
        const oData = ordersRes.value.data;
        const allOrders = Array.isArray(oData)
          ? oData
          : oData?.orders || oData?.data || [];
        setOrders(allOrders.filter((order) => isOrderOwnedByUser(order, currentUser)));
      } else {
        setOrders([]);
      }

      if (productsRes.status === "fulfilled") {
        const pData = productsRes.value.data;
        const list = Array.isArray(pData)
          ? pData
          : pData?.products || pData?.data || pData?.items || [];
        setProducts(list.filter((p) => !p.isDeleted));
      }
    } catch {
      toast.error("Could not refresh dashboard data");
    } finally {
      setLoading(false);
    }
  }, [currentUser]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  useEffect(() => {
    window.__novaAfterOrderSuccess = redirectToShopCatalog;
    return () => {
      delete window.__novaAfterOrderSuccess;
    };
  }, [redirectToShopCatalog]);

  const handleSelectSize = (productKey, size) => {
    setSelectedSizes((prev) => ({ ...prev, [productKey]: size }));
  };

  const handleAddProductToCart = (product, productKey) => {
    const sizes = getProductSizes(product);
    const chosenSize = selectedSizes[productKey] || sizes[0] || "Small";
    const id = product._id || product.id || productKey;

    dispatch(
      addToCart({
        ...product,
        _id: id,
        id,
        name: product.name || product.title || "Item",
        price: Number(product.price || 0),
        image: resolveProductImage(product.image || product.images?.[0] || ""),
        size: chosenSize,
        sizes,
        quantity: 1,
      })
    );
  };

  const handleUpload20Items = async () => {
    if (seeding) return;
    setSeeding(true);
    let created = 0;

    try {
      for (let i = 0; i < TWENTY_ITEMS.length; i++) {
        const item = TWENTY_ITEMS[i];
        const file = await createDistinctPngFile(i, item.name, item.color);

        const formData = new FormData();
        formData.append("name", item.name);
        formData.append("price", String(item.price));
        formData.append("description", item.description);
        formData.append("category", item.category);
        formData.append("stock", String(item.stock));
        formData.append("sizes", JSON.stringify(item.sizes || DEFAULT_SIZES));
        formData.append("images", file);

        try {
          await api.post("/products", formData);
          created += 1;
        } catch (err) {
          console.error(`Failed on ${item.name}:`, err.response?.data || err.message);
        }
      }

      if (created > 0) {
        toast.success(`Uploaded ${created} items via Multer!`);
        await fetchData();
      } else {
        toast.error("Upload failed. Check that you are logged in as an admin.");
      }
    } finally {
      setSeeding(false);
    }
  };

  const stats = useMemo(() => {
    const now = new Date();
    const m = now.getMonth();
    const y = now.getFullYear();

    const monthlyUserOrders = orders.filter((o) => {
      if (!o.createdAt) return false;
      const d = new Date(o.createdAt);
      return !Number.isNaN(d.getTime()) && d.getMonth() === m && d.getFullYear() === y;
    });

    const groupedByOrderNo = new Map();

    for (const order of monthlyUserOrders) {
      const orderNo = String(
        order.orderNumber ??
          order.orderNo ??
          order.orderCode ??
          order._id ??
          ""
      ).trim();

      if (!orderNo) continue;

      const amount = Number(order.totalAmount ?? order.total ?? 0) || 0;

      if (groupedByOrderNo.has(orderNo)) {
        const existing = groupedByOrderNo.get(orderNo);
        existing.totalAmount += amount;
      } else {
        groupedByOrderNo.set(orderNo, {
          orderNo,
          totalAmount: amount,
        });
      }
    }

    const mergedOrders = Array.from(groupedByOrderNo.values());
    const monthlyRevenue = mergedOrders.reduce(
      (sum, o) => sum + o.totalAmount,
      0
    );

    return {
      monthlyCount: mergedOrders.length,
      monthlyRevenue,
      catalogCount: products.length,
    };
  }, [orders, products]);

  return (
    <div
      style={{
        display: "flex",
        minHeight: "100vh",
        width: "100%",
        maxWidth: "100%",
        overflowX: "hidden",
        background: "#000000",
        color: "#ffffff",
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
          boxSizing: "border-box",
          overflowX: "hidden",
        }}
      >
        <header
          style={{
            borderBottom: "1px solid #222222",
            paddingBottom: "20px",
            marginBottom: "25px",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: "16px",
            flexWrap: "wrap",
          }}
        >
          <div>
            <div style={{ color: "#888888", fontSize: "11px", letterSpacing: "2px", fontWeight: 700 }}>
              NOVACHIC DASHBOARD
            </div>
            <h2 style={{ margin: "4px 0 0 0", fontSize: "24px", fontWeight: 700 }}>
              Welcome, {username}
            </h2>
          </div>

          <button
            type="button"
            onClick={handleUpload20Items}
            disabled={seeding}
            style={{
              padding: "11px 18px",
              background: "#ffffff",
              color: "#000000",
              border: "none",
              borderRadius: "6px",
              fontWeight: 700,
              fontSize: "12px",
              cursor: seeding ? "not-allowed" : "pointer",
            }}
          >
            {seeding ? "Uploading 20 Items..." : "Add All 20 Items (Multer)"}
          </button>
        </header>

        {loading ? (
          <p style={{ color: "#888888" }}>Loading...</p>
        ) : (
          <>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
                gap: "18px",
                marginBottom: "30px",
              }}
            >
              <div style={{ background: "#111", border: "1px solid #27272a", borderRadius: "8px", padding: "20px" }}>
                <small style={{ color: "#a1a1aa", fontSize: "11px" }}>MONTHLY ORDERS</small>
                <h3 style={{ fontSize: "28px", margin: "8px 0 0 0" }}>{stats.monthlyCount}</h3>
              </div>

              <div style={{ background: "#111", border: "1px solid #27272a", borderRadius: "8px", padding: "20px" }}>
                <small style={{ color: "#a1a1aa", fontSize: "11px" }}>MONTHLY REVENUE</small>
                <h3 style={{ fontSize: "28px", margin: "8px 0 0 0", color: "#22c55e" }}>
                  ${stats.monthlyRevenue.toFixed(2)}
                </h3>
              </div>

              <div style={{ background: "#111", border: "1px solid #27272a", borderRadius: "8px", padding: "20px" }}>
                <small style={{ color: "#a1a1aa", fontSize: "11px" }}>CATALOG ITEMS</small>
                <h3 style={{ fontSize: "28px", margin: "8px 0 0 0", color: "#60a5fa" }}>
                  {stats.catalogCount}
                </h3>
              </div>
            </div>

            {products.length > 0 && (
              <section>
                <h3 style={{ margin: "0 0 16px 0", fontSize: "18px", fontWeight: 700 }}>
                  Quick Size & Bag Selection
                </h3>
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))",
                    gap: "16px",
                  }}
                >
                  {products.map((product, index) => {
                    const productKey = product._id || product.id || `prod-${index}`;
                    const sizes = getProductSizes(product);
                    const activeSize = selectedSizes[productKey] || sizes[0] || "Small";
                    const imgSrc = resolveProductImage(product.image || product.images?.[0] || "");
                    const isOutOfStock = Number(product.stock ?? 1) <= 0;

                    return (
                      <div
                        key={productKey}
                        style={{
                          background: "#111",
                          border: "1px solid #27272a",
                          borderRadius: "8px",
                          padding: "14px",
                          display: "flex",
                          flexDirection: "column",
                          justifyContent: "space-between",
                          gap: "10px",
                        }}
                      >
                        <div>
                          <Link
                            to={`/product/${product._id || product.id || ""}`}
                            style={{ textDecoration: "none", color: "inherit" }}
                          >
                            {imgSrc && (
                              <img
                                src={imgSrc}
                                alt={product.name || product.title || "Product"}
                                style={{
                                  width: "100%",
                                  height: "150px",
                                  objectFit: "cover",
                                  borderRadius: "6px",
                                  marginBottom: "10px",
                                  background: "#18181b",
                                }}
                              />
                            )}
                            <div style={{ fontWeight: 700, fontSize: "14px" }}>
                              {product.name || product.title}
                            </div>
                          </Link>
                          <div style={{ color: "#a1a1aa", fontSize: "13px", marginTop: "4px" }}>
                            ${Number(product.price || 0).toFixed(2)} • {product.category || "Clothing"}
                          </div>

                          <div style={{ display: "flex", gap: "5px", flexWrap: "wrap", marginTop: "10px" }}>
                            {sizes.map((size) => {
                              const selected = activeSize === size;
                              return (
                                <button
                                  type="button"
                                  key={size}
                                  onClick={() => handleSelectSize(productKey, size)}
                                  style={{
                                    padding: "4px 7px",
                                    fontSize: "11px",
                                    fontWeight: 700,
                                    borderRadius: "4px",
                                    border: "1px solid #3f3f46",
                                    background: selected ? "#ffffff" : "#000000",
                                    color: selected ? "#000000" : "#e4e4e7",
                                    cursor: "pointer",
                                  }}
                                >
                                  {size}
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        <button
                          type="button"
                          disabled={isOutOfStock}
                          onClick={() => handleAddProductToCart(product, productKey)}
                          style={{
                            width: "100%",
                            padding: "9px 12px",
                            background: isOutOfStock ? "#27272a" : "#ffffff",
                            color: isOutOfStock ? "#71717a" : "#000000",
                            border: "none",
                            borderRadius: "6px",
                            fontWeight: 700,
                            fontSize: "11px",
                            cursor: isOutOfStock ? "not-allowed" : "pointer",
                          }}
                        >
                          {isOutOfStock ? "OUT OF STOCK" : `ADD TO CART (${activeSize})`}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}
          </>
        )}
      </main>
    </div>
  );
}