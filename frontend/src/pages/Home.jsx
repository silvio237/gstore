import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Briefcase, Package, Truck, FileText } from "lucide-react";
import { api, CATEGORIES } from "../lib/api";
import { ProductCard } from "../components/shop/ProductCard";
import { Reassurance } from "../components/shop/Footer";
import { useSeo } from "../lib/seo";

const HERO = "https://images.unsplash.com/photo-1516934955-a48560318e0b?crop=entropy&cs=srgb&fm=jpg&q=85&w=1600";

function Rail({ title, query, link, testid }) {
  const [items, setItems] = useState([]);
  useEffect(() => {
    api.get(`/products?${query}&limite=8`).then((r) => setItems(r.data.items));
  }, [query]);
  return (
    <section className="max-w-[1440px] mx-auto px-4 md:px-8 mt-24" data-testid={testid}>
      <div className="flex items-end justify-between mb-8">
        <h2 className="font-display text-4xl sm:text-5xl">{title}</h2>
        <Link to={link} className="text-sm font-bold uppercase tracking-wider flex items-center gap-2 hover:gap-3 transition-all">Tout voir <ArrowRight className="w-4 h-4" /></Link>
      </div>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-x-4 gap-y-10">
        {items.map((p, i) => <ProductCard key={p.id} p={p} i={i} />)}
      </div>
    </section>
  );
}

export default function Home() {
  useSeo({
    title: "Aurora — Articles de sport de marque pour particuliers et pros",
    description: "Maillots, survêtements, Nike Tech, sneakers et accessoires de marque à l'unité pour les particuliers, en lots et palettes pour les professionnels.",
    canonical: "/",
  });
  return (
    <div>
      <section className="relative bg-neutral-950 text-white overflow-hidden grain" data-testid="hero">
        <img src={HERO} alt="Sportif en tenue d'entraînement" fetchpriority="high" className="absolute inset-0 w-full h-full object-cover opacity-60" />
        <div className="absolute inset-0 bg-gradient-to-r from-neutral-950 via-neutral-950/70 to-transparent" />
        <div className="relative max-w-[1440px] mx-auto px-4 md:px-8 py-24 md:py-36">
          <p className="eyebrow text-[#D4FF00] fade-up">Nouvelle collection · Nike Tech · Adidas · Puma · Jordan</p>
          <h1 className="font-display text-6xl sm:text-7xl lg:text-[9rem] leading-[0.9] mt-6 fade-up" style={{ animationDelay: "80ms" }}>
            Le sport<br />en <span className="text-[#D4FF00]">grand</span>.
          </h1>
          <p className="max-w-md text-neutral-300 mt-8 fade-up" style={{ animationDelay: "160ms" }}>Maillots, survêtements, sneakers et accessoires de marque. À l'unité pour vous, par lots et palettes pour les pros.</p>
          <div className="flex flex-wrap gap-3 mt-10 fade-up" style={{ animationDelay: "240ms" }}>
            <Link to="/catalogue?nouveautes=1" className="btn-volt" data-testid="hero-shop-btn">Découvrir les nouveautés</Link>
            <Link to="/espace-pro" className="btn border-2 border-white text-white hover:bg-white hover:text-neutral-950" data-testid="hero-pro-btn"><Briefcase className="w-4 h-4" /> Espace pro</Link>
          </div>
        </div>
      </section>

      <Reassurance />

      <section className="max-w-[1440px] mx-auto px-4 md:px-8 mt-20" data-testid="categories-section">
        <h2 className="font-display text-4xl sm:text-5xl mb-8">Catégories</h2>
        <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-3">
          {CATEGORIES.map((c, i) => (
            <Link key={c.slug} to={`/${c.slug}`} className={`group relative aspect-[3/4] overflow-hidden bg-neutral-900 ${i === 6 ? "col-span-2 md:col-span-1" : ""}`} data-testid={`category-tile-${c.slug}`}>
              <img src={c.img} alt={c.name} loading="lazy" className="w-full h-full object-cover opacity-80 group-hover:opacity-100 group-hover:scale-105 transition duration-700" />
              <div className="absolute inset-0 bg-gradient-to-t from-black/80 to-transparent" />
              <p className="absolute bottom-3 left-3 right-3 font-display text-xl text-white leading-tight">{c.name}</p>
            </Link>
          ))}
        </div>
      </section>

      <Rail title="Nouveautés" query="nouveautes=true&tri=nouveautes" link="/catalogue?nouveautes=1" testid="rail-new" />

      <section className="mt-24 bg-[#D4FF00]" data-testid="destock-banner">
        <div className="max-w-[1440px] mx-auto px-4 md:px-8 py-14 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div>
            <p className="eyebrow text-neutral-800">Jusqu'à -40 %</p>
            <p className="font-display text-5xl sm:text-6xl mt-2">Déstockage & promos</p>
          </div>
          <Link to="/catalogue?badge=destock" className="btn-primary">Voir les bonnes affaires</Link>
        </div>
      </section>

      <Rail title="Sneakers" query="categorie=sneakers" link="/sneakers" testid="rail-sneakers" />

      <section className="max-w-[1440px] mx-auto px-4 md:px-8 mt-24" data-testid="pro-section">
        <div className="grid lg:grid-cols-2 bg-neutral-950 text-white">
          <div className="p-10 md:p-16">
            <p className="eyebrow text-blue-400">Grossistes · Revendeurs · Clubs</p>
            <h2 className="font-display text-5xl sm:text-6xl mt-4">Achetez en volume.</h2>
            <p className="text-neutral-400 mt-6 max-w-md">Ouvrez un compte professionnel pour accéder aux prix HT dégressifs, aux lots, packs et palettes, et demander un devis personnalisé.</p>
            <div className="grid grid-cols-2 gap-6 mt-10">
              {[[Package, "Lots & palettes"], [FileText, "Devis sur mesure"], [Truck, "Transport palette"], [Briefcase, "Facturation HT"]].map(([I, t]) => (
                <div key={t} className="flex items-center gap-3 text-sm font-semibold"><I className="w-5 h-5 text-[#D4FF00]" />{t}</div>
              ))}
            </div>
            <Link to="/inscription?pro=1" className="btn-volt mt-10" data-testid="home-pro-register-btn">Demander un compte pro</Link>
          </div>
          <img src="https://images.unsplash.com/photo-1553413077-190dd305871c?crop=entropy&cs=srgb&fm=jpg&q=80&w=1200" alt="Entrepôt Aurora : lots et palettes pour les professionnels" loading="lazy" className="w-full h-full min-h-[320px] object-cover" />
        </div>
      </section>
    </div>
  );
}
