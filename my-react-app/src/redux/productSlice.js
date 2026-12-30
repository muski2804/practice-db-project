import { createSlice } from "@reduxjs/toolkit";

const getId = (item) => item?._id || item?.id;

const productsSlice = createSlice({
  name: "products",
  initialState: {
    items: [],
  },
  reducers: {
    setProducts(state, action) {
      state.items = Array.isArray(action.payload) ? action.payload : [];
    },
    addProduct(state, action) {
      if (action.payload) {
        state.items.unshift(action.payload);
      }
    },
    updateProductInStore(state, action) {
      const updated = action.payload;
      const id = getId(updated);
      const index = state.items.findIndex((item) => getId(item) === id);
      if (index !== -1) {
        state.items[index] = { ...state.items[index], ...updated };
      }
    },
    removeProductFromStore(state, action) {
      const id = action.payload;
      state.items = state.items.filter((item) => getId(item) !== id);
    },
  },
});

export const {
  setProducts,
  addProduct,
  updateProductInStore,
  removeProductFromStore,
} = productsSlice.actions;

export default productsSlice.reducer;