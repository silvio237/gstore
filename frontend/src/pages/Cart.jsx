import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { Minus, Plus, Trash2, FileText } from "lucide-react";
import { api, eur, errMsg } from "../lib/api";
import { useCart } from "../context/CartContext";
import { useAuth } from "../context/AuthContext";

export function useCartQuote(shipping) {
  const { payload, promo } = useCart();
  const { user } = useAuth();
  const [quote, setQuote] = useState(null);
  const key = JSON.stringify(payload) + promo + shipping + (user ? user.user_id + user.pro_status : "");
  useEffect(() => {
    if (!payload.length) { setQuote(null); return; }
    api.post("/cart/quote", { items: payload, promo_code: promo || null, shipping_method: shipping || null }).then((r) => setQuote(r.data));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return quote;
}

export const Totals = ({ q }) => (
  <div className="space-y-2 text-sm" data-testid="cart-totals">
    <div className="flex justify-between"><span>Sous-total {q.price_mode}</span><span data-testid="totals-subtotal">{eur(q.subtotal)}</span></div>
    {q.discount > 0 && <div className="flex justify-between text-green-700"><span>Remise ({q.promo_code})</span><span data-testid="totals-discount">-{eur(q.discount)}</span></div>}
    <div className="flex justify-between"><span>{q.shipping_label}</span><span data-testid="totals-shipping">{q.shipping === 0 ? (q.shipping_method === "palette" ? "Sur devis" : "Offerte") : eur(q.shipping)}</span></div>
    {q.mode === "b2b" && <div className="flex justify-between font-semibold"><span>Total HT</span><span data-testid="totals-ht">{eur(q.total_ht)}</span></div>}
    <div className="flex justify-between text-neutral-500"><span>TVA 20 %{q.mode === "b2c" ? " (incluse)" : ""}</span><span data-testid="totals-vat">{eur(q.vat)}</span></div>
    <div className="flex justify-between pt-3 border-t border-neutral-950 text-lg font-bold"><span>Total TTC</span><span data-testid="totals-total">{eur(q.total)}</span></div>
  </div>
);

export default function Cart() {
  const { items, setQty, remove, promo, setPromo, payload } = useCart();
  const { isPro } = useAuth();
  const [code, setCode] = useState(promo);
  const q = useCartQuote(null);
  const nav = useNavigate();

  const toQuote = async () => {
    try {
      await api.post("/quotes", { items: payload.map((i) => ({ product_id: i.product_id, qty: i.qty })), message: "Devis depuis le panier" });
      toast.success("Panier transformé en demande de devis");
    } catch (e) {
      toast.error(errMsg(e));
    }
  };

  if (!items.length)
    return (
      <div className="max-w-xl mx-auto py-32 text-center" data-testid="cart-empty">
        <p className="font-display text-5xl">Panier vide</p>
        <Link to="/catalogue" className="btn-primary mt-8">Continuer mes achats</Link>
      </div>
    );

  const line = (vid) => q?.lines.find((l) => l.variant_id === vid);
  return (
    <div className="max-w-[1440px] mx-auto px-4 md:px-8 py-10">
      <h1 className="font-display text-5xl sm:text-6xl">Panier</h1>
      <div className="grid lg:grid-cols-[1fr_400px] gap-12 mt-10">
        <div className="divide-y divide-neutral-200 border-y border-neutral-200">
          {items.map((i) => {
            const l = line(i.variant_id);
            return (
              <div key={i.variant_id} className="flex gap-4 py-5" data-testid={`cart-line-${i.variant_id}`}>
                <img src={i.image} alt={i.name} className="w-24 h-28 object-cover bg-neutral-100" />
                <div className="flex-1 min-w-0">
                  <p className="eyebrow">{i.brand}</p>
                  <Link to={`/produit/${i.slug}`} className="font-semibold hover:underline">{i.name}</Link>
                  <p className="text-sm text-neutral-500">{i.color} · {i.size}</p>
                  {l && <p className="text-sm mt-1">{eur(l.unit_price)} {q.price_mode} / unité</p>}
                  <div className="flex items-center gap-4 mt-3">
                    <div className="flex items-center border border-neutral-300">
                      <button className="w-8 h-8 flex items-center justify-center" onClick={() => setQty(i.variant_id, i.qty - 1)} data-testid={`cart-minus-${i.variant_id}`}><Minus className="w-3 h-3" /></button>
                      <input className="w-12 text-center text-sm font-bold outline-none" value={i.qty} onChange={(e) => setQty(i.variant_id, Number(e.target.value) || 1)} data-testid={`cart-qty-${i.variant_id}`} />
                      <button className="w-8 h-8 flex items-center justify-center" onClick={() => setQty(i.variant_id, l ? Math.min(l.stock, i.qty + 1) : i.qty + 1)} disabled={l && i.qty >= l.stock} data-testid={`cart-plus-${i.variant_id}`}><Plus className="w-3 h-3" /></button>
                    </div>
                    <button onClick={() => remove(i.variant_id)} className="text-neutral-500 hover:text-[#FF2D2D]" data-testid={`cart-remove-${i.variant_id}`}><Trash2 className="w-4 h-4" /></button>
                  </div>
                </div>
                <p className="font-bold">{l ? eur(l.line_total) : ""}</p>
              </div>
            );
          })}
        </div>
        <aside className="bg-neutral-100 p-6 h-fit lg:sticky lg:top-28 space-y-6" data-testid="cart-summary">
          <div>
            <p className="label">Code promo</p>
            <div className="flex gap-2">
              <input className="input uppercase" value={code} onChange={(e) => setCode(e.target.value)} placeholder="BIENVENUE10" data-testid="promo-input" />
              <button className="btn-outline btn-sm h-11" onClick={() => setPromo(code.trim().toUpperCase())} data-testid="promo-apply-btn">OK</button>
            </div>
            {q?.promo_error && <p className="text-xs text-[#FF2D2D] mt-1" data-testid="promo-error">{q.promo_error}</p>}
            {q?.promo_code && <p className="text-xs text-green-700 mt-1" data-testid="promo-success">Code {q.promo_code} appliqué</p>}
          </div>
          {q && <Totals q={q} />}
          {q && q.mode === "b2c" && q.subtotal < q.free_shipping_threshold && <p className="text-xs">Plus que <b>{eur(q.free_shipping_threshold - q.subtotal + q.discount)}</b> pour la livraison offerte.</p>}
          {q?.errors?.length > 0 && (
            <div className="bg-red-50 border border-red-200 p-3 text-xs text-red-700 space-y-1" data-testid="cart-errors">{q.errors.map((e) => <p key={e}>{e}</p>)}</div>
          )}
          <button className="btn-primary w-full" disabled={!q || q.errors.length > 0} onClick={() => nav("/commande")} data-testid="checkout-btn">Passer commande</button>
          {isPro && <button className="btn-outline w-full" onClick={toQuote} data-testid="cart-to-quote-btn"><FileText className="w-4 h-4" /> Demander un devis pour ce panier</button>}
        </aside>
      </div>
    </div>
  );
}
