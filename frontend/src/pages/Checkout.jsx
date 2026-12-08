import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { Lock, CreditCard, Landmark } from "lucide-react";
import { api, eur, errMsg } from "../lib/api";
import { useCart } from "../context/CartContext";
import { useAuth } from "../context/AuthContext";
import { Totals, useCartQuote } from "./Cart";

const F = ({ label, children }) => (<div><label className="label">{label}</label>{children}</div>);

export default function Checkout() {
  const { items, payload, promo } = useCart();
  const { user, isPro } = useAuth();
  const nav = useNavigate();
  const [ship, setShip] = useState(null);
  const q = useCartQuote(ship);
  const [busy, setBusy] = useState(false);
  const [pay, setPay] = useState("card");
  const [f, setF] = useState({ email: "", name: "", phone: "", line1: "", line2: "", postal_code: "", city: "", country: "France", relay_point: "" });
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  useEffect(() => {
    if (!items.length) nav("/panier");
  }, [items, nav]);
  useEffect(() => {
    if (user) {
      const a = user.addresses?.[0] || {};
      setF((x) => ({ ...x, email: user.email, name: user.name, phone: user.phone || "", ...a }));
    }
  }, [user]);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const { data } = await api.post("/checkout", {
        items: payload, promo_code: promo || null, shipping_method: q.shipping_method, email: f.email, name: f.name, phone: f.phone,
        address: { line1: f.line1, line2: f.line2, postal_code: f.postal_code, city: f.city, country: f.country }, relay_point: f.relay_point,
        payment_method: pay, origin_url: window.location.origin,
      });
      if (data.checkout_url) window.location.href = data.checkout_url;
      else nav(`/payment/success?order=${data.order_id}`);
    } catch (err) {
      toast.error(errMsg(err));
      setBusy(false);
    }
  };

  if (!q) return <div className="py-32 text-center text-neutral-400">Chargement…</div>;
  const relay = q.shipping_method === "relay";
  return (
    <form onSubmit={submit} className="max-w-[1200px] mx-auto px-4 md:px-8 py-10" data-testid="checkout-form">
      <h1 className="font-display text-5xl sm:text-6xl">Commande</h1>
      {!user && <p className="text-sm mt-3">Commande sans compte possible · <Link to="/connexion?next=/commande" className="underline font-semibold">Se connecter</Link></p>}
      <div className="grid lg:grid-cols-[1fr_400px] gap-12 mt-10">
        <div className="space-y-10">
          <section className="space-y-4">
            <p className="font-display text-2xl">1. Coordonnées</p>
            <div className="grid sm:grid-cols-2 gap-4">
              <F label="Email"><input required type="email" className="input" value={f.email} onChange={set("email")} data-testid="checkout-email" /></F>
              <F label="Nom complet"><input required className="input" value={f.name} onChange={set("name")} data-testid="checkout-name" /></F>
              <F label="Téléphone"><input className="input" value={f.phone} onChange={set("phone")} data-testid="checkout-phone" /></F>
            </div>
          </section>
          <section className="space-y-4">
            <p className="font-display text-2xl">2. Livraison</p>
            <div className="grid sm:grid-cols-2 gap-3">
              {q.shipping_options.map((o) => (
                <label key={o.id} className={`border-2 p-4 cursor-pointer ${q.shipping_method === o.id ? "border-neutral-950" : "border-neutral-200"}`} data-testid={`shipping-${o.id}`}>
                  <input type="radio" className="hidden" checked={q.shipping_method === o.id} onChange={() => setShip(o.id)} />
                  <p className="font-bold text-sm">{o.label}</p>
                  <p className="text-sm text-neutral-500">{o.id === "palette" ? "Tarif communiqué après commande" : `${eur(o.price)} ${q.price_mode}`}</p>
                </label>
              ))}
            </div>
            {relay && <F label="Point relais choisi (nom et adresse)"><input required className="input" value={f.relay_point} onChange={set("relay_point")} placeholder="Ex : Tabac du Centre, 12 rue de Paris, 75011 Paris" data-testid="checkout-relay" /></F>}
            <div className="grid sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2"><F label={relay ? "Adresse de facturation" : "Adresse"}><input required={!relay} className="input" value={f.line1} onChange={set("line1")} data-testid="checkout-line1" /></F></div>
              <F label="Complément"><input className="input" value={f.line2} onChange={set("line2")} /></F>
              <F label="Code postal"><input required={!relay} className="input" value={f.postal_code} onChange={set("postal_code")} data-testid="checkout-postal" /></F>
              <F label="Ville"><input required={!relay} className="input" value={f.city} onChange={set("city")} data-testid="checkout-city" /></F>
              <F label="Pays"><input className="input" value={f.country} onChange={set("country")} /></F>
            </div>
          </section>
          <section className="space-y-3">
            <p className="font-display text-2xl">3. Paiement</p>
            {[["card", CreditCard, "Carte bancaire", "Paiement sécurisé via Stripe (Visa, Mastercard, CB)"], ...(isPro ? [["transfer", Landmark, "Virement / paiement différé", "Commande validée par notre équipe à réception du paiement"]] : [])].map(([id, I, t, s]) => (
              <label key={id} className={`flex gap-3 border-2 p-4 cursor-pointer ${pay === id ? "border-neutral-950" : "border-neutral-200"}`} data-testid={`payment-${id}`}>
                <input type="radio" className="hidden" checked={pay === id} onChange={() => setPay(id)} />
                <I className="w-5 h-5" />
                <div><p className="font-bold text-sm">{t}</p><p className="text-xs text-neutral-500">{s}</p></div>
              </label>
            ))}
          </section>
        </div>
        <aside className="bg-neutral-100 p-6 h-fit lg:sticky lg:top-28 space-y-5">
          <p className="font-display text-2xl">Récapitulatif</p>
          <div className="space-y-3 max-h-64 overflow-auto">
            {q.lines.map((l) => (
              <div key={l.variant_id} className="flex gap-3 text-sm">
                <img src={l.image} alt={l.name} className="w-12 h-14 object-cover" />
                <div className="flex-1"><p className="font-semibold leading-tight">{l.name}</p><p className="text-neutral-500 text-xs">{l.size} · {l.color} × {l.qty}</p></div>
                <span>{eur(l.line_total)}</span>
              </div>
            ))}
          </div>
          <Totals q={q} />
          {q.errors.length > 0 && <div className="text-xs text-red-700">{q.errors[0]}</div>}
          <p className="text-xs text-neutral-500">En validant, vous acceptez nos <Link to={isPro ? "/pages/cgv-pro" : "/pages/cgv"} className="underline">CGV</Link>.</p>
          <button className="btn-primary w-full" disabled={busy || q.errors.length > 0} data-testid="place-order-btn"><Lock className="w-4 h-4" />{busy ? "Traitement…" : pay === "card" ? `Payer ${eur(q.total)}` : "Valider la commande"}</button>
        </aside>
      </div>
    </form>
  );
}
