import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { LogOut, Briefcase } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../components/ui/tabs";
import { api, eur, errMsg, dateFr, ORDER_STATUS } from "../lib/api";
import { useAuth } from "../context/AuthContext";

export const StatusPill = ({ s, map = ORDER_STATUS }) => {
  const color = { paid: "bg-green-100 text-green-800", delivered: "bg-neutral-950 text-white", shipped: "bg-blue-100 text-blue-800", preparing: "bg-amber-100 text-amber-800", cancelled: "bg-red-100 text-red-700", refused: "bg-red-100 text-red-700", declined: "bg-red-100 text-red-700", rejected: "bg-red-100 text-red-700", accepted: "bg-green-100 text-green-800", approved: "bg-green-100 text-green-800", answered: "bg-blue-100 text-blue-800" }[s] || "bg-neutral-200 text-neutral-800";
  return <span className={`inline-block text-[10px] font-bold uppercase tracking-wider px-2 py-1 ${color}`} data-testid={`status-${s}`}>{map[s] || s}</span>;
};

const QUOTE_STATUS = { pending: "En attente", answered: "Réponse reçue", accepted: "Accepté", declined: "Refusé" };
const RETURN_STATUS = { requested: "Demandé", accepted: "Accepté", refused: "Refusé" };
const PRO_STATUS = { none: "Aucun", pending: "En attente de validation", approved: "Validé", rejected: "Refusé" };

function Orders() {
  const [orders, setOrders] = useState(null);
  useEffect(() => { api.get("/account/orders").then((r) => setOrders(r.data)); }, []);
  if (!orders) return null;
  if (!orders.length) return <p className="text-neutral-500" data-testid="no-orders">Aucune commande pour le moment. <Link to="/catalogue" className="underline">Découvrir le catalogue</Link></p>;
  return (
    <div className="divide-y divide-neutral-200 border-y border-neutral-200" data-testid="orders-list">
      {orders.map((o) => (
        <Link key={o.id} to={`/compte/commandes/${o.id}`} className="flex flex-wrap items-center gap-4 py-4 hover:bg-neutral-50 px-2" data-testid={`order-row-${o.number}`}>
          <span className="font-mono font-bold">{o.number}</span>
          <span className="text-sm text-neutral-500">{dateFr(o.created_at)}</span>
          <StatusPill s={o.status} />
          <span className="text-sm">{o.lines.reduce((s, l) => s + l.qty, 0)} article(s)</span>
          <span className="ml-auto font-bold">{eur(o.total)}</span>
        </Link>
      ))}
    </div>
  );
}

function Profile() {
  const { user, setUser } = useAuth();
  const [f, setF] = useState({ name: user.name, phone: user.phone || "" });
  const [addr, setAddr] = useState(user.addresses?.[0] || { line1: "", line2: "", postal_code: "", city: "", country: "France" });
  const save = async () => {
    try {
      const { data } = await api.put("/account/profile", f);
      await api.put("/account/addresses", { addresses: [addr] });
      setUser({ ...data, addresses: [addr] });
      toast.success("Informations enregistrées");
    } catch (e) { toast.error(errMsg(e)); }
  };
  const a = (k) => (e) => setAddr({ ...addr, [k]: e.target.value });
  return (
    <div className="max-w-xl space-y-4" data-testid="profile-form">
      <div className="grid sm:grid-cols-2 gap-4">
        <div><label className="label">Nom</label><input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} data-testid="profile-name" /></div>
        <div><label className="label">Téléphone</label><input className="input" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} data-testid="profile-phone" /></div>
      </div>
      <p className="font-display text-2xl pt-4">Adresse de livraison</p>
      <input className="input" placeholder="Adresse" value={addr.line1} onChange={a("line1")} data-testid="address-line1" />
      <input className="input" placeholder="Complément" value={addr.line2} onChange={a("line2")} />
      <div className="grid grid-cols-3 gap-3">
        <input className="input" placeholder="Code postal" value={addr.postal_code} onChange={a("postal_code")} data-testid="address-postal" />
        <input className="input col-span-2" placeholder="Ville" value={addr.city} onChange={a("city")} data-testid="address-city" />
      </div>
      <button className="btn-primary" onClick={save} data-testid="profile-save-btn">Enregistrer</button>
    </div>
  );
}

function ProTab() {
  const { user, setUser } = useAuth();
  const c = user.company || {};
  const [f, setF] = useState({ company: c.company || "", siret: c.siret || "", vat_number: c.vat_number || "", activity: c.activity || "", phone: c.phone || "" });
  const [quotes, setQuotes] = useState([]);
  useEffect(() => { if (user.pro_status === "approved") api.get("/account/quotes").then((r) => setQuotes(r.data)); }, [user.pro_status]);
  const submit = async (e) => {
    e.preventDefault();
    try {
      const { data } = await api.post("/account/pro-request", f);
      setUser(data);
      toast.success("Demande envoyée");
    } catch (e2) { toast.error(errMsg(e2)); }
  };
  return (
    <div className="space-y-8">
      <div className="flex items-center gap-3" data-testid="pro-status">
        <Briefcase className="w-5 h-5" /><span className="font-bold">Statut pro :</span><StatusPill s={user.pro_status} map={PRO_STATUS} />
        {user.pro_note && <span className="text-sm text-neutral-500">({user.pro_note})</span>}
      </div>
      {user.pro_status === "approved" ? (
        <div>
          <p className="text-sm">Société : <b>{c.company}</b> · SIRET {c.siret} · TVA {c.vat_number || "—"}</p>
          <p className="font-display text-2xl mt-8 mb-4">Mes devis</p>
          {!quotes.length && <p className="text-neutral-500 text-sm">Aucun devis. Demandez-en un depuis une fiche produit ou votre panier.</p>}
          <div className="space-y-3" data-testid="quotes-list">
            {quotes.map((q) => (
              <div key={q.id} className="card-flat p-4" data-testid={`quote-${q.number}`}>
                <div className="flex flex-wrap items-center gap-3"><span className="font-mono font-bold">{q.number}</span><span className="text-sm text-neutral-500">{dateFr(q.created_at)}</span><StatusPill s={q.status} map={QUOTE_STATUS} />{q.proposed_amount_ht && <span className="ml-auto font-bold">{eur(q.proposed_amount_ht)} HT</span>}</div>
                <p className="text-sm mt-2">{q.items.map((i) => `${i.name} × ${i.qty}`).join(" · ")}</p>
                {q.admin_reply && <p className="text-sm mt-2 bg-neutral-100 p-3">Réponse g_store : {q.admin_reply}</p>}
              </div>
            ))}
          </div>
        </div>
      ) : user.pro_status === "pending" ? (
        <p className="bg-amber-50 border border-amber-200 p-4 text-sm" data-testid="pro-pending-msg">Votre demande pour <b>{c.company}</b> est en cours d'étude. Vous recevrez un email dès sa validation.</p>
      ) : (
        <form onSubmit={submit} className="max-w-xl space-y-4" data-testid="pro-request-form">
          <p className="text-sm text-neutral-600">Revendeur, club, boutique ? Demandez l'accès aux prix HT dégressifs, aux lots et palettes.</p>
          <input required className="input" placeholder="Raison sociale" value={f.company} onChange={(e) => setF({ ...f, company: e.target.value })} data-testid="pro-company" />
          <div className="grid grid-cols-2 gap-3">
            <input required minLength={9} className="input" placeholder="SIRET" value={f.siret} onChange={(e) => setF({ ...f, siret: e.target.value })} data-testid="pro-siret" />
            <input className="input" placeholder="N° TVA intracom." value={f.vat_number} onChange={(e) => setF({ ...f, vat_number: e.target.value })} data-testid="pro-vat" />
          </div>
          <input className="input" placeholder="Activité" value={f.activity} onChange={(e) => setF({ ...f, activity: e.target.value })} data-testid="pro-activity" />
          <button className="btn-primary" data-testid="pro-request-submit">Envoyer la demande</button>
        </form>
      )}
    </div>
  );
}

function Returns() {
  const [list, setList] = useState([]);
  useEffect(() => { api.get("/account/returns").then((r) => setList(r.data)); }, []);
  if (!list.length) return <p className="text-neutral-500 text-sm">Aucune demande de retour. Les retours se demandent depuis le détail d'une commande livrée (14 jours).</p>;
  return (
    <div className="space-y-3" data-testid="returns-list">
      {list.map((r) => (
        <div key={r.id} className="card-flat p-4">
          <div className="flex flex-wrap items-center gap-3"><span className="font-mono font-bold">{r.number}</span><span className="text-sm">Commande {r.order_number}</span><StatusPill s={r.status} map={RETURN_STATUS} /><span className="ml-auto text-xs text-neutral-500">Reçue le {new Date(r.created_at).toLocaleString("fr-FR")}</span></div>
          <p className="text-sm mt-2">{r.items.map((i) => `${i.name} (${i.size}) × ${i.qty}`).join(" · ")} — {r.reason}</p>
          {r.admin_note && <p className="text-sm mt-2 bg-neutral-100 p-2">{r.admin_note}</p>}
        </div>
      ))}
    </div>
  );
}

export default function Account() {
  const { user, logout } = useAuth();
  const nav = useNavigate();
  useEffect(() => { if (user === false) nav("/connexion"); }, [user, nav]);
  if (!user) return <div className="py-32 text-center text-neutral-400">Chargement…</div>;
  return (
    <div className="max-w-[1200px] mx-auto px-4 md:px-8 py-10" data-testid="account-page">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div><p className="eyebrow">Mon compte</p><h1 className="font-display text-5xl mt-1">Salut {user.name.split(" ")[0]}</h1><p className="text-sm text-neutral-500">{user.email}</p></div>
        <button className="btn-outline btn-sm" onClick={async () => { await logout(); nav("/"); }} data-testid="logout-btn"><LogOut className="w-4 h-4" /> Déconnexion</button>
      </div>
      <Tabs defaultValue="orders" className="mt-10">
        <TabsList className="bg-transparent border-b border-neutral-200 rounded-none w-full justify-start h-auto p-0 gap-6 overflow-x-auto">
          {[["orders", "Commandes"], ["returns", "Retours"], ["profile", "Profil & adresse"], ["pro", "Espace pro"]].map(([v, l]) => (
            <TabsTrigger key={v} value={v} className="rounded-none px-0 pb-3 font-bold uppercase text-xs tracking-wider data-[state=active]:shadow-none data-[state=active]:border-b-2 data-[state=active]:border-neutral-950" data-testid={`account-tab-${v}`}>{l}</TabsTrigger>
          ))}
        </TabsList>
        <TabsContent value="orders" className="pt-8"><Orders /></TabsContent>
        <TabsContent value="returns" className="pt-8"><Returns /></TabsContent>
        <TabsContent value="profile" className="pt-8"><Profile /></TabsContent>
        <TabsContent value="pro" className="pt-8"><ProTab /></TabsContent>
      </Tabs>
    </div>
  );
}
