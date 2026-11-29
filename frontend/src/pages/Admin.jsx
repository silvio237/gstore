import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import AdminProducts from "./admin/AdminProducts";
import AdminOrders from "./admin/AdminOrders";
import { AdminOverview, AdminPros, AdminQuotes, AdminReturns, AdminPromos, AdminMessages, AdminEmails, AdminPhotos } from "./admin/AdminMisc";

const TABS = [["overview", "Tableau de bord"], ["products", "Produits & stocks"], ["orders", "Commandes"], ["pros", "Comptes pros"], ["quotes", "Devis"], ["returns", "Retours"], ["promos", "Codes promo"], ["messages", "Messages"], ["emails", "E-mails"], ["photos", "Photos"]];

export default function Admin() {
  const { user, isAdmin } = useAuth();
  const nav = useNavigate();
  const [tab, setTab] = useState("overview");
  useEffect(() => { if (user === false) nav("/connexion?next=/admin"); }, [user, nav]);
  if (user && !isAdmin) return <div className="py-32 text-center" data-testid="admin-forbidden"><p className="font-display text-4xl">Accès refusé</p><p className="text-neutral-500 mt-2">Cette page est réservée à l'administrateur.</p></div>;
  if (!isAdmin) return <div className="py-32 text-center text-neutral-400">Chargement…</div>;
  const View = { overview: () => <AdminOverview go={setTab} />, products: AdminProducts, orders: AdminOrders, pros: AdminPros, quotes: AdminQuotes, returns: AdminReturns, promos: AdminPromos, messages: AdminMessages, emails: AdminEmails, photos: AdminPhotos }[tab];
  return (
    <div className="max-w-[1440px] mx-auto px-4 md:px-8 py-10 grid grid-cols-1 lg:grid-cols-[220px_1fr] gap-10" data-testid="admin-page">
      <aside className="min-w-0">
        <p className="eyebrow">Back-office</p>
        <p className="font-display text-4xl mt-1">Admin</p>
        <nav className="mt-6 flex lg:flex-col gap-1 overflow-x-auto">
          {TABS.map(([k, l]) => (
            <button key={k} onClick={() => setTab(k)} className={`text-left whitespace-nowrap px-3 py-2 text-sm font-bold uppercase tracking-wide ${tab === k ? "bg-neutral-950 text-[#D4FF00]" : "hover:bg-neutral-100"}`} data-testid={`admin-tab-${k}`}>{l}</button>
          ))}
        </nav>
      </aside>
      <main className="min-w-0"><h1 className="font-display text-4xl mb-8">{TABS.find((t) => t[0] === tab)[1]}</h1><View /></main>
    </div>
  );
}
