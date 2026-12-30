export const CLOTHING_SIZES = ["Small", "Medium", "Large", "XL"];
export const SHOE_SIZES = ["39", "40", "41", "42"];

const SIZE_LABEL_MAP = {
  S: "Small",
  SMALL: "Small",
  M: "Medium",
  MEDIUM: "Medium",
  L: "Large",
  LARGE: "Large",
  XL: "XL",
  "EXTRA LARGE": "XL",
  "39": "39",
  "40": "40",
  "41": "41",
  "42": "42",
};

function normalizeSingleSize(entry) {
  if (typeof entry !== "string") return "";
  const trimmed = entry.trim();
  if (!trimmed) return "";
  return SIZE_LABEL_MAP[trimmed.toUpperCase()] || trimmed;
}

export function getSizeKindByCategory(category = "", name = "") {
  const cat = String(category || "").toLowerCase();
  const title = String(name || "").toLowerCase();

  // Perfumes and bags (including Coach bags / totes / crossbody) have NO sizes
  if (
    cat.includes("perfume") ||
    cat.includes("fragrance") ||
    title.includes("perfume") ||
    title.includes("cologne") ||
    title.includes("eau de") ||
    title.includes("blush elegance") ||
    title.includes("alf shauk")
  ) {
    return "NONE";
  }

  if (
    cat.includes("bag") ||
    cat.includes("coach") ||
    title.includes("coach") ||
    title.includes("bag") ||
    title.includes("tote") ||
    title.includes("crossbody") ||
    title.includes("pouch")
  ) {
    return "NONE";
  }

  // Shoes use 39, 40, 41, 42
  if (
    cat.includes("shoe") ||
    cat.includes("footwear") ||
    cat.includes("boot") ||
    cat.includes("sneaker") ||
    title.includes("shoe") ||
    title.includes("boot") ||
    title.includes("slingback") ||
    title.includes("loafer") ||
    title.includes("heel") ||
    title.includes("samba")
  ) {
    return "SHOE";
  }

  // Accessories that aren't bags/shoes/perfumes default to no size unless explicitly clothing
  if (cat.includes("accessor")) {
    return "NONE";
  }

  // Clothes / Fashion use Small, Medium, Large, XL
  return "CLOTHING";
}

export function getProductSizes(product = {}) {
  const kind = getSizeKindByCategory(product.category, product.name || product.title);

  if (kind === "NONE") {
    return [];
  }

  if (kind === "SHOE") {
    const allowedShoeSizes = new Set(SHOE_SIZES);
    if (Array.isArray(product.sizes) && product.sizes.length > 0) {
      const filtered = Array.from(
        new Set(product.sizes.map(normalizeSingleSize).filter((s) => allowedShoeSizes.has(s)))
      );
      if (filtered.length > 0) return filtered;
    }
    return [...SHOE_SIZES];
  }

  // CLOTHING
  const allowedClothingSizes = new Set(CLOTHING_SIZES);
  if (Array.isArray(product.sizes) && product.sizes.length > 0) {
    const filtered = Array.from(
      new Set(product.sizes.map(normalizeSingleSize).filter((s) => allowedClothingSizes.has(s)))
    );
    if (filtered.length > 0) return filtered;
  }
  return [...CLOTHING_SIZES];
}