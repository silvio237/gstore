import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";
import { Minus, Plus, Truck, RotateCcw, FileText } from "lucide-react";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "../components/ui/accordion";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "../components/ui/dialog";
import { api, eur, errMsg, OFFER_LABEL, CATEGORIES } from "../lib/api";
import { useCart } from "../context/CartContext";
import { useAuth } from "../context/AuthContext";
import { useSeo } from "../lib/seo";
import { BadgeList, PriceBlock, ProductCard } from "../components/shop/ProductCard";

const unitFor = (p, q) => [...(p.tiers || [])].sort((a, b) => a.min_qty - b.min_qty).reduce((acc, t) => (q >= t.min_qty ? t.price_ht : acc), p.price);

function ProPanel({ p, qty, setQty, onQuote }) {
  const unit = unitFor(p, qty);
  return (
    <div className="border-2 border-blue-600 p-5 space-y-4" data-testid="pro-panel">
      <p className="eyebrow text-blue-600">Tarifs professionnels HT</p>
      <table className="w-full text-sm" data-testid="tier-table">
        <thead><tr className="text-left text-xs uppercase text-neutral-500"><th className="py-1">Quantité</th><th>Prix unitaire HT</th></tr></thead>
        <tbody>
          {p.tiers.map((t, i) => (
            <tr key={t.min_qty} className={`border-t border-neutral-200 ${unit === t.price_ht ? "font-bold" : ""}`}>
              <td className="py-2">{t.min_qty}{p.tiers[i + 1] ? ` – ${p.tiers[i + 1].min_qty - 1}` : "+"} {p.offer_type !== "unit" ? OFFER_LABEL[p.offer_type].toLowerCase() + "(s)" : "pcs"}</td>
              <td>{eur(t.price_ht)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {p.lot_composition && <p className="text-sm"><span className="font-bold">Composition :</span> {p.lot_composition}</p>}
      <div className="bg-neutral-100 p-4" data-testid="price-simulator">
        <p className="label">Simulateur</p>
        <div className="flex items-center gap-3">
          <input type="number" min={1} value={qty} onChange={(e) => setQty(Math.max(1, Number(e.target.value) || 1))} className="input w-28" data-testid="simulator-qty-input" />
          <div className="text-sm">
            <p><span className="font-bold" data-testid="simulator-unit">{eur(unit)}</span> HT / unité</p>
            <p>Total : <span className="font-bold" data-testid="simulator-total">{eur(unit * qty)}</span> HT · {eur(unit * qty * 1.2)} TTC</p>
          </div>
        </div>
        {qty < p.min_qty_pro && <p className="text-xs text-[#FF2D2D] mt-2 font-semibold">Quantité minimale : {p.min_qty_pro}</p>}
      </div>
      <button className="btn-outline w-full" onClick={onQuote} data-testid="request-quote-btn"><FileText className="w-4 h-4" /> Demander un devis</button>
    </div>
  );
}

function QuoteDialog({ open, setOpen, p, qty }) {
  const [q, setQ] = useState(qty);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { setQ(qty); }, [qty, open]);
  const send = async () => {
    setBusy(true);
    try {
      await api.post("/quotes", { items: [{ product_id: p.id, qty: q }], message: msg });
      toast.success("Demande de devis envoyée — suivez-la dans votre espace pro");
      setOpen(false);
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent data-testid="quote-dialog">
        <DialogHeader><DialogTitle className="font-display text-2xl">Demande de devis</DialogTitle></DialogHeader>
        <p className="text-sm font-semibold">{p.name}</p>
        <label className="label mt-2">Quantité souhaitée</label>
        <input type="number" min={1} className="input" value={q} onChange={(e) => setQ(Math.max(1, Number(e.target.value) || 1))} data-testid="quote-qty-input" />
        <label className="label mt-2">Message (tailles, délais, personnalisation…)</label>
        <textarea className="textarea" value={msg} onChange={(e) => setMsg(e.target.value)} data-testid="quote-message-input" />
        <button className="btn-primary w-full mt-2" disabled={busy} onClick={send} data-testid="quote-submit-btn">Envoyer la demande</button>
      </DialogContent>
    </Dialog>
  );
}

export default function Product() {
  const { slug } = useParams();
  const nav = useNavigate();
  const { add } = useCart();
  const { isPro } = useAuth();
  const [p, setP] = useState(null);
  const [img, setImg] = useState(0);
  const [color, setColor] = useState("");
  const [size, setSize] = useState("");
  const [qty, setQty] = useState(1);
  const [quote, setQuote] = useState(false);

  useEffect(() => {
    setP(null);
    api.get(`/products/${slug}`).then((r) => {
      if (r.data.slug !== slug) return nav(`/produit/${r.data.slug}`, { replace: true }); // ancienne URL
      setP(r.data);
      setColor(r.data.colors[0]);
      setSize("");
      setImg(0);
      setQty(r.data.price_mode === "HT" ? r.data.min_qty_pro : 1);
    }).catch(() => setP(false));
  }, [slug, isPro, nav]);

  // marque devant le nom sauf si le nom la contient déjà (« Air Jordan 1 Low »), « JORDAN » → « Jordan »
  const brand = p ? (p.brand === p.brand.toUpperCase() ? p.brand.charAt(0) + p.brand.slice(1).toLowerCase() : p.brand) : "";
  const seoName = p ? (p.name.toLowerCase().includes(p.brand.toLowerCase()) ? p.name : `${brand} ${p.name}`) : "";
  useSeo(p === false ? { title: "Produit introuvable", noindex: true } : {
    title: seoName,
    description: p && `${seoName}${p.price != null ? ` à ${eur(p.price)}` : ""} sur Aurora. Livraison 48-72h, retours 14 jours. ${p.description || ""}`.slice(0, 158),
    canonical: p && `/produit/${p.slug}`,
  });

  const variants = useMemo(() => (p ? p.variants.filter((v) => v.color === color) : []), [p, color]);
  const variant = variants.find((v) => v.size === size);

  if (p === false) return <div className="py-32 text-center font-display text-4xl">Produit introuvable</div>;
  if (!p) return <div className="py-32 text-center text-neutral-400" data-testid="product-loading">Chargement…</div>;

  const pro = p.price_mode === "HT";
  const blocked = p.pro_only && !pro;
  const addToCart = () => {
    if (!variant) return toast.error("Choisissez une taille");
    if (qty > variant.stock) return toast.error(`Stock insuffisant (${variant.stock} disponible(s))`);
    add({ product_id: p.id, variant_id: variant.id, qty, name: p.name, slug: p.slug, image: p.images[0], size: variant.size, color: variant.color, brand: p.brand });
    toast.success("Ajouté au panier", { action: { label: "Voir le panier", onClick: () => nav("/panier") } });
  };

  return (
    <div className="max-w-[1440px] mx-auto px-4 md:px-8 py-8">
      <p className="text-xs text-neutral-500 mb-6"><Link to="/catalogue" className="hover:underline">Catalogue</Link> / <Link to={`/${p.category}`} className="hover:underline">{CATEGORIES.find((c) => c.slug === p.category)?.name || p.category}</Link> / {p.name}</p>
      <div className="grid lg:grid-cols-[1.2fr_1fr] gap-10 lg:gap-16">
        <div className="grid grid-cols-[72px_1fr] gap-3">
          <div className="flex flex-col gap-2">
            {p.images.map((u, i) => (
              <button key={u} onClick={() => setImg(i)} className={`aspect-square bg-neutral-100 border-2 ${i === img ? "border-neutral-950" : "border-transparent"}`} data-testid={`thumb-${i}`}>
                <img src={u} alt={`${p.name} — vue ${i + 1}`} className="w-full h-full object-cover" />
              </button>
            ))}
          </div>
          <div className="relative aspect-[4/5] bg-neutral-100 overflow-hidden">
            <img src={p.images[img]} alt={p.name} className="w-full h-full object-cover fade-up" key={img} data-testid="product-main-image" />
            <BadgeList badges={p.badges} className="absolute top-4 left-4" />
          </div>
        </div>
        <div className="space-y-6">
          <div>
            <p className="eyebrow">{p.brand} · <span className="font-mono normal-case tracking-normal">{p.sku}</span></p>
            <h1 className="font-display text-4xl sm:text-5xl mt-2 leading-none" data-testid="product-title">{p.name}</h1>
            {p.offer_type !== "unit" && <p className="mt-2 text-sm font-semibold text-blue-600">{OFFER_LABEL[p.offer_type]} de {p.lot_size} pièces</p>}
          </div>
          <div>
            <PriceBlock p={p} big />
            {!pro && p.compare_at && p.lowest_30d && <p className="text-xs text-neutral-500 mt-1" data-testid="lowest-30d">Prix le plus bas des 30 derniers jours : {eur(p.lowest_30d)}</p>}
            {pro && <p className="text-xs text-neutral-500 mt-1">TVA 20 % calculée au panier · Prix public conseillé {p.price_ttc_public ? eur(p.price_ttc_public) + " TTC" : "—"}</p>}
          </div>
          {blocked ? (
            <div className="bg-neutral-950 text-white p-6" data-testid="pro-only-block">
              <p className="font-display text-2xl">Offre réservée aux pros</p>
              <p className="text-sm text-neutral-300 mt-2">{p.lot_composition}</p>
              <Link to="/espace-pro" className="btn-volt mt-4">Accéder à l'espace pro</Link>
            </div>
          ) : (
            <>
              <div>
                <p className="label">Couleur : <span className="normal-case font-medium">{color}</span></p>
                <div className="flex flex-wrap gap-2">
                  {p.colors.map((c) => <button key={c} onClick={() => { setColor(c); setSize(""); }} className={`chip ${c === color ? "chip-on" : "chip-off"}`} data-testid={`color-${c}`}>{c}</button>)}
                </div>
              </div>
              <div>
                <p className="label">{p.category === "sneakers" ? "Pointure" : "Taille"}</p>
                <div className="flex flex-wrap gap-2">
                  {variants.map((v) => (
                    <button key={v.id} disabled={v.stock === 0} onClick={() => setSize(v.size)} className={`chip min-w-[52px] justify-center ${v.size === size ? "chip-on" : "chip-off"} disabled:opacity-30 disabled:line-through`} data-testid={`size-${v.size}`}>{v.size}</button>
                  ))}
                </div>
                <p className="text-xs mt-2 font-semibold" data-testid="stock-info">
                  {variant ? (variant.stock <= 5 ? <span className="text-[#FF2D2D]">Plus que {variant.stock} en stock</span> : <span className="text-green-700">En stock ({variant.stock} disponibles)</span>) : "Sélectionnez une taille pour voir le stock"}
                </p>
              </div>
              {pro && <ProPanel p={p} qty={qty} setQty={setQty} onQuote={() => setQuote(true)} />}
              <div className="flex gap-3">
                <div className="flex items-center border border-neutral-300">
                  <button className="w-11 h-12 flex items-center justify-center" onClick={() => setQty(Math.max(1, qty - 1))} data-testid="qty-minus"><Minus className="w-4 h-4" /></button>
                  <span className="w-10 text-center font-bold" data-testid="qty-value">{qty}</span>
                  <button className="w-11 h-12 flex items-center justify-center" onClick={() => setQty(variant ? Math.min(variant.stock, qty + 1) : qty + 1)} data-testid="qty-plus"><Plus className="w-4 h-4" /></button>
                </div>
                <button className="btn-primary flex-1" onClick={addToCart} disabled={p.stock_total === 0} data-testid="add-to-cart-btn">{p.stock_total === 0 ? "Épuisé" : "Ajouter au panier"}</button>
              </div>
            </>
          )}
          <Accordion type="multiple" defaultValue={["desc"]} className="border-t border-neutral-200">
            <AccordionItem value="desc"><AccordionTrigger className="font-bold uppercase text-sm">Description</AccordionTrigger><AccordionContent className="text-sm text-neutral-700 whitespace-pre-line">{p.description}</AccordionContent></AccordionItem>
            <AccordionItem value="ship">
              <AccordionTrigger className="font-bold uppercase text-sm">Livraison & retours</AccordionTrigger>
              <AccordionContent className="text-sm text-neutral-700 space-y-2">
                <p className="flex gap-2"><Truck className="w-4 h-4 shrink-0" /> Domicile 5,90 € ou point relais 3,90 € — offerte dès 80 €. Pros : carton 15 € HT (offert dès 600 € HT), palette sur devis.</p>
                <p className="flex gap-2"><RotateCcw className="w-4 h-4 shrink-0" /> Retours sous 14 jours après livraison, demande en ligne depuis votre espace client.</p>
              </AccordionContent>
            </AccordionItem>
          </Accordion>
        </div>
      </div>
      {p.related?.length > 0 && (
        <section className="mt-24">
          <h2 className="font-display text-4xl mb-8">Vous aimerez aussi</h2>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-x-4 gap-y-10">{p.related.map((r, i) => <ProductCard key={r.id} p={r} i={i} />)}</div>
        </section>
      )}
      {pro && <QuoteDialog open={quote} setOpen={setQuote} p={p} qty={qty} />}
    </div>
  );
}
