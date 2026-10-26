import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Plus, Trash2, Pencil } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "../../components/ui/dialog";
import { api, eur, errMsg, CATEGORIES, BADGES, OFFER_LABEL } from "../../lib/api";
import { ImageManager } from "../../components/shop/ImageManager";

const EMPTY = { name: "", brand: "Nike", category: "maillots", sku: "", description: "", images: [], price_ttc: "", compare_at_ttc: "", lowest_30d_ttc: "", pro_price_ht: "", tiers: [], min_qty_pro: 5, offer_type: "unit", lot_size: 1, lot_composition: "", pro_only: false, badges: [], is_new: false, variants: [{ size: "M", color: "Noir", stock: 10 }], active: true };

function Rows({ rows, setRows, cols, testid }) {
  return (
    <div className="space-y-2" data-testid={testid}>
      {rows.map((r, i) => (
        <div key={i} className="flex gap-2">
          {cols.map(([k, ph, type]) => (
            <input key={k} type={type || "text"} placeholder={ph} className="input h-9" value={r[k] ?? ""} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, [k]: type === "number" ? Number(e.target.value) : e.target.value } : x)))} />
          ))}
          <button type="button" onClick={() => setRows(rows.filter((_, j) => j !== i))} className="px-2 text-neutral-500 hover:text-red-600"><Trash2 className="w-4 h-4" /></button>
        </div>
      ))}
      <button type="button" className="text-xs font-bold uppercase underline" onClick={() => setRows([...rows, Object.fromEntries(cols.map(([k, , t]) => [k, t === "number" ? 0 : ""]))])}>+ Ajouter une ligne</button>
    </div>
  );
}

function ProductForm({ initial, onSaved, onClose }) {
  const [f, setF] = useState({ ...EMPTY, ...initial, images: initial?.images || [] });
  const [imgs, setImgs] = useState(initial?.images || []);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value });
  const num = (v) => (v === "" || v == null ? null : Number(v));
  const save = async () => {
    const body = { ...f, images: imgs, price_ttc: num(f.price_ttc), compare_at_ttc: num(f.compare_at_ttc), lowest_30d_ttc: num(f.lowest_30d_ttc), pro_price_ht: Number(f.pro_price_ht) || 0, min_qty_pro: Number(f.min_qty_pro) || 1, lot_size: Number(f.lot_size) || 1 };
    try {
      const { data } = initial?.id ? await api.put(`/admin/products/${initial.id}`, body) : await api.post("/admin/products", body);
      toast.success("Produit enregistré");
      onSaved(data);
    } catch (e) { toast.error(errMsg(e)); }
  };
  const In = ({ k, l, type = "text" }) => (<div><label className="label">{l}</label><input type={type} className="input h-10" value={f[k] ?? ""} onChange={set(k)} data-testid={`pf-${k}`} /></div>);
  return (
    <div className="space-y-5" data-testid="product-form">
      <div className="grid grid-cols-2 gap-3">
        {In({ k: "name", l: "Nom" })}{In({ k: "brand", l: "Marque" })}
        <div><label className="label">Catégorie</label><select className="input h-10" value={f.category} onChange={set("category")} data-testid="pf-category">{CATEGORIES.map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}</select></div>
        {In({ k: "sku", l: "Référence (SKU)" })}
      </div>
      <div><label className="label">Description</label><textarea className="textarea" value={f.description} onChange={set("description")} data-testid="pf-description" /></div>
      <div><label className="label">Photos</label><ImageManager images={imgs} setImages={setImgs} /></div>
      <div className="grid grid-cols-3 gap-3">{In({ k: "price_ttc", l: "Prix TTC particulier", type: "number" })}{In({ k: "compare_at_ttc", l: "Ancien prix TTC", type: "number" })}{In({ k: "lowest_30d_ttc", l: "Prix + bas 30 j", type: "number" })}</div>
      <div className="grid grid-cols-3 gap-3">
        {In({ k: "pro_price_ht", l: "Prix pro HT", type: "number" })}{In({ k: "min_qty_pro", l: "Qté min. pro", type: "number" })}
        <div><label className="label">Type d'offre</label><select className="input h-10" value={f.offer_type} onChange={set("offer_type")} data-testid="pf-offer">{Object.entries(OFFER_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
      </div>
      {f.offer_type !== "unit" && <div className="grid grid-cols-[120px_1fr] gap-3">{In({ k: "lot_size", l: "Pièces / lot", type: "number" })}{In({ k: "lot_composition", l: "Composition du lot" })}</div>}
      <div><label className="label">Paliers dégressifs HT</label><Rows testid="pf-tiers" rows={f.tiers} setRows={(t) => setF({ ...f, tiers: t })} cols={[["min_qty", "Qté min", "number"], ["price_ht", "Prix HT", "number"]]} /></div>
      <div><label className="label">Variantes & stock</label><Rows testid="pf-variants" rows={f.variants} setRows={(v) => setF({ ...f, variants: v })} cols={[["size", "Taille/Pointure"], ["color", "Couleur"], ["stock", "Stock", "number"]]} /></div>
      <div className="flex flex-wrap gap-2">
        {Object.entries(BADGES).filter(([k]) => !["new", "last_sizes"].includes(k)).map(([k, b]) => (
          <button type="button" key={k} onClick={() => setF({ ...f, badges: f.badges.includes(k) ? f.badges.filter((x) => x !== k) : [...f.badges, k] })} className={`chip ${f.badges.includes(k) ? "chip-on" : "chip-off"}`} data-testid={`pf-badge-${k}`}>{b.label}</button>
        ))}
      </div>
      <div className="flex flex-wrap gap-5 text-sm font-medium">
        {[["is_new", "Nouveauté"], ["pro_only", "Réservé aux pros"], ["active", "Visible en boutique"]].map(([k, l]) => <label key={k} className="flex items-center gap-2"><input type="checkbox" checked={!!f[k]} onChange={set(k)} data-testid={`pf-${k}`} />{l}</label>)}
      </div>
      <div className="flex gap-3"><button className="btn-primary" onClick={save} data-testid="pf-save-btn">Enregistrer</button><button className="btn-outline" onClick={onClose}>Annuler</button></div>
    </div>
  );
}

export default function AdminProducts() {
  const [list, setList] = useState([]);
  const [q, setQ] = useState("");
  const [edit, setEdit] = useState(null);
  const reqId = useRef(0);
  const load = () => {
    const id = ++reqId.current;
    return api.get(`/admin/products?q=${encodeURIComponent(q)}`).then((r) => { if (id === reqId.current) setList(r.data); });
  };
  useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t); }, [q]); // eslint-disable-line react-hooks/exhaustive-deps
  const del = async (p) => {
    if (!window.confirm(`Supprimer ${p.name} ?`)) return;
    await api.delete(`/admin/products/${p.id}`);
    load();
  };
  return (
    <div data-testid="admin-products">
      <div className="flex gap-3 mb-6">
        <input className="input max-w-sm" placeholder="Rechercher nom, SKU, marque" value={q} onChange={(e) => setQ(e.target.value)} data-testid="admin-product-search" />
        <button className="btn-primary ml-auto" onClick={() => setEdit({})} data-testid="admin-new-product-btn"><Plus className="w-4 h-4" /> Nouveau produit</button>
      </div>
      <div className="overflow-x-auto">
        <table className="admin-table w-full">
          <thead><tr><th>Produit</th><th>SKU</th><th>Prix TTC</th><th>Prix pro HT</th><th>Offre</th><th>Stock</th><th></th></tr></thead>
          <tbody>
            {list.map((p) => {
              const s = p.variants.reduce((a, v) => a + v.stock, 0);
              return (
                <tr key={p.id} data-testid={`admin-product-row-${p.sku}`}>
                  <td><div className="flex items-center gap-3"><img src={p.images[0]} alt="" className="w-10 h-12 object-cover" /><div><p className="font-semibold">{p.name}</p><p className="text-xs text-neutral-500">{p.brand} · {CATEGORIES.find((c) => c.slug === p.category)?.name || p.category}{!p.active && " · masqué"}</p></div></div></td>
                  <td className="font-mono text-xs">{p.sku}</td>
                  <td>{p.price_ttc ? eur(p.price_ttc) : "—"}</td>
                  <td>{eur(p.pro_price_ht)}</td>
                  <td>{OFFER_LABEL[p.offer_type]}</td>
                  <td className={s <= 15 ? "text-red-600 font-bold" : ""}>{s}</td>
                  <td className="whitespace-nowrap"><button onClick={() => setEdit(p)} className="p-1" data-testid={`admin-edit-${p.sku}`}><Pencil className="w-4 h-4" /></button><button onClick={() => del(p)} className="p-1 text-red-600" data-testid={`admin-delete-${p.sku}`}><Trash2 className="w-4 h-4" /></button></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <Dialog open={!!edit} onOpenChange={(o) => !o && setEdit(null)}>
        <DialogContent className="max-w-3xl w-[95vw] max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle className="font-display text-2xl">{edit?.id ? "Modifier le produit" : "Nouveau produit"}</DialogTitle></DialogHeader>
          {edit && <ProductForm initial={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); load(); }} />}
        </DialogContent>
      </Dialog>
    </div>
  );
}
