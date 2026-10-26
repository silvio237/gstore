import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "../../components/ui/dialog";
import { api, eur, errMsg, dateFr, ORDER_STATUS } from "../../lib/api";
import { StatusPill } from "../Account";

function OrderDialog({ o, onClose, onSaved }) {
  const [f, setF] = useState({ status: o.status, tracking_number: o.tracking_number || "", carrier: o.carrier || "" });
  const save = async () => {
    try {
      await api.put(`/admin/orders/${o.id}`, f);
      toast.success("Commande mise à jour");
      onSaved();
    } catch (e) { toast.error(errMsg(e)); }
  };
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto" data-testid="admin-order-dialog">
        <DialogHeader><DialogTitle className="font-display text-2xl">Commande {o.number}</DialogTitle></DialogHeader>
        <div className="grid sm:grid-cols-2 gap-4 text-sm">
          <div><p className="label">Client</p><p>{o.name} · {o.email}<br />{o.phone}</p>{o.company && <p className="mt-1 text-blue-700 font-semibold">{o.company.company} · SIRET {o.company.siret}</p>}</div>
          <div><p className="label">Livraison</p><p>{o.shipping_label}<br />{o.relay_point || `${o.address.line1} ${o.address.line2 || ""}, ${o.address.postal_code} ${o.address.city}`}</p></div>
          <div><p className="label">Paiement</p><p>{o.payment_method === "card" ? "Carte (Stripe)" : "Virement / différé"} · {o.customer_type.toUpperCase()}</p></div>
          <div><p className="label">Totaux</p><p>HT {eur(o.total_ht)} · TVA {eur(o.vat)} · <b>TTC {eur(o.total)}</b>{o.promo_code && ` · code ${o.promo_code}`}</p></div>
        </div>
        <table className="admin-table w-full mt-2"><tbody>{o.lines.map((l) => <tr key={l.variant_id}><td>{l.name}<br /><span className="text-xs font-mono text-neutral-500">{l.sku} · {l.size} · {l.color}</span></td><td>× {l.qty}</td><td>{eur(l.line_total)}</td></tr>)}</tbody></table>
        <div className="grid sm:grid-cols-3 gap-3">
          <div><label className="label">Statut</label><select className="input h-10" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })} data-testid="admin-order-status-select">{Object.entries(ORDER_STATUS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
          <div><label className="label">Transporteur</label><input className="input h-10" value={f.carrier} onChange={(e) => setF({ ...f, carrier: e.target.value })} placeholder="Colissimo…" data-testid="admin-order-carrier" /></div>
          <div><label className="label">N° de suivi</label><input className="input h-10" value={f.tracking_number} onChange={(e) => setF({ ...f, tracking_number: e.target.value })} data-testid="admin-order-tracking" /></div>
        </div>
        <button className="btn-primary" onClick={save} disabled={o.status === "cancelled"} data-testid="admin-order-save-btn">Enregistrer</button>
      </DialogContent>
    </Dialog>
  );
}

export default function AdminOrders() {
  const [list, setList] = useState([]);
  const [status, setStatus] = useState("");
  const [type, setType] = useState("");
  const [open, setOpen] = useState(null);
  const load = () => api.get(`/admin/orders?status=${status}&type=${type}`).then((r) => setList(r.data));
  useEffect(() => { load(); }, [status, type]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div data-testid="admin-orders">
      <div className="flex flex-wrap gap-3 mb-6">
        <select className="input h-10 w-56" value={status} onChange={(e) => setStatus(e.target.value)} data-testid="admin-orders-status-filter"><option value="">Tous les statuts</option>{Object.entries(ORDER_STATUS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        <select className="input h-10 w-44" value={type} onChange={(e) => setType(e.target.value)} data-testid="admin-orders-type-filter"><option value="">B2C + B2B</option><option value="b2c">Particuliers</option><option value="b2b">Professionnels</option></select>
      </div>
      <div className="overflow-x-auto">
        <table className="admin-table w-full">
          <thead><tr><th>N°</th><th>Date</th><th>Client</th><th>Type</th><th>Paiement</th><th>Statut</th><th>Total TTC</th></tr></thead>
          <tbody>
            {list.map((o) => (
              <tr key={o.id} className="cursor-pointer hover:bg-neutral-50" onClick={() => setOpen(o)} data-testid={`admin-order-row-${o.number}`}>
                <td className="font-mono font-bold">{o.number}</td><td>{dateFr(o.created_at)}</td><td>{o.name}<br /><span className="text-xs text-neutral-500">{o.email}</span></td>
                <td>{o.customer_type.toUpperCase()}</td><td>{o.payment_method === "card" ? "Carte" : "Virement"}</td><td><StatusPill s={o.status} /></td><td className="font-bold">{eur(o.total)}</td>
              </tr>
            ))}
            {!list.length && <tr><td colSpan={7} className="text-center text-neutral-500 py-10">Aucune commande</td></tr>}
          </tbody>
        </table>
      </div>
      {open && <OrderDialog o={open} onClose={() => setOpen(null)} onSaved={() => { setOpen(null); load(); }} />}
    </div>
  );
}
