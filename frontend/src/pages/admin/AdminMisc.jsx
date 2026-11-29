import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Euro, Package, Users, FileText, RotateCcw, AlertTriangle } from "lucide-react";
import { api, eur, errMsg, dateFr } from "../../lib/api";
import { StatusPill } from "../Account";

export function AdminOverview({ go }) {
  const [s, setS] = useState(null);
  useEffect(() => { api.get("/admin/stats").then((r) => setS(r.data)); }, []);
  if (!s) return null;
  const cards = [[Euro, "CA total TTC", eur(s.revenue_total), `Ce mois : ${eur(s.revenue_month)}`, "orders"], [Package, "À préparer", s.to_prepare, `${s.pending_payment} en attente de paiement`, "orders"], [Users, "Pros à valider", s.pros_pending, `${s.customers} clients`, "pros"], [FileText, "Devis en attente", s.quotes_pending, "", "quotes"], [RotateCcw, "Retours à traiter", s.returns_pending, "", "returns"]];
  return (
    <div className="space-y-10" data-testid="admin-overview">
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        {cards.map(([I, l, v, sub, tab]) => (
          <button key={l} onClick={() => go(tab)} className="card-flat p-5 text-left hover:border-neutral-950 transition-colors" data-testid={`stat-${tab}-${l.split(" ")[0]}`}>
            <I className="w-5 h-5" /><p className="eyebrow mt-4">{l}</p><p className="font-display text-4xl mt-1">{v}</p>{sub && <p className="text-xs text-neutral-500 mt-1">{sub}</p>}
          </button>
        ))}
      </div>
      <p className="text-sm">CA particuliers : <b>{eur(s.revenue_b2c)}</b> · CA professionnels : <b>{eur(s.revenue_b2b)}</b> · {s.orders_count} commande(s) payée(s)</p>
      <div className="grid lg:grid-cols-2 gap-8">
        <div><p className="font-display text-2xl mb-3">Dernières commandes</p>
          <div className="overflow-x-auto"><table className="admin-table w-full"><tbody>{s.recent_orders.map((o) => <tr key={o.id}><td className="font-mono">{o.number}</td><td>{o.name}</td><td><StatusPill s={o.status} /></td><td>{eur(o.total)}</td></tr>)}</tbody></table></div>
        </div>
        <div><p className="font-display text-2xl mb-3 flex items-center gap-2"><AlertTriangle className="w-5 h-5 text-[#FF2D2D]" /> Stock bas</p>
          <table className="admin-table w-full" data-testid="low-stock-table"><tbody>{s.low_stock.map((p) => <tr key={p.id}><td>{p.name}</td><td className="font-mono text-xs">{p.sku}</td><td className="font-bold text-red-600">{p.stock}</td></tr>)}</tbody></table>
        </div>
      </div>
    </div>
  );
}

const PRO_ST = { pending: "En attente", approved: "Validé", rejected: "Refusé" };
export function AdminPros() {
  const [list, setList] = useState([]);
  const [st, setSt] = useState("pending");
  const load = () => api.get(`/admin/pros?status=${st}`).then((r) => setList(r.data));
  useEffect(() => { load(); }, [st]); // eslint-disable-line react-hooks/exhaustive-deps
  const decide = async (u, decision) => {
    const note = decision === "reject" ? window.prompt("Motif du refus (optionnel)") || "" : "";
    try { await api.post(`/admin/pros/${u.user_id}/decision`, { decision, note }); toast.success(decision === "approve" ? "Compte pro validé — email envoyé" : "Demande refusée — email envoyé"); load(); } catch (e) { toast.error(errMsg(e)); }
  };
  return (
    <div data-testid="admin-pros">
      <div className="flex gap-2 mb-6">{Object.entries(PRO_ST).map(([k, l]) => <button key={k} onClick={() => setSt(k)} className={`chip ${st === k ? "chip-on" : "chip-off"}`} data-testid={`pros-filter-${k}`}>{l}</button>)}</div>
      <div className="overflow-x-auto"><table className="admin-table w-full">
        <thead><tr><th>Société</th><th>Contact</th><th>SIRET / TVA</th><th>Activité</th><th>Demande</th><th>Statut</th><th></th></tr></thead>
        <tbody>
          {list.map((u) => (
            <tr key={u.user_id} data-testid={`pro-row-${u.email}`}>
              <td className="font-semibold">{u.company?.company}</td><td>{u.name}<br /><span className="text-xs text-neutral-500">{u.email}</span></td>
              <td className="font-mono text-xs">{u.company?.siret}<br />{u.company?.vat_number}</td><td>{u.company?.activity}</td><td>{dateFr(u.pro_requested_at)}</td><td><StatusPill s={u.pro_status} map={PRO_ST} /></td>
              <td className="whitespace-nowrap space-x-2">
                {u.pro_status !== "approved" && <button className="btn-primary btn-sm" onClick={() => decide(u, "approve")} data-testid={`pro-approve-${u.email}`}>Valider</button>}
                {u.pro_status !== "rejected" && <button className="btn-outline btn-sm" onClick={() => decide(u, "reject")} data-testid={`pro-reject-${u.email}`}>Refuser</button>}
              </td>
            </tr>
          ))}
          {!list.length && <tr><td colSpan={7} className="text-center text-neutral-500 py-10">Aucun compte</td></tr>}
        </tbody>
      </table></div>
    </div>
  );
}

const Q_ST = { pending: "En attente", answered: "Répondu", accepted: "Accepté", declined: "Refusé" };
function QuoteCard({ q, reload }) {
  const [f, setF] = useState({ status: q.status === "pending" ? "answered" : q.status, proposed_amount_ht: q.proposed_amount_ht || "", admin_reply: q.admin_reply || "" });
  const save = async () => {
    try { await api.put(`/admin/quotes/${q.id}`, { ...f, proposed_amount_ht: f.proposed_amount_ht ? Number(f.proposed_amount_ht) : null }); toast.success("Réponse envoyée"); reload(); } catch (e) { toast.error(errMsg(e)); }
  };
  const est = q.items.reduce((s, i) => s + i.catalog_price_ht * i.qty, 0);
  return (
    <div className="card-flat p-5 space-y-3" data-testid={`admin-quote-${q.number}`}>
      <div className="flex flex-wrap gap-3 items-center"><span className="font-mono font-bold">{q.number}</span><span>{q.company} · {q.name}</span><span className="text-xs text-neutral-500">{dateFr(q.created_at)}</span><StatusPill s={q.status} map={Q_ST} /><span className="ml-auto text-sm">Tarif catalogue : <b>{eur(est)} HT</b></span></div>
      <p className="text-sm">{q.items.map((i) => `${i.name} × ${i.qty}`).join(" · ")}</p>
      {q.message && <p className="text-sm italic text-neutral-600">« {q.message} »</p>}
      <div className="grid sm:grid-cols-[160px_160px_1fr_auto] gap-2">
        <select className="input h-10" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })} data-testid={`quote-status-${q.number}`}>{Object.entries(Q_ST).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        <input type="number" className="input h-10" placeholder="Montant HT" value={f.proposed_amount_ht} onChange={(e) => setF({ ...f, proposed_amount_ht: e.target.value })} data-testid={`quote-amount-${q.number}`} />
        <input className="input h-10" placeholder="Message au client" value={f.admin_reply} onChange={(e) => setF({ ...f, admin_reply: e.target.value })} data-testid={`quote-reply-${q.number}`} />
        <button className="btn-primary btn-sm h-10" onClick={save} data-testid={`quote-save-${q.number}`}>Répondre</button>
      </div>
    </div>
  );
}

export function AdminQuotes() {
  const [list, setList] = useState([]);
  const load = () => api.get("/admin/quotes").then((r) => setList(r.data));
  useEffect(() => { load(); }, []);
  return <div className="space-y-4" data-testid="admin-quotes">{list.map((q) => <QuoteCard key={q.id} q={q} reload={load} />)}{!list.length && <p className="text-neutral-500">Aucune demande de devis.</p>}</div>;
}

const R_ST = { requested: "Demandé", accepted: "Accepté", refused: "Refusé" };
export function AdminReturns() {
  const [list, setList] = useState([]);
  const load = () => api.get("/admin/returns").then((r) => setList(r.data));
  useEffect(() => { load(); }, []);
  const decide = async (r, status) => {
    const admin_note = window.prompt("Note pour le client (optionnel)") || "";
    try { await api.put(`/admin/returns/${r.id}`, { status, admin_note }); toast.success("Retour mis à jour"); load(); } catch (e) { toast.error(errMsg(e)); }
  };
  return (
    <div className="overflow-x-auto"><table className="admin-table w-full" data-testid="admin-returns">
      <thead><tr><th>N°</th><th>Commande</th><th>Client</th><th>Articles</th><th>Motif</th><th>Reçu le</th><th>Statut</th><th></th></tr></thead>
      <tbody>
        {list.map((r) => (
          <tr key={r.id} data-testid={`admin-return-${r.number}`}>
            <td className="font-mono">{r.number}</td><td className="font-mono">{r.order_number}</td><td>{r.name}</td><td>{r.items.map((i) => `${i.name} (${i.size}) × ${i.qty}`).join(", ")}</td><td>{r.reason}</td><td>{new Date(r.created_at).toLocaleString("fr-FR")}</td><td><StatusPill s={r.status} map={R_ST} /></td>
            <td className="whitespace-nowrap space-x-2">{r.status === "requested" && <><button className="btn-primary btn-sm" onClick={() => decide(r, "accepted")} data-testid={`return-accept-${r.number}`}>Accepter</button><button className="btn-outline btn-sm" onClick={() => decide(r, "refused")} data-testid={`return-refuse-${r.number}`}>Refuser</button></>}</td>
          </tr>
        ))}
        {!list.length && <tr><td colSpan={8} className="text-center text-neutral-500 py-10">Aucun retour</td></tr>}
      </tbody>
    </table></div>
  );
}

export function AdminPromos() {
  const [list, setList] = useState([]);
  const [f, setF] = useState({ code: "", type: "percent", value: 10, expires_at: "", min_amount: 0, audience: "all" });
  const load = () => api.get("/admin/promos").then((r) => setList(r.data));
  useEffect(() => { load(); }, []);
  const create = async (e) => {
    e.preventDefault();
    try { await api.post("/admin/promos", { ...f, value: Number(f.value), min_amount: Number(f.min_amount), expires_at: f.expires_at || null }); toast.success("Code créé"); setF({ ...f, code: "" }); load(); } catch (e2) { toast.error(errMsg(e2)); }
  };
  const del = async (c) => { await api.delete(`/admin/promos/${c}`); load(); };
  return (
    <div className="space-y-8" data-testid="admin-promos">
      <form onSubmit={create} className="grid sm:grid-cols-3 lg:grid-cols-7 gap-2 items-end">
        <div><label className="label">Code</label><input required className="input h-10 uppercase" value={f.code} onChange={(e) => setF({ ...f, code: e.target.value })} data-testid="promo-code-input" /></div>
        <div><label className="label">Type</label><select className="input h-10" value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })} data-testid="promo-type-select"><option value="percent">%</option><option value="amount">€</option></select></div>
        <div><label className="label">Valeur</label><input type="number" className="input h-10" value={f.value} onChange={(e) => setF({ ...f, value: e.target.value })} data-testid="promo-value-input" /></div>
        <div><label className="label">Minimum €</label><input type="number" className="input h-10" value={f.min_amount} onChange={(e) => setF({ ...f, min_amount: e.target.value })} /></div>
        <div><label className="label">Expire le</label><input type="date" className="input h-10" value={f.expires_at} onChange={(e) => setF({ ...f, expires_at: e.target.value })} data-testid="promo-expiry-input" /></div>
        <div><label className="label">Public</label><select className="input h-10" value={f.audience} onChange={(e) => setF({ ...f, audience: e.target.value })}><option value="all">Tous</option><option value="b2c">Particuliers</option><option value="b2b">Pros</option></select></div>
        <button className="btn-primary h-10" data-testid="promo-create-btn">Créer</button>
      </form>
      <div className="overflow-x-auto"><table className="admin-table w-full">
        <thead><tr><th>Code</th><th>Réduction</th><th>Minimum</th><th>Public</th><th>Expiration</th><th></th></tr></thead>
        <tbody>{list.map((p) => <tr key={p.code} data-testid={`promo-row-${p.code}`}><td className="font-mono font-bold">{p.code}</td><td>{p.type === "percent" ? `${p.value} %` : eur(p.value)}</td><td>{eur(p.min_amount)}</td><td>{{ all: "Tous", b2c: "Particuliers", b2b: "Pros" }[p.audience]}</td><td>{p.expires_at ? dateFr(p.expires_at) : "—"}</td><td><button className="text-red-600 text-xs font-bold uppercase" onClick={() => del(p.code)} data-testid={`promo-delete-${p.code}`}>Supprimer</button></td></tr>)}</tbody>
      </table></div>
    </div>
  );
}

export function AdminMessages() {
  const [list, setList] = useState([]);
  useEffect(() => { api.get("/admin/messages").then((r) => setList(r.data)); }, []);
  return <div className="space-y-3" data-testid="admin-messages">{list.map((m) => <div key={m.id} className="card-flat p-4 text-sm"><p className="font-bold">{m.subject || "Sans objet"} — {m.name} &lt;{m.email}&gt; <span className="font-normal text-neutral-500">· {dateFr(m.created_at)}</span></p><p className="mt-2 whitespace-pre-wrap">{m.message}</p></div>)}{!list.length && <p className="text-neutral-500">Aucun message.</p>}</div>;
}

export function AdminEmails() {
  const [d, setD] = useState(null);
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState(null);
  const load = () => api.get("/admin/emails").then((r) => setD(r.data));
  useEffect(() => { load(); }, []);
  const test = async () => {
    setBusy(true); setRes(null);
    try { const r = await api.post("/admin/emails/test"); setRes(r.data); r.data.ok ? toast.success(`E-mail de test envoyé à ${r.data.to}`) : toast.error("Échec de l'envoi"); }
    catch (e) { toast.error(errMsg(e)); }
    setBusy(false); load();
  };
  if (!d) return null;
  return (
    <div className="space-y-6" data-testid="admin-emails">
      <div className="card-flat p-5 text-sm space-y-1">
        <p>Service d'envoi : <b>{d.provider}</b>{d.provider === "brevo" && !d.brevo_key_set && <span className="text-red-600"> — BREVO_API_KEY manquante</span>}{d.provider === "console" && <span className="text-red-600"> — aucun service configuré, les e-mails ne partent pas</span>}</p>
        <p>Expéditeur : <b>{d.from}</b></p>
        <p>Notifications admin : <b>{d.admin_notify || "non défini (ADMIN_NOTIFY_EMAIL)"}</b></p>
        <button onClick={test} disabled={busy} className="btn-primary mt-3" data-testid="email-test-btn">{busy ? "Envoi…" : "Envoyer un e-mail de test"}</button>
        {res && !res.ok && <p className="mt-3 bg-red-50 border border-red-200 p-3 font-mono text-xs break-all" data-testid="email-test-error">{res.error}</p>}
        {res && res.ok && <p className="mt-3 bg-green-50 border border-green-200 p-3">Envoyé à {res.to}. Vérifiez aussi le dossier spam.</p>}
      </div>
      <div className="overflow-x-auto"><table className="admin-table w-full text-sm"><tbody>
        {d.logs.map((l, i) => <tr key={i}><td className="whitespace-nowrap">{dateFr(l.at)}</td><td>{l.to}</td><td>{l.subject}</td><td className={l.status === "sent" ? "text-green-700 font-bold" : "text-red-600 font-bold"}>{l.status === "sent" ? "envoyé" : "échec"}</td><td className="font-mono text-xs break-all">{l.error || ""}</td></tr>)}
      </tbody></table>{!d.logs.length && <p className="text-neutral-500">Aucun envoi enregistré.</p>}</div>
    </div>
  );
}

const JOB_ST = { running: "En cours…", done: "Terminé", stopped_quota: "Arrêté : la base approche de sa limite de stockage", error: "Interrompu par une erreur", interrupted: "Interrompu (serveur redémarré) — relancez pour reprendre" };
export function AdminPhotos() {
  const [j, setJ] = useState(null);
  const load = () => api.get("/admin/photos/import").then((r) => setJ(r.data)).catch(() => {});
  useEffect(() => { load(); }, []);
  useEffect(() => {
    if (j?.status !== "running") return undefined;
    const t = setTimeout(load, 3000);
    return () => clearTimeout(t);
  }, [j]);
  const start = async () => {
    try { await api.post("/admin/photos/import"); toast.success("Import lancé"); load(); } catch (e) { toast.error(errMsg(e)); }
  };
  if (!j) return null;
  const running = j.status === "running";
  const pct = j.total ? Math.round(((j.done || 0) + (j.failed || 0)) / j.total * 100) : 0;
  return (
    <div className="space-y-6 text-sm" data-testid="admin-photos">
      <div className="card-flat p-5 space-y-2">
        <p>Les photos hébergées sur les sites des marques (Nike, Adidas, Puma…) peuvent disparaître à tout moment. Cet outil les copie sur votre propre stockage et met à jour les fiches produits. Vos produits ne sont pas modifiés autrement.</p>
        <p>Photos encore externes : <b>{j.remaining}</b> · Taille de la base : <b>{j.db_size_mb} Mo</b></p>
        <button onClick={start} disabled={running || !j.remaining} className="btn-primary mt-2" data-testid="photo-import-btn">{running ? "Import en cours…" : j.remaining ? "Rapatrier les photos" : "Toutes les photos sont rapatriées"}</button>
        {running && <p className="text-neutral-500">Laissez cette page ouverte pendant l'import (plusieurs minutes).</p>}
      </div>
      {j.status && (
        <div className="card-flat p-5 space-y-2">
          <p>Statut : <b>{JOB_ST[j.status] || j.status}</b></p>
          {j.total > 0 && <div className="h-2 bg-neutral-200"><div className="h-2 bg-neutral-950" style={{ width: `${pct}%` }} /></div>}
          <p>{j.done || 0} copiée(s) · {j.failed || 0} échec(s) sur {j.total || 0} · {((j.bytes || 0) / 1024 / 1024).toFixed(1)} Mo ajoutés</p>
          {!!j.errors?.length && <div className="font-mono text-xs bg-red-50 border border-red-200 p-3 space-y-1 break-all">{j.errors.map((e, i) => <p key={i}>{e}</p>)}</div>}
        </div>
      )}
    </div>
  );
}
