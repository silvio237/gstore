import { createContext, useContext, useEffect, useState } from "react";

const CartCtx = createContext(null);
const KEY = "gstore_cart";

export function CartProvider({ children }) {
  const [items, setItems] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(KEY)) || [];
    } catch {
      return [];
    }
  });
  const [promo, setPromo] = useState(() => localStorage.getItem("gstore_promo") || "");

  useEffect(() => { localStorage.setItem(KEY, JSON.stringify(items)); }, [items]);
  useEffect(() => { localStorage.setItem("gstore_promo", promo); }, [promo]);

  const add = (item) =>
    setItems((prev) => {
      const ex = prev.find((i) => i.variant_id === item.variant_id);
      if (ex) return prev.map((i) => (i.variant_id === item.variant_id ? { ...i, qty: i.qty + item.qty } : i));
      return [...prev, item];
    });
  const setQty = (variant_id, qty) => setItems((prev) => prev.map((i) => (i.variant_id === variant_id ? { ...i, qty: Math.max(1, qty) } : i)));
  const remove = (variant_id) => setItems((prev) => prev.filter((i) => i.variant_id !== variant_id));
  const clear = () => {
    setItems([]);
    setPromo("");
  };
  const count = items.reduce((s, i) => s + i.qty, 0);
  const payload = items.map(({ product_id, variant_id, qty }) => ({ product_id, variant_id, qty }));

  return <CartCtx.Provider value={{ items, add, setQty, remove, clear, count, payload, promo, setPromo }}>{children}</CartCtx.Provider>;
}

export const useCart = () => useContext(CartCtx);
