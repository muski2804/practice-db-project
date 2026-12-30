import React from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { addToCart } from '../redux/cartSlice';
import { toast } from 'react-toastify';

const ProductCard = ({ product }) => {
  const dispatch = useDispatch();
  const cartItems = useSelector((state) => state.cart.items);

  const productId = product._id ?? product.id;
  const stock = Number(product.stock ?? product.countInStock ?? 0);
  const existingItem = cartItems.find(
    (item) => (item._id ?? item.id) === productId
  );
  const currentQty = existingItem ? Number(existingItem.quantity || 1) : 0;

  const isOutOfStock = stock <= 0;
  const isAtMaxStock = !isOutOfStock && currentQty >= stock;

  const handleAddToCart = () => {
    if (isOutOfStock) {
      toast.error(`${product.name} is out of stock.`);
      return;
    }

    if (isAtMaxStock) {
      toast.warning(`Only ${stock} available in stock.`);
      return;
    }

    dispatch(addToCart({ ...product, quantity: 1 }));
    toast.success(`${product.name} added to cart!`);
  };

  return (
    <div className="border p-4 rounded shadow-sm bg-white">
      <img
        src={product.image || product.images?.[0] || 'https://via.placeholder.com/150'}
        alt={product.name}
        className="w-full h-48 object-cover mb-2 rounded"
      />
      <h3 className="font-bold text-lg">{product.name}</h3>
      <p className="text-gray-600 mb-1">${product.price?.toFixed(2)}</p>
      <p className="text-xs text-gray-500 mb-3">
        {isOutOfStock ? 'Out of stock' : `${stock} in stock`}
      </p>
      <button
        onClick={handleAddToCart}
        disabled={isOutOfStock || isAtMaxStock}
        className="bg-black text-white px-4 py-2 rounded w-full hover:bg-gray-800 transition disabled:opacity-45 disabled:cursor-not-allowed"
      >
        {isOutOfStock
          ? 'Out of Stock'
          : isAtMaxStock
          ? 'Max Stock Reached'
          : 'Add to Cart'}
      </button>
    </div>
  );
};

export default ProductCard;