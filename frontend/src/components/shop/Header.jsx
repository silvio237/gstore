import { useState } from "react";
import Logo from "./Logo";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import { Search, ShoppingBag, User, Menu, Briefcase, Shield } from "lucide-react";
import { Sheet, SheetContent, SheetTrigger, SheetTitle } from "../ui/sheet";
import { useAuth } from "../../context/AuthContext";
import { useCart } from "../../context/CartContext";
import { CATEGORIES } from "../../lib/api";

const ANNOUNCE = ["Livraison offerte dès 80 € (particuliers)", "Retours gratuits sous 14 jours", "Espace pro : prix HT dégressifs, lots & palettes", "Paiement 100 % sécurisé"];

function Announce() {
  const row = [...ANNOUNCE, ...ANNOUNCE];
  return (
    <div className="bg-neutral-950 text-white text-[11px] font-bold uppercase tracking-[0.18em] overflow-hidden h-8 flex items-center" data-testid="announce-bar">
      <div className="marquee flex gap-12 whitespace-nowrap">
        {row.map((t, i) => (
          <span key={i} className="flex items-center gap-12">
            {t} <span className="text-[#D4FF00]">●</span>
          </span>
        ))}
      </div>
    </div>
  );
}

function SearchBox({ onDone }) {
  const [q, setQ] = useState("");
  const nav = useNavigate();
  const submit = (e) => {
    e.preventDefault();
    nav(`/catalogue?q=${encodeURIComponent(q)}`);
    onDone?.();
  };
  return (
    <form onSubmit={submit} className="relative w-full" data-testid="search-form">
      <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-neutral-500" />
      <input data-testid="search-input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Rechercher…" className="input pl-9 bg-neutral-100 border-transparent" />
    </form>
  );
}

export const Header = () => {
  const { user, isPro, isAdmin } = useAuth();
  const { count } = useCart();
  const [open, setOpen] = useState(false);
  const { search } = useLocation();
  const navCls = ({ isActive }) => `text-[13px] font-bold uppercase tracking-wider whitespace-nowrap py-1 border-b-2 ${isActive ? "border-neutral-950" : "border-transparent hover:border-neutral-400"}`;
  return (
    <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-neutral-200">
      <Announce />
      <div className="max-w-[1440px] mx-auto px-4 md:px-8 h-16 flex items-center gap-4 md:gap-8">
        <Sheet open={open} onOpenChange={setOpen}>
          <SheetTrigger asChild>
            <button className="lg:hidden" data-testid="mobile-menu-btn" aria-label="Menu"><Menu /></button>
          </SheetTrigger>
          <SheetContent side="left" className="w-[85vw] max-w-sm">
               <SheetTitle><Logo height={36} /></SheetTitle>
            <div className="mt-6"><SearchBox onDone={() => setOpen(false)} /></div>
            <nav className="mt-6 flex flex-col">
              {CATEGORIES.map((c) => (
                <Link key={c.slug} to={`/catalogue?categorie=${c.slug}`} onClick={() => setOpen(false)} className="font-display text-2xl py-2 border-b border-neutral-100" data-testid={`mobile-nav-${c.slug}`}>{c.name}</Link>
              ))}
              <Link to="/espace-pro" onClick={() => setOpen(false)} className="font-display text-2xl py-2 text-blue-600">Espace pro</Link>
            </nav>
          </SheetContent>
        </Sheet>
           <Link to="/" className="shrink-0" data-testid="logo-link" aria-label="Aurora — accueil"><Logo height={38} /></Link>
        <nav className="hidden lg:flex items-center gap-6 overflow-x-auto">
          {CATEGORIES.map((c) => (
            <NavLink key={c.slug} to={`/catalogue?categorie=${c.slug}`} className={() => navCls({ isActive: search.includes(`categorie=${c.slug}`) })} data-testid={`nav-${c.slug}`}>
              {c.name}
            </NavLink>
          ))}
        </nav>
        <div className="hidden md:block flex-1 max-w-sm ml-auto"><SearchBox /></div>
        <div className="flex items-center gap-4 ml-auto md:ml-0">
          {isPro && <span className="hidden sm:inline-flex items-center gap-1 bg-blue-600 text-white text-[10px] font-bold uppercase tracking-wider px-2 h-6" data-testid="pro-mode-badge"><Briefcase className="w-3 h-3" />Pro · HT</span>}
          {isAdmin && <Link to="/admin" data-testid="admin-link" className="inline-flex items-center gap-1 text-xs font-bold uppercase"><Shield className="w-4 h-4" /><span className="hidden sm:inline">Admin</span></Link>}
          {!isPro && !isAdmin && <Link to="/espace-pro" className="hidden xl:inline text-xs font-bold uppercase tracking-wider text-blue-600" data-testid="header-pro-link">Espace pro</Link>}
          <Link to={user ? "/compte" : "/connexion"} data-testid="account-link" aria-label="Compte"><User className="w-5 h-5" /></Link>
          <Link to="/panier" className="relative" data-testid="cart-link" aria-label="Panier">
            <ShoppingBag className="w-5 h-5" />
            {count > 0 && <span className="absolute -top-2 -right-2 bg-[#D4FF00] text-neutral-950 text-[10px] font-bold w-5 h-5 rounded-full flex items-center justify-center" data-testid="cart-count">{count}</span>}
          </Link>
        </div>
      </div>
    </header>
  );
};
