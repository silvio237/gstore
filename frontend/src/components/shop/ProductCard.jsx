import { Link } from "react-router-dom";
import { BADGES, eur, OFFER_LABEL } from "../../lib/api";

export const BadgeList = ({ badges = [], className = "" }) => (
  <div className={`flex flex-wrap gap-1 ${className}`}>
    {[...new Set(badges)].map((b) =>
      BADGES[b] ? (
        <span key={b} className={`text-[10px] font-bold uppercase tracking-wider px-2 py-1 ${BADGES[b].cls}`} data-testid={`badge-${b}`}>{BADGES[b].label}</span>
      ) : null
    )}
  </div>
);

export const PriceBlock = ({ p, big = false }) => {
  const size = big ? "text-3xl" : "text-base";
  if (p.price_mode === "HT") {
    return (
      <div data-testid="price-pro">
        <span className={`font-bold ${size}`}>{eur(p.price)} <span className="text-xs font-semibold text-neutral-500">HT</span></span>
        {p.from_price < p.price && <p className="text-xs text-blue-600 font-semibold">dès {eur(p.from_price)} HT · min. {p.min_qty_pro}</p>}
      </div>
    );
  }
  if (p.price == null) return <p className="text-sm font-bold text-blue-600" data-testid="price-pro-only">Réservé aux professionnels</p>;
  return (
    <div className="flex items-baseline gap-2 flex-wrap" data-testid="price-b2c">
      <span className={`font-bold ${size} ${p.compare_at ? "text-[#FF2D2D]" : ""}`}>{eur(p.price)}</span>
      {p.compare_at && <span className="text-sm text-neutral-400 line-through">{eur(p.compare_at)}</span>}
      {big && <span className="text-xs text-neutral-500">TTC</span>}
    </div>
  );
};

export const ProductCard = ({ p, i = 0 }) => (
  <Link to={`/produit/${p.slug}`} className="group block fade-up" style={{ animationDelay: `${(i % 8) * 50}ms` }} data-testid={`product-card-${p.slug}`}>
    <div className="relative aspect-[4/5] bg-neutral-100 overflow-hidden">
      <img src={p.images?.[0]} alt={p.name} loading="lazy" className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-105" />
      {p.images?.[1] && <img src={p.images[1]} alt={`${p.name} — autre vue`} loading="lazy" className="absolute inset-0 w-full h-full object-cover opacity-0 group-hover:opacity-100 transition-opacity duration-500" />}
      <BadgeList badges={p.badges} className="absolute top-3 left-3" />
      {p.offer_type !== "unit" && <span className="absolute bottom-3 left-3 bg-white text-neutral-950 text-[10px] font-bold uppercase px-2 py-1">{OFFER_LABEL[p.offer_type]} de {p.lot_size}</span>}
      {p.stock_total === 0 && <span className="absolute inset-x-0 bottom-0 bg-neutral-950/80 text-white text-xs font-bold uppercase text-center py-2">Épuisé</span>}
    </div>
    <div className="pt-3 space-y-1">
      <p className="eyebrow">{p.brand}</p>
      <p className="font-semibold text-sm leading-snug line-clamp-2">{p.name}</p>
      <PriceBlock p={p} />
    </div>
  </Link>
);
