import { Link } from "react-router-dom";

function NotFound() {
  return (
    <div
      style={{
        minHeight: "100vh",
        background: "#0f0f0f",
        color: "#ffffff",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        textAlign: "center",
        padding: "20px",
      }}
    >
      <h1
        style={{
          fontSize: "clamp(80px, 15vw, 160px)",
          fontWeight: 900,
          margin: 0,
          letterSpacing: "-4px",
          lineHeight: 0.9,
        }}
      >
        404
      </h1>
      <h2
        style={{
          fontSize: "20px",
          fontWeight: 800,
          letterSpacing: "3px",
          textTransform: "uppercase",
          margin: "20px 0 10px",
        }}
      >
        PAGE OUT OF STOCK
      </h2>
      <p style={{ color: "#71717a", maxWidth: "360px", marginBottom: "30px", fontSize: "14px" }}>
        The page you are looking for has been moved or does not exist in our system.
      </p>
      <Link to="/" className="hero-btn" style={{ marginTop: 0 }}>
        RETURN TO HOME
      </Link>
    </div>
  );
}

export default NotFound;