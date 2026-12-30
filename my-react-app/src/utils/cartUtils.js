// src/utils/cartUtils.js

export const addToCartGlobal = (product) => {
  const existingCart = JSON.parse(localStorage.getItem("cart_items")) || [];

  const productId = product.id || product._id;
  const productName = product.name || product.title;
  const productImage = product.image || product.img;

  const itemIndex = existingCart.findIndex(
    (item) => (item.id || item._id) === productId
  );

  if (itemIndex > -1) {
    existingCart[itemIndex].qty += (product.qty || 1);
  } else {
    existingCart.push({
      id: productId,
      name: productName,
      price: product.price,
      size: product.size || "M",
      image: productImage,
      qty: product.qty || 1,
    });
  }

  localStorage.setItem("cart_items", JSON.stringify(existingCart));

  window.dispatchEvent(new Event("storage"));
}; 

export const getCartItems = () => {
  return JSON.parse(localStorage.getItem("cart_items")) || [];
};

export const saveCartItems = (items) => {
  localStorage.setItem("cart_items", JSON.stringify(items));
  window.dispatchEvent(new Event("storage"));
};