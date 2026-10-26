import { Link } from "react-router-dom";
import Logo from "./Logo";
import { ShieldCheck, Truck, RotateCcw, Headphones } from "lucide-react";

const COLS = [
  { title: "Boutique", links: [["Nouveautés", "/catalogue?nouveautes=1"], ["Déstockage", "/catalogue?badge=destock"], ["Sneakers", "/catalogue?categorie=sneakers"], ["Lots & Palettes", "/catalogue?categorie=lots-palettes"]] },
  { title: "Aide", links: [["FAQ", "/faq"], ["Contact", "/contact"], ["Politique de retours", "/pages/retours"], ["Mon compte", "/compte"]] },
  { title: "Légal", links: [["Mentions légales", "/pages/mentions-legales"], ["CGV particuliers", "/pages/cgv"], ["CGV professionnels", "/pages/cgv-pro"], ["Confidentialité", "/pages/confidentialite"], ["Cookies", "/pages/cookies"]] },
];

export const Reassurance = () => (
  <div className="grid grid-cols-2 md:grid-cols-4 border-y border-neutral-200" data-testid="reassurance">
    {[[ShieldCheck, "Paiement sécurisé", "CB, Visa, Mastercard — 3D Secure"], [Truck, "Livraison rapide", "Domicile, point relais ou palette"], [RotateCcw, "Retours 14 jours", "Demande en ligne simplifiée"], [Headphones, "Service client", "Réponse sous 24h ouvrées"]].map(([Icon, t, s]) => (
      <div key={t} className="flex items-start gap-3 p-6 border-r border-neutral-200 last:border-r-0">
        <Icon className="w-6 h-6 shrink-0" strokeWidth={1.6} />
        <div><p className="font-bold text-sm uppercase tracking-wide">{t}</p><p className="text-xs text-neutral-500 mt-1">{s}</p></div>
      </div>
    ))}
  </div>
);

export const Footer = () => (
  <footer className="bg-neutral-950 text-white mt-24" data-testid="footer">
    <div className="max-w-[1440px] mx-auto px-4 md:px-8 py-16 grid gap-12 md:grid-cols-5">
      <div className="md:col-span-2">
           <Logo onDark height={64} />
        <p className="text-neutral-400 text-sm mt-4 max-w-sm">Articles de sport de marque pour particuliers et professionnels. Maillots, survêtements, Nike Tech, sneakers et lots revendeurs.</p>
        <Link to="/espace-pro" className="btn-volt mt-8">Ouvrir un compte pro</Link>
      </div>
      {COLS.map((c) => (
        <div key={c.title}>
          <p className="eyebrow text-neutral-500 mb-4">{c.title}</p>
          <ul className="space-y-2">
            {c.links.map(([l, to]) => (
              <li key={to}><Link to={to} className="text-sm text-neutral-300 hover:text-[#D4FF00] transition-colors">{l}</Link></li>
            ))}
          </ul>
        </div>
      ))}
    </div>
    <div className="border-t border-neutral-800">
      <div className="max-w-[1440px] mx-auto px-4 md:px-8 py-6 flex flex-col md:flex-row justify-between gap-2 text-xs text-neutral-500">
        <span>© {new Date().getFullYear()} g_store — Tous droits réservés. Les marques citées appartiennent à leurs propriétaires.</span>
        <span>Paiement sécurisé SSL · Conforme RGPD</span>
      </div>
    </div>
  </footer>
);
