const ALLOWED_SIZES = ["Small", "Medium", "Large", "XL", "Free size", "One Size"];
const ALLOWED_PAYMENT_METHODS = ["COD", "Card"];

function isValidPhoneContact(contact = "", name = "") {
  const clean = String(contact || "").trim();
  if (!clean) return false;
  if (name && clean.toLowerCase() === String(name).trim().toLowerCase()) return false;
  const digits = clean.replace(/\D/g, "");
  return digits.length >= 7 && digits.length <= 15;
}

const TOOL_SCHEMAS = [
  {
    type: "function",
    function: {
      name: "search_products",
      description:
        "Search NovaChic products in MongoDB by keyword, category, size, or maxPrice.",
      parameters: {
        type: "object",
        additionalProperties: false,
        properties: {
          query: { type: "string", description: "Search keyword for product name or description" },
          category: { type: "string", description: "Optional category filter" },
          size: {
            type: "string",
            enum: ["Small", "Medium", "Large", "XL", "Free size", "One Size"],
            description: "Optional size filter",
          },
          maxPrice: { type: "number", minimum: 0, description: "Optional maximum price" },
        },
        required: ["query"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_my_orders",
      description: "Get recent orders for the currently authenticated user.",
      parameters: {
        type: "object",
        additionalProperties: false,
        properties: {
          limit: { type: "integer", minimum: 1, maximum: 10, default: 5 },
        },
        required: [],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_store_stats",
      description: "Admin-only live MongoDB totals for products, orders, and customers.",
      parameters: {
        type: "object",
        additionalProperties: false,
        properties: {},
        required: [],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "create_product",
      description:
        "Admin-only: Create a new product in the NovaChic MongoDB catalog. Only call after the admin explicitly provides name, category, price, description, stock, and sizes.",
      parameters: {
        type: "object",
        additionalProperties: false,
        properties: {
          name: { type: "string", description: "Product title" },
          price: { type: "number", minimum: 0, description: "Product price" },
          description: { type: "string", description: "Product description" },
          stock: { type: "integer", minimum: 0, description: "Initial stock quantity" },
          category: { type: "string", description: "Product category" },
          sizes: {
            type: "array",
            items: {
              type: "string",
              enum: ["Small", "Medium", "Large", "XL", "Free size", "One Size"],
            },
            description: "Available sizes",
          },
        },
        required: ["name", "price", "description", "category", "stock", "sizes"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "place_order",
      description:
        "Place an order for the currently logged-in user. Always search products first to get exact productId values, and confirm customer name, email, phone contact, shipping address, city, and paymentMethod (COD or Card) before calling.",
      parameters: {
        type: "object",
        additionalProperties: false,
        properties: {
          items: {
            type: "array",
            minItems: 1,
            items: {
              type: "object",
              additionalProperties: false,
              properties: {
                productId: { type: "string", description: "MongoDB _id of the product" },
                quantity: { type: "integer", minimum: 1, description: "Quantity to order" },
              },
              required: ["productId", "quantity"],
            },
          },
          paymentMethod: {
            type: "string",
            enum: ["COD", "Card"],
            description: "Payment method: COD (Cash on Delivery) or Card",
          },
          customer: {
            type: "object",
            additionalProperties: false,
            properties: {
              name: { type: "string", description: "Customer full name" },
              email: { type: "string", description: "Customer email address" },
              contact: { type: "string", description: "Customer phone number (digits)" },
              address: { type: "string", description: "Street/shipping address" },
              city: { type: "string", description: "Shipping city" },
            },
            required: ["name", "email", "contact", "address", "city"],
          },
        },
        required: ["items", "customer", "paymentMethod"],
      },
    },
  },
];

const CHAT_RESPONSE_FORMAT = {
  type: "json_schema",
  json_schema: {
    name: "novachic_chat_response",
    strict: true,
    schema: {
      type: "object",
      additionalProperties: false,
      properties: {
        answer: { type: "string" },
        products: {
          type: "array",
          items: {
            type: "object",
            additionalProperties: false,
            properties: {
              _id: { type: "string" },
              name: { type: "string" },
            },
            required: ["name"],
          },
        },
        suggestions: {
          type: "array",
          items: { type: "string" },
        },
      },
      required: ["answer", "products", "suggestions"],
    },
  },
};

function validateToolArgs(name, args) {
  if (!args || typeof args !== "object" || Array.isArray(args)) {
    return { ok: false, error: "Tool arguments must be a JSON object." };
  }

  if (name === "search_products") {
    if (typeof args.query !== "string" || !args.query.trim()) {
      return { ok: false, error: "query is required and must be a non-empty string." };
    }
    if (args.maxPrice !== undefined) {
      const price = Number(args.maxPrice);
      if (!Number.isFinite(price) || price < 0) {
        return { ok: false, error: "maxPrice must be a non-negative number." };
      }
    }
    if (args.size !== undefined && !ALLOWED_SIZES.includes(args.size)) {
      return { ok: false, error: "Invalid size enum value." };
    }
  }

  if (name === "get_my_orders" && args.limit !== undefined) {
    const limit = Number(args.limit);
    if (!Number.isInteger(limit) || limit < 1 || limit > 10) {
      return { ok: false, error: "limit must be an integer between 1 and 10." };
    }
  }

  if (name === "create_product") {
    if (typeof args.name !== "string" || !args.name.trim()) {
      return { ok: false, error: "name is required." };
    }
    if (!Number.isFinite(Number(args.price)) || Number(args.price) < 0) {
      return { ok: false, error: "price must be a non-negative number." };
    }
    if (typeof args.description !== "string" || !args.description.trim()) {
      return { ok: false, error: "description is required." };
    }
    if (typeof args.category !== "string" || !args.category.trim()) {
      return { ok: false, error: "category is required." };
    }
    if (!Number.isInteger(Number(args.stock)) || Number(args.stock) < 0) {
      return { ok: false, error: "stock must be a non-negative integer." };
    }
    if (!Array.isArray(args.sizes) || args.sizes.length === 0) {
      return { ok: false, error: "sizes must be a non-empty array." };
    }
    if (args.sizes.some((s) => !ALLOWED_SIZES.includes(s))) {
      return { ok: false, error: "Invalid size value in sizes array." };
    }
  }

  if (name === "place_order") {
    if (!Array.isArray(args.items) || args.items.length === 0) {
      return { ok: false, error: "items must be a non-empty array." };
    }
    for (const item of args.items) {
      if (!item?.productId || typeof item.productId !== "string" || !item.productId.trim()) {
        return { ok: false, error: "Each item requires a valid productId." };
      }
      const qty = Number(item.quantity);
      if (!Number.isInteger(qty) || qty < 1) {
        return { ok: false, error: "Each item quantity must be an integer >= 1." };
      }
    }

    const paymentMethod = String(args.paymentMethod || "").trim();
    if (!ALLOWED_PAYMENT_METHODS.includes(paymentMethod)) {
      return { ok: false, error: "paymentMethod must be 'COD' or 'Card'." };
    }

    const customer = args.customer;
    if (!customer || typeof customer !== "object") {
      return { ok: false, error: "customer details are required." };
    }
    if (!String(customer.name || "").trim()) {
      return { ok: false, error: "customer.name is required." };
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(customer.email || "").trim())) {
      return { ok: false, error: "customer.email must be a valid email address." };
    }
    if (!isValidPhoneContact(customer.contact, customer.name)) {
      return {
        ok: false,
        error: "customer.contact must be a valid phone number (not the customer/company name).",
      };
    }
    if (!String(customer.address || "").trim()) {
      return { ok: false, error: "customer.address is required." };
    }
    if (!String(customer.city || "").trim()) {
      return { ok: false, error: "customer.city is required." };
    }
  }

  return { ok: true };
}

function validateStructuredPayload(rawText) {
  try {
    const parsed = JSON.parse(rawText);
    if (!parsed || typeof parsed !== "object") return null;
    if (typeof parsed.answer !== "string" || !parsed.answer.trim()) return null;

    const products = Array.isArray(parsed.products)
      ? parsed.products
          .filter((p) => p && typeof p.name === "string" && p.name.trim())
          .map((p) => ({
            ...(p._id ? { _id: String(p._id) } : {}),
            name: p.name.trim(),
          }))
      : [];

    const suggestions = Array.isArray(parsed.suggestions)
      ? parsed.suggestions.filter((s) => typeof s === "string" && s.trim())
      : [];

    return { answer: parsed.answer.trim(), products, suggestions };
  } catch {
    return null;
  }
}

module.exports = {
  TOOL_SCHEMAS,
  CHAT_RESPONSE_FORMAT,
  validateToolArgs,
  validateStructuredPayload,
};