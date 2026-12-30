// src/components/CartAddedBanner.jsx
import { useEffect } from "react";
import { useDispatch, useSelector } from "react-redux";
import { Link } from "react-router-dom";
import { clearCartBanner } from "../redux/cartSlice";

export default function CartAddedBanner() {
  const dispatch = useDispatch();
  const banner = useSelector((state) => state.cart.lastAddedBanner);

  useEffect(() => {
    if (!banner) return;
    const timer = setTimeout(() => {
      dispatch(clearCartBanner());
    }, 3500);
    return () => clearTimeout(timer);
  }, [banner, dispatch]);

  if (!banner) return null;

  return (
    <div
      style={{
        position: "fixed",
        bottom: "20px",
        right: "20px",
        zIndex: 9999,
        background: "#0f0f0f",
        color: "#ffffff",
        border: "1px solid #27272a",
        borderRadius: "8px",
        padding: "14px 18px",
        display: "flex",
        alignItems: "center",
        gap: "14px",
        boxShadow: "0 12px 28px rgba(0, 0, 0, 0.25)",
        maxWidth: "420px",
      }}
    >
      <span style={{ fontSize: "13px", fontWeight: 600 }}>{banner}</span>
      <Link
        to="/cart"
        onClick={() => dispatch(clearCartBanner())}
        style={{
          background: "#ffffff",
          color: "#0f0f0f",
          padding: "6px 12px",
          borderRadius: "4px",
          fontSize: "11px",
          fontWeight: 800,
          textTransform: "uppercase",
          whiteSpace: "nowrap",
        }}
      >
        View Bag
      </Link>
      <button
        type="button"
        onClick={() => dispatch(clearCartBanner())}
        style={{
          background: "transparent",
          color: "#a1a1aa",
          border: "none",
          cursor: "pointer",
          fontSize: "16px",
          lineHeight: 1,
        }}
        aria-label="Close banner"
      >
        ×
      </button>
    </div>
  );
}