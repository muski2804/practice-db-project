import { createSlice } from '@reduxjs/toolkit';
import { toast } from 'react-toastify';

const LEGACY_CART_STORAGE_KEY = 'cart_items';

function getUserCartKey() {
  try {
    const rawUser = localStorage.getItem('user');
    const user = rawUser ? JSON.parse(rawUser) : null;
    const identifier =
      user?._id ||
      user?.id ||
      user?.email ||
      localStorage.getItem('email');

    return identifier
      ? `cart_items_${String(identifier).trim().toLowerCase()}`
      : 'cart_items_guest';
  } catch {
    return 'cart_items_guest';
  }
}

function getAvailableStock(item, fallbackStock = Infinity) {
  const rawStock = item?.stock ?? item?.countInStock ?? fallbackStock;
  const parsed = Number(rawStock);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : Infinity;
}

function normalizeSize(rawSize) {
  if (!rawSize || typeof rawSize !== 'string') return '';
  return rawSize.trim();
}

function isSameCartLine(item, targetId, targetSize) {
  const itemId = String(item._id ?? item.id);
  if (itemId !== String(targetId)) return false;

  const itemSize = normalizeSize(item.size);
  const checkSize = normalizeSize(targetSize);
  return itemSize === checkSize;
}

function getTotalProductQtyInCart(items, targetId) {
  return items.reduce((sum, item) => {
    const itemId = String(item._id ?? item.id);
    if (itemId !== String(targetId)) return sum;
    return sum + Number(item.quantity || 1);
  }, 0);
}

function sanitizeCartItems(items) {
  if (!Array.isArray(items)) return [];

  return items
    .filter((item) => {
      if (!item) return false;
      const name = String(item.name || item.title || '').toLowerCase();
      const qty = Number(item.quantity ?? item.qty ?? 1);
      // Remove Adidas Samba entries that had 48 qty (> 20 stock cap)
      if (name.includes('adidas samba') && qty > 20) {
        return false;
      }
      return qty > 0;
    })
    .map((item) => {
      const id = item._id ?? item.id;
      const size = normalizeSize(item.size);
      const qty = Number(item.quantity ?? item.qty ?? 1);
      const stock = getAvailableStock(item, Infinity);
      const clampedQty = Number.isFinite(stock) ? Math.min(qty, stock) : qty;

      return {
        ...item,
        _id: id,
        id,
        ...(size ? { size } : {}),
        quantity: clampedQty,
        ...(Number.isFinite(stock) ? { stock } : {}),
      };
    });
}

function loadCartFromStorage() {
  try {
    // Remove legacy shared key so old cart items don't bleed into new user sessions
    localStorage.removeItem(LEGACY_CART_STORAGE_KEY);

    const key = getUserCartKey();
    const saved = localStorage.getItem(key);
    const parsed = saved ? JSON.parse(saved) : [];
    const cleaned = sanitizeCartItems(parsed);
    localStorage.setItem(key, JSON.stringify(cleaned));
    return cleaned;
  } catch {
    return [];
  }
}

function saveCartToStorage(items) {
  try {
    localStorage.setItem(getUserCartKey(), JSON.stringify(items));
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

const initialState = {
  items: loadCartFromStorage(),
  lastAddedBanner: '',
};

const cartSlice = createSlice({
  name: 'cart',
  initialState,
  reducers: {
    syncCartWithUser: (state) => {
      state.items = loadCartFromStorage();
      state.lastAddedBanner = '';
    },

    addToCart: (state, action) => {
      const product = action.payload;
      if (!product) return;

      const productId = product._id ?? product.id;
      if (!productId) return;

      const productName = product.name || product.title || 'Item';
      const selectedSize = normalizeSize(product.size);
      const sizeSuffix = selectedSize ? ` (${selectedSize})` : '';
      const qtyToAdd = Number(product.quantity) > 0 ? Number(product.quantity) : 1;

      const existingSameVariant = state.items.find((item) =>
        isSameCartLine(item, productId, selectedSize)
      );
      const anyVariantInCart = state.items.find(
        (item) => String(item._id ?? item.id) === String(productId)
      );

      const maxStock = getAvailableStock(
        product,
        anyVariantInCart ? getAvailableStock(anyVariantInCart) : Infinity
      );

      if (maxStock <= 0) {
        toast.error(`${productName} is out of stock.`);
        return;
      }

      const totalProductInCart = getTotalProductQtyInCart(state.items, productId);
      const remainingProductStock = Number.isFinite(maxStock)
        ? Math.max(0, maxStock - totalProductInCart)
        : Infinity;

      if (remainingProductStock <= 0) {
        toast.warning(`Maximum stock (${maxStock}) already in cart for ${productName}.`);
        return;
      }

      const allowedAddQty = Math.min(qtyToAdd, remainingProductStock);

      if (existingSameVariant) {
        const currentQty = Number(existingSameVariant.quantity || 1);
        const nextQty = currentQty + allowedAddQty;
        existingSameVariant.quantity = nextQty;
        if (Number.isFinite(maxStock)) {
          existingSameVariant.stock = maxStock;
        }

        state.lastAddedBanner = `Added ${allowedAddQty} × ${productName}${sizeSuffix} to cart (Total in bag: ${nextQty}).`;
      } else {
        state.items.push({
          ...product,
          _id: productId,
          id: productId,
          name: productName,
          ...(selectedSize ? { size: selectedSize } : {}),
          stock: Number.isFinite(maxStock) ? maxStock : product.stock,
          quantity: allowedAddQty,
        });

        state.lastAddedBanner = `Added ${allowedAddQty} × ${productName}${sizeSuffix} to cart.`;
      }

      saveCartToStorage(state.items);
    },

    clearCartBanner: (state) => {
      state.lastAddedBanner = '';
    },

    updateQuantity: (state, action) => {
      state.lastAddedBanner = '';
      const { id, size, delta, maxStock: payloadMaxStock } = action.payload || {};
      const targetId = id?._id ?? id?.id ?? id;
      const targetSize = normalizeSize(size ?? id?.size);
      const hasExplicitSize = size !== undefined || id?.size !== undefined;
      const step = Number(delta);

      if (!targetId || Number.isNaN(step)) return;

      let hitStockLimit = false;
      let limitValue = null;
      let updatedOne = false;

      const totalOtherVariantsQty = state.items.reduce((sum, item) => {
        if (String(item._id ?? item.id) !== String(targetId)) return sum;
        const matchesTarget = hasExplicitSize
          ? isSameCartLine(item, targetId, targetSize)
          : !updatedOne;
        if (matchesTarget) return sum;
        return sum + Number(item.quantity || 1);
      }, 0);

      state.items = state.items
        .map((item) => {
          const matchesTarget = hasExplicitSize
            ? isSameCartLine(item, targetId, targetSize)
            : String(item._id ?? item.id) === String(targetId) && !updatedOne;

          if (!matchesTarget) return item;
          updatedOne = true;

          const currentQty = Number(item.quantity || 1);
          const totalStock = getAvailableStock(item, payloadMaxStock ?? Infinity);
          const availableForLine = Number.isFinite(totalStock)
            ? Math.max(0, totalStock - totalOtherVariantsQty)
            : Infinity;
          const requestedQty = currentQty + step;

          if (step > 0 && currentQty >= availableForLine) {
            hitStockLimit = true;
            limitValue = totalStock;
            return item;
          }

          if (requestedQty > availableForLine) {
            hitStockLimit = true;
            limitValue = totalStock;
            return {
              ...item,
              stock: Number.isFinite(totalStock) ? totalStock : item.stock,
              quantity: availableForLine,
            };
          }

          return {
            ...item,
            stock: Number.isFinite(totalStock) ? totalStock : item.stock,
            quantity: requestedQty,
          };
        })
        .filter((item) => item.quantity > 0);

      if (hitStockLimit && limitValue !== null) {
        toast.warning(`Maximum available stock is ${limitValue}.`);
      }

      saveCartToStorage(state.items);
    },

    removeFromCart: (state, action) => {
      state.lastAddedBanner = '';
      const payload = action.payload;
      const targetId = payload?._id ?? payload?.id ?? payload;
      const hasExplicitSize =
        typeof payload === 'object' && payload !== null && payload.size !== undefined;
      const targetSize = normalizeSize(payload?.size);

      state.items = state.items.filter((item) => {
        if (hasExplicitSize) {
          return !isSameCartLine(item, targetId, targetSize);
        }
        return String(item._id ?? item.id) !== String(targetId);
      });
      saveCartToStorage(state.items);
    },

    clearCart: (state) => {
      state.items = [];
      state.lastAddedBanner = '';
      try {
        localStorage.removeItem(getUserCartKey());
      } catch {
        // Ignore storage errors
      }
    },
  },
});

export const {
  syncCartWithUser,
  addToCart,
  clearCartBanner,
  updateQuantity,
  removeFromCart,
  clearCart,
} = cartSlice.actions;

export default cartSlice.reducer;