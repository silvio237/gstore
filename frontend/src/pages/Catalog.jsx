import { useEffect, useState } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { SlidersHorizontal, X } from "lucide-react";
import { Sheet, SheetContent, SheetTitle } from "../components/ui/sheet";
import { api, CATEGORIES, OFFER_LABEL } from "../lib/api";
import { ProductCard } from "../components/shop/ProductCard";
import { useSeo } from "../lib/seo";

const MULTI = ["marque", "taille", "couleur", "offre"];

function FilterGroup({ title, options, param, sp, toggle }) {
  if (!options?.length) return null;
  const sel = (sp.get(param) || "").split(",").filter(Boolean);
  return (
    <div className="py-5 border-b border-neutral-200">
      <p className="label">{title}</p>
      <div className="flex flex-wrap gap-2 mt-2">
        {options.map(([v, l]) => (
          <button key={v} onClick={() => toggle(param, v)} className={`chip ${sel.includes(v) ? "chip-on" : "chip-off"}`} data-testid={`filter-${param}-${v}`}>{l}</button>
        ))}
      </div>
    </div>
  );
}

function Filters({ sp, setSp, facets, category }) {
  const nav = useNavigate();
  const set = (k, v) => {
    const n = new URLSearchParams(sp);
    v ? n.set(k, v) : n.delete(k);
    n.delete("page");
    setSp(n);
  };
  const toggle = (k, v) => {
    const cur = (sp.get(k) || "").split(",").filter(Boolean);
    set(k, (cur.includes(v) ? cur.filter((x) => x !== v) : [...cur, v]).join(","));
  };
  return (
    <div data-testid="filters-panel">
      <div className="pb-5 border-b border-neutral-200">
        <p className="label">Catégorie</p>
        <select className="input mt-2" value={category || ""} onChange={(e) => { const n = new URLSearchParams(sp); MULTI.forEach((m) => n.delete(m)); n.delete("page"); nav(`/${e.target.value || "catalogue"}${n.toString() ? `?${n}` : ""}`); }} data-testid="filter-category-select">
          <option value="">Toutes</option>
          {CATEGORIES.map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}
        </select>
      </div>
      <FilterGroup title="Marque" param="marque" sp={sp} toggle={toggle} options={facets.brands?.map((b) => [b, b])} />
      <FilterGroup title="Taille / Pointure" param="taille" sp={sp} toggle={toggle} options={facets.sizes?.map((b) => [b, b])} />
      <FilterGroup title="Couleur" param="couleur" sp={sp} toggle={toggle} options={facets.colors?.map((b) => [b, b])} />
      <FilterGroup title="Type d'offre" param="offre" sp={sp} toggle={toggle} options={Object.entries(OFFER_LABEL)} />
      <div className="py-5 border-b border-neutral-200">
        <p className="label">Prix (€)</p>
        <div className="flex gap-2 mt-2" key={`${sp.get("prix_min") || ""}-${sp.get("prix_max") || ""}`}>
          <input type="number" min="0" placeholder="Min" className="input" defaultValue={sp.get("prix_min") || ""} onBlur={(e) => set("prix_min", e.target.value)} data-testid="filter-price-min" />
          <input type="number" min="0" placeholder="Max" className="input" defaultValue={sp.get("prix_max") || ""} onBlur={(e) => set("prix_max", e.target.value)} data-testid="filter-price-max" />
        </div>
      </div>
      <div className="py-5 space-y-3">
        {[["en_stock", "En stock uniquement"], ["nouveautes", "Nouveautés"]].map(([k, l]) => (
          <label key={k} className="flex items-center gap-2 text-sm font-medium cursor-pointer">
            <input type="checkbox" className="w-4 h-4 accent-neutral-950" checked={!!sp.get(k)} onChange={(e) => set(k, e.target.checked ? "1" : "")} data-testid={`filter-${k}`} /> {l}
          </label>
        ))}
      </div>
      <button className="btn-outline btn-sm w-full" onClick={() => setSp(new URLSearchParams())} data-testid="filters-reset-btn"><X className="w-4 h-4" /> Réinitialiser les filtres</button>
    </div>
  );
}

// Une catégorie a sa propre URL (/sneakers) ; /catalogue?categorie=… est redirigé
export default function Catalog({ category = "" }) {
  const [sp, setSp] = useSearchParams();
  const [data, setData] = useState({ items: [], facets: {}, total: 0, pages: 1 });
  const [loading, setLoading] = useState(true);
  const [mobile, setMobile] = useState(false);
  const page = Number(sp.get("page") || 1);
  const cat = CATEGORIES.find((c) => c.slug === category);
  const base = cat ? `/${cat.slug}` : "/catalogue";

  useEffect(() => {
    if (sp.get("categorie")) return;
    const p = new URLSearchParams(sp);
    if (category) p.set("categorie", category);
    ["en_stock", "nouveautes"].forEach((k) => p.get(k) && p.set(k, "true"));
    p.set("limite", "12");
    setLoading(true);
    api.get(`/products?${p.toString()}`).then((r) => setData(r.data)).finally(() => setLoading(false));
    window.scrollTo(0, 0);
  }, [sp, category]);

  const setParam = (k, v) => {
    const n = new URLSearchParams(sp);
    n.set(k, v);
    setSp(n);
  };
  const [intros, setIntros] = useState({});
  useEffect(() => { api.get("/categories").then((r) => setIntros(Object.fromEntries(r.data.map((c) => [c.slug, c.intro])))).catch(() => {}); }, []);
  const pageUrl = (n) => {
    return n > 1 ? `${base}?page=${n}` : base;
  };
  const filtered = ["marque", "taille", "couleur", "q", "prix_min", "prix_max", "en_stock", "nouveautes", "offre", "badge", "tri"].some((k) => sp.get(k));
  useSeo({
    title: cat ? `${cat.name}${page > 1 ? ` — page ${page}` : ""}` : `Catalogue articles de sport${page > 1 ? ` — page ${page}` : ""}`,
    description: (cat && intros[cat.slug]) || "Tous les articles de sport Aurora : maillots, survêtements, Nike Tech, sneakers, ensembles, accessoires, lots et palettes.",
    canonical: pageUrl(filtered ? 1 : page),
    noindex: !!sp.get("q"),
  });
  if (sp.get("categorie")) {
    const n = new URLSearchParams(sp);
    const slug = n.get("categorie");
    n.delete("categorie");
    const known = CATEGORIES.some((c) => c.slug === slug);
    return <Navigate replace to={`/${known ? slug : "catalogue"}${n.toString() ? `?${n}` : ""}`} />;
  }
  const title = sp.get("q") ? `« ${sp.get("q")} »` : cat ? cat.name : sp.get("badge") === "destock" ? "Déstockage" : sp.get("nouveautes") ? "Nouveautés" : "Catalogue";

  return (
    <div className="max-w-[1440px] mx-auto px-4 md:px-8 py-10">
      <p className="eyebrow">{data.total} produit(s) · prix {data.price_mode}</p>
      <h1 className="font-display text-5xl sm:text-6xl mt-2" data-testid="catalog-title">{title}</h1>
      {cat && intros[cat.slug] && !sp.get("q") && <p className="max-w-2xl text-neutral-600 mt-4" data-testid="category-intro">{intros[cat.slug]}</p>}
      <div className="flex items-center justify-between mt-8 pb-4 border-b border-neutral-950">
        <button className="lg:hidden btn-outline btn-sm" onClick={() => setMobile(true)} data-testid="open-filters-btn"><SlidersHorizontal className="w-4 h-4" /> Filtres</button>
        <div className="ml-auto flex items-center gap-2">
          <span className="text-xs font-bold uppercase hidden sm:inline">Trier</span>
          <select className="input h-9 w-48" value={sp.get("tri") || "pertinence"} onChange={(e) => setParam("tri", e.target.value)} data-testid="sort-select">
            <option value="pertinence">Pertinence</option>
            <option value="prix_asc">Prix croissant</option>
            <option value="prix_desc">Prix décroissant</option>
            <option value="nouveautes">Nouveautés</option>
          </select>
        </div>
      </div>
      <div className="grid lg:grid-cols-[260px_1fr] gap-10 mt-6">
        <aside className="hidden lg:block"><Filters sp={sp} setSp={setSp} facets={data.facets} category={category} /></aside>
        <Sheet open={mobile} onOpenChange={setMobile}>
          <SheetContent side="left" className="overflow-y-auto w-[90vw] max-w-sm">
            <SheetTitle className="font-display text-2xl mb-4">Filtres</SheetTitle>
            <Filters sp={sp} setSp={setSp} facets={data.facets} category={category} />
          </SheetContent>
        </Sheet>
        <div>
          {!loading && data.items.length === 0 && (
            <div className="py-24 text-center" data-testid="catalog-empty">
              <p className="font-display text-3xl">Aucun produit</p>
              <p className="text-neutral-500 mt-2">Essayez d'élargir vos filtres.</p>
            </div>
          )}
          <div className={`grid grid-cols-2 md:grid-cols-3 gap-x-4 gap-y-10 ${loading ? "opacity-50" : ""}`} data-testid="product-grid">
            {data.items.map((p, i) => <ProductCard key={p.id} p={p} i={i} />)}
          </div>
          {data.pages > 1 && (
            <div className="flex justify-center gap-2 mt-14" data-testid="pagination">
              {Array.from({ length: data.pages }, (_, i) => i + 1).map((n) => (
                <Link key={n} to={(() => { const q = new URLSearchParams(sp); n > 1 ? q.set("page", n) : q.delete("page"); return `${base}${q.toString() ? `?${q}` : ""}`; })()} aria-current={n === page ? "page" : undefined} className={`chip w-10 justify-center ${n === page ? "chip-on" : "chip-off"}`} data-testid={`page-btn-${n}`}>{n}</Link>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
