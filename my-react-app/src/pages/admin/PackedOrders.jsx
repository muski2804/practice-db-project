// import { useEffect, useState } from "react";
// import axios from "axios";
// import { toast } from "react-toastify";
// import Sidebar from "../../components/Sidebar";

// const API_BASE = "http://127.0.0.1:5000";
// const ORDERS_API = `${API_BASE}/api/orders`;

// const ORDER_STATUSES = [
//   "Pending",
//   "Started Packing",
//   "Packed",
//   "Shipped",
//   "Delivered",
//   "Cancelled",
// ];

// const getStatusBadgeStyle = (status) => {
//   switch (status) {
//     case "Delivered":
//       return {
//         background: "rgba(34, 197, 94, 0.15)",
//         color: "#22c55e",
//         border: "1px solid rgba(34, 197, 94, 0.35)",
//       };
//     case "Shipped":
//       return {
//         background: "rgba(168, 85, 247, 0.15)",
//         color: "#c084fc",
//         border: "1px solid rgba(168, 85, 247, 0.35)",
//       };
//     case "Packed":
//       return {
//         background: "rgba(59, 130, 246, 0.15)",
//         color: "#60a5fa",
//         border: "1px solid rgba(59, 130, 246, 0.35)",
//       };
//     case "Started Packing":
//       return {
//         background: "rgba(234, 179, 8, 0.15)",
//         color: "#eab308",
//         border: "1px solid rgba(234, 179, 8, 0.35)",
//       };
//     case "Cancelled":
//       return {
//         background: "rgba(239, 68, 68, 0.15)",
//         color: "#ef4444",
//         border: "1px solid rgba(239, 68, 68, 0.35)",
//       };
//     default:
//       return {
//         background: "rgba(161, 161, 170, 0.15)",
//         color: "#d4d4d8",
//         border: "1px solid rgba(161, 161, 170, 0.35)",
//       };
//   }
// };

// export default function PackedOrders() {
//   const [orders, setOrders] = useState([]);
//   const [statusFilter, setStatusFilter] = useState("All");
//   const [updatingId, setUpdatingId] = useState(null);
//   const [loading, setLoading] = useState(true);

//   const getAuthHeaders = () => {
//     const token = localStorage.getItem("token");
//     return {
//       "Content-Type": "application/json",
//       ...(token && { Authorization: `Bearer ${token}` }),
//     };
//   };

//   const fetchOrders = async () => {
//     setLoading(true);
//     try {
//       const res = await axios.get(ORDERS_API, { headers: getAuthHeaders() });
//       const list = Array.isArray(res.data?.orders)
//         ? res.data.orders
//         : Array.isArray(res.data)
//         ? res.data
//         : [];
//       setOrders(list);
//     } catch (err) {
//       console.error("Error loading orders:", err);
//       toast.error(err.response?.data?.message || "Failed to load orders");
//     } finally {
//       setLoading(false);
//     }
//   };

//   useEffect(() => {
//     fetchOrders();
//   }, []);

//   const handleStatusChange = async (orderId, nextStatus) => {
//     if (!nextStatus) return;
//     setUpdatingId(orderId);

//     const previousOrders = orders;
//     setOrders((prev) =>
//       prev.map((o) => (o._id === orderId ? { ...o, orderStatus: nextStatus } : o))
//     );

//     try {
//       const res = await axios.put(
//         `${ORDERS_API}/${orderId}`,
//         { orderStatus: nextStatus },
//         { headers: getAuthHeaders() }
//       );
//       const updatedOrder = res.data?.order;
//       if (updatedOrder) {
//         setOrders((prev) =>
//           prev.map((o) => (o._id === orderId ? { ...o, ...updatedOrder } : o))
//         );
//       }
//       toast.success(res.data?.message || `Order marked as ${nextStatus}!`);
//     } catch (err) {
//       setOrders(previousOrders);
//       toast.error(err.response?.data?.message || "Failed to update order status");
//     } finally {
//       setUpdatingId(null);
//     }
//   };

//   const visibleOrders =
//     statusFilter === "All"
//       ? orders
//       : orders.filter((o) => (o.orderStatus || "Pending") === statusFilter);

//   return (
//     <div
//       style={{
//         display: "flex",
//         minHeight: "100vh",
//         background: "#000000",
//         color: "#f5f5f5",
//         fontFamily: "sans-serif",
//       }}
//     >
//       <Sidebar />
//       <main
//         style={{
//           padding: "35px",
//           flex: 1,
//           marginLeft: "260px",
//           boxSizing: "border-box",
//           backgroundColor: "#000000",
//         }}
//       >
//         <header
//           style={{
//             display: "flex",
//             justifyContent: "space-between",
//             alignItems: "center",
//             borderBottom: "1px solid #222",
//             paddingBottom: "20px",
//             marginBottom: "25px",
//             gap: "12px",
//             flexWrap: "wrap",
//           }}
//         >
//           <div>
//             <span
//               style={{
//                 color: "#888",
//                 fontSize: "11px",
//                 letterSpacing: "2px",
//                 fontWeight: "700",
//                 textTransform: "uppercase",
//               }}
//             >
//               Warehouse Dispatch & Fulfillment Control
//             </span>
//             <h1 style={{ color: "#fff", margin: "4px 0 0 0", fontSize: "24px" }}>
//               Orders Fulfillment Status ({visibleOrders.length})
//             </h1>
//           </div>

//           <div style={{ display: "flex", gap: "10px", alignItems: "center" }}>
//             <select
//               value={statusFilter}
//               onChange={(e) => setStatusFilter(e.target.value)}
//               style={{
//                 background: "#111",
//                 color: "#fff",
//                 border: "1px solid #333",
//                 padding: "8px 12px",
//                 borderRadius: "6px",
//                 fontSize: "12px",
//                 cursor: "pointer",
//               }}
//             >
//               <option value="All">All Statuses ({orders.length})</option>
//               {ORDER_STATUSES.map((st) => (
//                 <option key={st} value={st}>
//                   {st}
//                 </option>
//               ))}
//             </select>

//             <button
//               type="button"
//               onClick={fetchOrders}
//               style={{
//                 background: "#111",
//                 color: "#fff",
//                 border: "1px solid #333",
//                 padding: "8px 14px",
//                 borderRadius: "6px",
//                 cursor: "pointer",
//                 fontSize: "12px",
//                 fontWeight: "bold",
//               }}
//             >
//               🔄 Sync Queue
//             </button>
//           </div>
//         </header>

//         {loading ? (
//           <p style={{ color: "#888" }}>Loading orders queue...</p>
//         ) : visibleOrders.length === 0 ? (
//           <div
//             style={{
//               background: "#111",
//               border: "1px solid #222",
//               padding: "30px",
//               borderRadius: "8px",
//               color: "#777",
//             }}
//           >
//             No orders found for "{statusFilter}".
//           </div>
//         ) : (
//           <div
//             style={{
//               background: "#111",
//               border: "1px solid #222",
//               borderRadius: "8px",
//               padding: "20px",
//               overflowX: "auto",
//             }}
//           >
//             <table
//               style={{
//                 width: "100%",
//                 borderCollapse: "collapse",
//                 fontSize: "13px",
//               }}
//             >
//               <thead>
//                 <tr
//                   style={{
//                     borderBottom: "1px solid #222",
//                     color: "#888",
//                     textAlign: "left",
//                   }}
//                 >
//                   <th style={{ padding: "12px" }}>Order ID</th>
//                   <th style={{ padding: "12px" }}>Customer</th>
//                   <th style={{ padding: "12px" }}>Delivery Address</th>
//                   <th style={{ padding: "12px" }}>Total Amount</th>
//                   <th style={{ padding: "12px" }}>Current Status</th>
//                   <th style={{ padding: "12px" }}>Change Status</th>
//                 </tr>
//               </thead>
//               <tbody>
//                 {visibleOrders.map((order) => {
//                   const currentStatus = order.orderStatus || "Pending";
//                   const badgeStyle = getStatusBadgeStyle(currentStatus);

//                   return (
//                     <tr key={order._id} style={{ borderBottom: "1px solid #1a1a1a" }}>
//                       <td
//                         style={{
//                           padding: "12px",
//                           fontFamily: "monospace",
//                           color: "#aaa",
//                         }}
//                       >
//                         #{order._id}
//                       </td>
//                       <td
//                         style={{ padding: "12px", fontWeight: "bold", color: "#fff" }}
//                       >
//                         {order.user?.name || "Customer"}
//                       </td>
//                       <td style={{ padding: "12px", color: "#888" }}>
//                         {order.user?.address || "Verified Checkout Address"}
//                       </td>
//                       <td
//                         style={{ padding: "12px", fontWeight: "bold", color: "#fff" }}
//                       >
//                         ${Number(order.totalAmount || 0).toFixed(2)}
//                       </td>
//                       <td style={{ padding: "12px" }}>
//                         <span
//                           style={{
//                             ...badgeStyle,
//                             padding: "4px 10px",
//                             borderRadius: "4px",
//                             fontSize: "11px",
//                             fontWeight: "bold",
//                             display: "inline-block",
//                           }}
//                         >
//                           {currentStatus.toUpperCase()}
//                         </span>
//                       </td>
//                       <td style={{ padding: "12px" }}>
//                         <select
//                           value={currentStatus}
//                           disabled={updatingId === order._id}
//                           onChange={(e) =>
//                             handleStatusChange(order._id, e.target.value)
//                           }
//                           style={{
//                             background: "#000",
//                             color: "#fff",
//                             border: "1px solid #333",
//                             padding: "6px 10px",
//                             borderRadius: "6px",
//                             fontSize: "12px",
//                             cursor: "pointer",
//                           }}
//                         >
//                           {ORDER_STATUSES.map((st) => (
//                             <option key={st} value={st}>
//                               {st}
//                             </option>
//                           ))}
//                         </select>
//                       </td>
//                     </tr>
//                   );
//                 })}
//               </tbody>
//             </table>
//           </div>
//         )}
//       </main>
//     </div>
//   );
// }
import { useEffect, useState } from "react";
import axios from "axios";
import { toast } from "react-toastify";
import Sidebar from "../../components/Sidebar";

const API_BASE = "http://127.0.0.1:5000";
const ORDERS_API = `${API_BASE}/api/orders`;

const ORDER_STATUSES = [
  "Pending",
  "Started Packing",
  "Packed",
  "Out for Delivery",
  "Delivered",
  "Cancelled",
];

const getStatusBadgeStyle = (status) => {
  switch (status) {
    case "Delivered":
      return {
        background: "rgba(34, 197, 94, 0.15)",
        color: "#22c55e",
        border: "1px solid rgba(34, 197, 94, 0.35)",
      };
    case "Out for Delivery":
      return {
        background: "rgba(168, 85, 247, 0.15)",
        color: "#c084fc",
        border: "1px solid rgba(168, 85, 247, 0.35)",
      };
    case "Packed":
      return {
        background: "rgba(59, 130, 246, 0.15)",
        color: "#60a5fa",
        border: "1px solid rgba(59, 130, 246, 0.35)",
      };
    case "Started Packing":
      return {
        background: "rgba(234, 179, 8, 0.15)",
        color: "#eab308",
        border: "1px solid rgba(234, 179, 8, 0.35)",
      };
    case "Cancelled":
      return {
        background: "rgba(239, 68, 68, 0.15)",
        color: "#ef4444",
        border: "1px solid rgba(239, 68, 68, 0.35)",
      };
    default:
      return {
        background: "rgba(161, 161, 170, 0.15)",
        color: "#d4d4d8",
        border: "1px solid rgba(161, 161, 170, 0.35)",
      };
  }
};

export default function PackedOrders() {
  const [orders, setOrders] = useState([]);
  const [statusFilter, setStatusFilter] = useState("All");
  const [updatingId, setUpdatingId] = useState(null);
  const [loading, setLoading] = useState(true);

  const getAuthHeaders = () => {
    const token = localStorage.getItem("token");
    return {
      "Content-Type": "application/json",
      ...(token && { Authorization: `Bearer ${token}` }),
    };
  };

  const fetchOrders = async () => {
    setLoading(true);
    try {
      const res = await axios.get(ORDERS_API, { headers: getAuthHeaders() });
      const list = Array.isArray(res.data?.orders)
        ? res.data.orders
        : Array.isArray(res.data)
        ? res.data
        : [];
      setOrders(list);
    } catch (err) {
      console.error("Error loading orders:", err);
      toast.error(
        err.response?.data?.message ||
          err.response?.data?.error ||
          "Failed to load orders"
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchOrders();
  }, []);

  const handleStatusChange = async (orderId, nextStatus) => {
    if (!nextStatus) return;
    setUpdatingId(orderId);

    const previousOrders = orders;
    setOrders((prev) =>
      prev.map((o) =>
        o._id === orderId ? { ...o, orderStatus: nextStatus } : o
      )
    );

    try {
      const res = await axios.put(
        `${ORDERS_API}/${orderId}/status`,
        { status: nextStatus },
        { headers: getAuthHeaders() }
      );
      const updatedOrder = res.data?.order;
      if (updatedOrder) {
        setOrders((prev) =>
          prev.map((o) => (o._id === orderId ? { ...o, ...updatedOrder } : o))
        );
      }
      toast.success(res.data?.message || `Order marked as ${nextStatus}!`);
    } catch (err) {
      setOrders(previousOrders);
      toast.error(
        err.response?.data?.message ||
          err.response?.data?.error ||
          "Failed to update order status"
      );
    } finally {
      setUpdatingId(null);
    }
  };

  const visibleOrders =
    statusFilter === "All"
      ? orders
      : orders.filter((o) => (o.orderStatus || "Pending") === statusFilter);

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
            gap: "12px",
            flexWrap: "wrap",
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
              Warehouse Dispatch & Fulfillment Control
            </span>
            <h1 style={{ color: "#fff", margin: "4px 0 0 0", fontSize: "24px" }}>
              Orders Fulfillment Status ({visibleOrders.length})
            </h1>
          </div>

          <div style={{ display: "flex", gap: "10px", alignItems: "center" }}>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              style={{
                background: "#111",
                color: "#fff",
                border: "1px solid #333",
                padding: "8px 12px",
                borderRadius: "6px",
                fontSize: "12px",
                cursor: "pointer",
              }}
            >
              <option value="All">All Statuses ({orders.length})</option>
              {ORDER_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={fetchOrders}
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
              🔄 Sync Queue
            </button>
          </div>
        </header>

        {loading ? (
          <p style={{ color: "#888" }}>Loading orders queue...</p>
        ) : visibleOrders.length === 0 ? (
          <div
            style={{
              background: "#111",
              border: "1px solid #222",
              padding: "30px",
              borderRadius: "8px",
              color: "#777",
            }}
          >
            No orders found for "{statusFilter}".
          </div>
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
                  <th style={{ padding: "12px" }}>Order ID</th>
                  <th style={{ padding: "12px" }}>Customer</th>
                  <th style={{ padding: "12px" }}>Delivery Address</th>
                  <th style={{ padding: "12px" }}>Total Amount</th>
                  <th style={{ padding: "12px" }}>Current Status</th>
                  <th style={{ padding: "12px" }}>Change Status</th>
                </tr>
              </thead>
              <tbody>
                {visibleOrders.map((order) => {
                  const currentStatus = order.orderStatus || "Pending";
                  const badgeStyle = getStatusBadgeStyle(currentStatus);

                  return (
                    <tr key={order._id} style={{ borderBottom: "1px solid #1a1a1a" }}>
                      <td
                        style={{
                          padding: "12px",
                          fontFamily: "monospace",
                          color: "#aaa",
                        }}
                      >
                        #{order._id}
                      </td>
                      <td
                        style={{ padding: "12px", fontWeight: "bold", color: "#fff" }}
                      >
                        {order.user?.name || "Customer"}
                      </td>
                      <td style={{ padding: "12px", color: "#888" }}>
                        {order.user?.address || "Verified Checkout Address"}
                      </td>
                      <td
                        style={{ padding: "12px", fontWeight: "bold", color: "#fff" }}
                      >
                        ${Number(order.totalAmount || 0).toFixed(2)}
                      </td>
                      <td style={{ padding: "12px" }}>
                        <span
                          style={{
                            ...badgeStyle,
                            padding: "4px 10px",
                            borderRadius: "4px",
                            fontSize: "11px",
                            fontWeight: "bold",
                            display: "inline-block",
                          }}
                        >
                          {currentStatus.toUpperCase()}
                        </span>
                      </td>
                      <td style={{ padding: "12px" }}>
                        <select
                          value={currentStatus}
                          disabled={updatingId === order._id}
                          onChange={(e) =>
                            handleStatusChange(order._id, e.target.value)
                          }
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
                          {ORDER_STATUSES.map((st) => (
                            <option key={st} value={st}>
                              {st}
                            </option>
                          ))}
                        </select>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </main>
    </div>
  );
}