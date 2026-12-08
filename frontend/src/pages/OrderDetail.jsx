import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { toast } from "sonner";
import { api, eur, errMsg, ORDER_STATUS } from "../lib/api";
import { StatusPill } from "./Account";

const STEPS = ["paid", "preparing", "shipped", "delivered"];

function ReturnForm({ order, onDone }) {
  const [sel, setSel] = useState({});
  const [reason, setReason] = useState("");
  const submit = async () => {
    const items = Object.entries(sel).filter(([, q]) => q > 0).map(([variant_id, qty]) => ({ variant_id, qty }));
    if (!items.length) return toast.error("Sélectionnez au moins un article");
    try {
      await api.post("/account/returns", { order_id: order.id, items, reason });
      toast.success("Demande de retour envoyée — accusé de réception par email");
      onDone();
    } catch (e) { toast.error(errMsg(e)); }
  };
  return (
    <div className="card-flat p-5 space-y-4" data-testid="return-form">
      <p className="font-display text-2xl">Demander un retour</p>
      {order.lines.map((l) => (
        <div key={l.variant_id} className="flex items-center gap-3 text-sm">
          <span className="flex-1">{l.name} — {l.size} / {l.color}</span>
          <select className="input w-24 h-9" value={sel[l.variant_id] || 0} onChange={(e) => setSel({ ...sel, [l.variant_id]: Number(e.target.value) })} data-testid={`return-qty-${l.variant_id}`}>
            {Array.from({ length: l.qty + 1 }, (_, i) => <option key={i} value={i}>{i}</option>)}
          </select>
        </div>
      ))}
      <select className="input" value={reason} onChange={(e) => setReason(e.target.value)} data-testid="return-reason">
        <option value="">Motif du retour…</option>
        {["Taille trop petite", "Taille trop grande", "Article défectueux", "Ne correspond pas à la description", "Changement d'avis"].map((r) => <option key={r}>{r}</option>)}
      </select>
      <button className="btn-primary" disabled={!reason} onClick={submit} data-testid="return-submit-btn">Envoyer la demande</button>
    </div>
  );
}

export default function OrderDetail() {
  const { id } = useParams();
  const [o, setO] = useState(null);
  const [showReturn, setShowReturn] = useState(false);
  const load = () => api.get(`/account/orders/${id}`).then((r) => setO(r.data));
  useEffect(() => { load(); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!o) return <div className="py-32 text-center text-neutral-400">Chargement…</div>;
  const deliveredAt = o.delivered_at ? new Date(o.delivered_at) : null;
  const returned = (o.returns || []).filter((r) => r.status !== "refused").flatMap((r) => r.items).reduce((s, i) => s + i.qty, 0);
  const canReturn = o.status === "delivered" && deliveredAt && Date.now() - deliveredAt.getTime() < 14 * 864e5 && returned < o.lines.reduce((s, l) => s + l.qty, 0);
  const RS = { requested: "demandé", accepted: "accepté", refused: "refusé" };
  const stepIdx = STEPS.indexOf(o.status);
  return (
    <div className="max-w-[1000px] mx-auto px-4 md:px-8 py-10 space-y-10" data-testid="order-detail">
      <div>
        <Link to="/compte" className="text-sm underline">← Mes commandes</Link>
        <h1 className="font-display text-5xl mt-3">Commande <span className="font-mono text-3xl">{o.number}</span></h1>
        <div className="flex gap-3 items-center mt-2"><StatusPill s={o.status} /><span className="text-sm text-neutral-500">{new Date(o.created_at).toLocaleString("fr-FR")}</span></div>
      </div>
      {o.status !== "cancelled" && (
        <div className="grid grid-cols-4 gap-2" data-testid="order-timeline">
          {STEPS.map((s, i) => (
            <div key={s}><div className={`h-1.5 ${i <= stepIdx ? "bg-neutral-950" : "bg-neutral-200"}`} /><p className={`text-xs mt-2 font-bold uppercase ${i <= stepIdx ? "" : "text-neutral-400"}`}>{ORDER_STATUS[s]}</p></div>
          ))}
        </div>
      )}
      {o.tracking_number && <p className="bg-blue-50 p-4 text-sm" data-testid="tracking-info">Transporteur : <b>{o.carrier}</b> · N° de suivi : <b className="font-mono">{o.tracking_number}</b></p>}
      <div className="grid md:grid-cols-[1fr_300px] gap-8">
        <div className="divide-y divide-neutral-200 border-y border-neutral-200">
          {o.lines.map((l) => (
            <div key={l.variant_id} className="flex gap-4 py-4 text-sm">
              <img src={l.image} alt={l.name} className="w-16 h-20 object-cover" />
              <div className="flex-1"><p className="font-semibold">{l.name}</p><p className="text-neutral-500">{l.size} · {l.color} × {l.qty}</p></div>
              <span className="font-bold">{eur(l.line_total)}</span>
            </div>
          ))}
        </div>
        <div className="bg-neutral-100 p-5 text-sm space-y-2 h-fit">
          <div className="flex justify-between"><span>Sous-total {o.price_mode}</span><span>{eur(o.subtotal)}</span></div>
          {o.discount > 0 && <div className="flex justify-between"><span>Remise</span><span>-{eur(o.discount)}</span></div>}
          <div className="flex justify-between"><span>Livraison</span><span>{o.shipping === 0 ? (o.shipping_method === "palette" ? "Sur devis" : "Offerte") : eur(o.shipping)}</span></div>
          <div className="flex justify-between"><span>TVA 20 %{o.price_mode === "TTC" ? " (incluse)" : ""}</span><span>{eur(o.vat)}</span></div>
          <div className="flex justify-between font-bold text-base border-t border-neutral-950 pt-2"><span>Total TTC</span><span>{eur(o.total)}</span></div>
          <p className="pt-3 text-xs text-neutral-500">{o.shipping_label}<br />{o.relay_point || `${o.address.line1}, ${o.address.postal_code} ${o.address.city}`}</p>
        </div>
      </div>
      {o.returns?.length > 0 && <p className="text-sm" data-testid="order-returns">Retour(s) : {o.returns.map((r) => `${r.number} (${RS[r.status] || r.status})`).join(", ")}</p>}
      {canReturn && !showReturn && <button className="btn-outline" onClick={() => setShowReturn(true)} data-testid="open-return-btn">Demander un retour</button>}
      {showReturn && <ReturnForm order={o} onDone={() => { setShowReturn(false); load(); }} />}
    </div>
  );
}
