"""Référencement : robots.txt, sitemap.xml, llms.txt et pages HTML enrichies côté serveur.

Le site React ne produit son contenu qu'après exécution du JavaScript. Pour chaque URL du site, on renvoie
index.html avec : title/description/canonical propres à la page, balises Open Graph/Twitter, données
structurées JSON-LD, et une version HTML lisible du contenu dans #root (remplacée par React au chargement).
Les robots qui n'exécutent pas le JavaScript (la plupart des IA) voient ainsi produits, prix et catégories.
Les URL inconnues reçoivent un vrai statut 404.
"""
import json
import os
import re
from html import escape
from pathlib import Path
from urllib.parse import urlencode

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import FileResponse, HTMLResponse, PlainTextResponse, RedirectResponse, Response

SHOP = "Aurora"
SITE_DESCRIPTION = ("Aurora vend des articles de sport de marque (Nike, Adidas, Puma, Jordan, New Balance) : maillots, survêtements, "
                    "sneakers et accessoires à l'unité pour les particuliers, par lots et palettes pour les professionnels.")

# Texte éditorial des catégories : description meta, intro de la page catégorie (aussi affichée par React via /api/categories)
CATEGORY_INTRO = {  # à personnaliser : 1 à 2 phrases, 120-160 caractères, propres à chaque catégorie
    "maillots": "Maillots de football de marque, domicile et extérieur, pour supporters et joueurs. Prix TTC, livraison 48-72h et retours sous 14 jours.",
    "survetements": "Survêtements de marque pour l'entraînement et le quotidien : vestes, pantalons et ensembles. Livraison offerte dès 80 € d'achat.",
    "nike-tech": "La gamme Nike Tech : sweats, vestes et pantalons légers et chauds, en ensemble ou à l'unité. Livraison 48-72h, retours sous 14 jours.",
    "sneakers": "Sneakers et chaussures de sport des grandes marques, du modèle iconique au running. Prix le plus bas des 30 derniers jours affiché.",
    "ensembles-shorts": "Ensembles et shorts de sport pour l'entraînement et l'été : coordonnés et shorts de marque. Livraison 48-72h, retours sous 14 jours.",
    "accessoires": "Accessoires de sport de marque pour compléter votre tenue. Livraison en point relais ou à domicile, offerte dès 80 € d'achat.",
    "lots-palettes": "Lots et palettes d'articles de sport de marque pour les professionnels : revendeurs, clubs et boutiques. Tarifs dégressifs HT.",
}

LEGAL_TITLES = {
    "mentions-legales": "Mentions légales",
    "cgv": "Conditions générales de vente — Particuliers",
    "cgv-pro": "Conditions générales de vente — Professionnels",
    "confidentialite": "Politique de confidentialité (RGPD)",
    "retours": "Politique de retours",
    "cookies": "Politique cookies",
}

STATIC_PAGES = {
    "espace-pro": ("Espace pro : grossiste articles de sport en lots et palettes",
                   "Revendeurs, clubs et boutiques : achetez des articles de sport de marque en lots et palettes, prix HT dégressifs, paiement différé et devis palette."),
    "faq": ("Questions fréquentes",
            "Livraison, retours, paiement, tailles, compte professionnel : toutes les réponses aux questions fréquentes sur Aurora."),
    "contact": ("Contact",
                "Une question sur une commande, un produit ou l'espace professionnel ? Écrivez-nous via le formulaire de contact Aurora."),
}

# Pages privées ou transactionnelles : servies normalement mais exclues de l'index
NOINDEX = re.compile(r"^(panier|commande|payment/(success|cancel)|connexion|inscription|mot-de-passe-oublie|reinitialiser|compte(/commandes/[^/]+)?|admin)$")

# Paramètres du catalogue qui ne changent pas la page canonique (filtres, tri)
CATALOG_FILTERS = ("marque", "taille", "couleur", "q", "prix_min", "prix_max", "en_stock", "nouveautes", "offre", "badge", "tri")


def site_url() -> str:
    return (os.environ.get("SITE_URL") or os.environ.get("FRONTEND_URL") or os.environ.get("RENDER_EXTERNAL_URL") or "").strip().rstrip("/")


def absolute(u: str) -> str:
    return u if u.startswith("http") else f"{site_url()}{u}"


def euros(x) -> str:
    return f"{float(x):.2f}".replace(".", ",") + " €"


def clip(s: str, n: int = 158) -> str:
    s = re.sub(r"\s+", " ", s or "").strip()
    return s if len(s) <= n else s[:n - 1].rsplit(" ", 1)[0].rstrip(",;:—-") + "…"


def product_title(p) -> str:
    """« Nike Air Force 1 '07 », « Air Jordan 1 Low – Vert » : marque devant le nom, sauf si le nom la contient déjà."""
    brand = p["brand"].capitalize() if p["brand"].isupper() else p["brand"]
    return p["name"] if p["brand"].lower() in p["name"].lower() else f"{brand} {p['name']}"


def product_description(p) -> str:
    title = product_title(p)
    if p.get("pro_only"):
        return clip(f"{title} : {p.get('offer_type', 'lot')} de {p.get('lot_size', '')} pièces pour professionnels. Tarifs HT dégressifs, devis palette. {p.get('description', '')}")
    colors = sorted({v["color"] for v in p["variants"]})
    sizes = list(dict.fromkeys(v["size"] for v in p["variants"]))
    extra = f"Coloris {', '.join(colors[:3])}. " if colors and colors != ["Unique"] else ""
    extra += f"Tailles {sizes[0]} à {sizes[-1]}. " if len(sizes) > 1 else ""
    return clip(f"{title} à {euros(p['price_ttc'])} sur Aurora. {extra}Livraison 48-72h, retours 14 jours. {p.get('description', '')}")


def in_stock(p) -> bool:
    return any(v["stock"] > 0 for v in p["variants"])


# ---------------- JSON-LD ----------------
def ld_breadcrumb(items):
    return {"@type": "BreadcrumbList", "itemListElement": [
        {"@type": "ListItem", "position": i + 1, "name": n, "item": absolute(u)} for i, (n, u) in enumerate(items)]}


def ld_organization():
    base = site_url()
    return {"@type": "Organization", "@id": f"{base}/#organization", "name": SHOP, "url": f"{base}/", "logo": f"{base}/aurora-icon.png",
            "description": SITE_DESCRIPTION}


def ld_website():
    base = site_url()
    return {"@type": "WebSite", "@id": f"{base}/#website", "name": SHOP, "url": f"{base}/", "inLanguage": "fr-FR",
            "publisher": {"@id": f"{base}/#organization"},
            "potentialAction": {"@type": "SearchAction", "target": f"{base}/catalogue?q={{search_term_string}}", "query-input": "required name=search_term_string"}}


def ld_product(p, url):
    d = {"@type": "Product", "name": product_title(p), "sku": p["sku"], "brand": {"@type": "Brand", "name": p["brand"]},
         "image": [absolute(u) for u in p.get("images") or []], "description": p.get("description") or product_description(p),
         "category": p["category"], "url": url}
    if not p.get("pro_only") and p.get("price_ttc"):
        d["offers"] = {"@type": "Offer", "url": url, "priceCurrency": "EUR", "price": f"{float(p['price_ttc']):.2f}",
                       "availability": "https://schema.org/InStock" if in_stock(p) else "https://schema.org/OutOfStock",
                       "itemCondition": "https://schema.org/NewCondition", "seller": {"@id": f"{site_url()}/#organization"}}
    return d


# ---------------- HTML ----------------
def nav_html(categories):
    links = "".join(f'<li><a href="/{c["slug"]}">{escape(c["name"])}</a></li>' for c in categories)
    return (f'<header><p><a href="/"><strong>{SHOP}</strong></a> — articles de sport B2C &amp; B2B</p>'
            f'<nav aria-label="Catégories"><ul>{links}<li><a href="/espace-pro">Espace pro</a></li></ul></nav></header>')


def footer_html():
    legal = "".join(f'<li><a href="/pages/{s}">{escape(t)}</a></li>' for s, t in LEGAL_TITLES.items())
    return f'<footer><ul><li><a href="/faq">FAQ</a></li><li><a href="/contact">Contact</a></li>{legal}</ul></footer>'


def card_html(p):
    img = (p.get("images") or [""])[0]
    price = "Réservé aux professionnels" if p.get("pro_only") else euros(p["price_ttc"])
    return (f'<li><a href="/produit/{p["slug"]}"><img src="{escape(img)}" alt="{escape(product_title(p))}" width="200" height="250" loading="lazy">'
            f' {escape(product_title(p))}</a> — {price}</li>')


def wrap(categories, body):
    return (f'<div style="max-width:1100px;margin:0 auto;padding:24px;font-family:system-ui,sans-serif">'
            f'{nav_html(categories)}<main>{body}</main>{footer_html()}</div>')


class Page:
    def __init__(self, title, description, canonical, *, status=200, robots="index,follow", image=None, og_type="website", ld=None, body=""):
        self.title, self.description, self.canonical, self.status = title, description, canonical, status
        self.robots, self.image, self.og_type, self.ld, self.body = robots, image, og_type, ld or [], body
        self.redirect = None


def redirect(url: str) -> Page:
    pg = Page("", "", None, status=301)
    pg.redirect = url
    return pg


def head_html(pg: Page) -> str:
    t, d = escape(pg.title), escape(pg.description)
    tags = [f'<meta name="robots" content="{pg.robots}">']
    if pg.canonical:
        c = escape(pg.canonical)
        tags += [f'<link rel="canonical" href="{c}">', f'<meta property="og:url" content="{c}">']
    tags += [f'<meta property="og:site_name" content="{SHOP}">', '<meta property="og:locale" content="fr_FR">',
             f'<meta property="og:type" content="{pg.og_type}">', f'<meta property="og:title" content="{t}">',
             f'<meta property="og:description" content="{d}">',
             f'<meta name="twitter:card" content="{"summary_large_image" if pg.image else "summary"}">',
             f'<meta name="twitter:title" content="{t}">', f'<meta name="twitter:description" content="{d}">']
    image = pg.image or f"{site_url()}/aurora-icon.png"
    tags += [f'<meta property="og:image" content="{escape(image)}">', f'<meta name="twitter:image" content="{escape(image)}">']
    if pg.ld:
        data = json.dumps({"@context": "https://schema.org", "@graph": pg.ld}, ensure_ascii=False).replace("</", "<\\/")
        tags.append(f'<script type="application/ld+json" id="seo-jsonld">{data}</script>')
    return "".join(tags)


def inject(template: str, pg: Page) -> str:
    html = re.sub(r"<title>.*?</title>", lambda _: f"<title>{escape(pg.title)}</title>", template, count=1, flags=re.S)
    html = re.sub(r'<meta name="description"[^>]*>', lambda _: f'<meta name="description" content="{escape(pg.description)}">', html, count=1)
    html = html.replace("</head>", head_html(pg) + "</head>", 1)
    return re.sub(r'<div id="root">\s*</div>', lambda _: f'<div id="root">{pg.body}</div>', html, count=1)


# ---------------- Pages ----------------
async def build_page(db, categories, path: str, params) -> Page:
    base = site_url()
    path = path.strip("/")

    if path == "":
        top = await db.products.find({"active": True}, {"_id": 0}).sort("popularity", -1).to_list(12)
        cats = "".join(f'<li><a href="/{c["slug"]}">{escape(c["name"])}</a> — {escape(CATEGORY_INTRO.get(c["slug"], ""))}</li>' for c in categories)
        body = (f"<h1>Le sport en grand : articles de sport de marque</h1><p>{escape(SITE_DESCRIPTION)}</p>"
                f"<h2>Catégories</h2><ul>{cats}</ul><h2>Meilleures ventes</h2><ul>{''.join(card_html(p) for p in top)}</ul>")
        return Page(f"{SHOP} — Articles de sport de marque pour particuliers et pros", clip(SITE_DESCRIPTION), f"{base}/",
                    ld=[ld_organization(), ld_website()], body=wrap(categories, body))

    # Ancienne forme /catalogue?categorie=sneakers → /sneakers (les autres paramètres sont conservés)
    if path == "catalogue" and params.get("categorie"):
        slug = params["categorie"]
        if not any(c["slug"] == slug for c in categories):
            return not_found(categories)
        rest = urlencode([(k, v) for k, v in params.multi_items() if k != "categorie"])
        return redirect(f"/{slug}{'?' + rest if rest else ''}")

    if path == "catalogue" or any(c["slug"] == path for c in categories):
        slug = "" if path == "catalogue" else path
        cat = next((c for c in categories if c["slug"] == slug), None)
        try:
            page = max(1, int(params.get("page") or 1))
        except ValueError:
            page = 1
        q = {"active": True, **({"category": slug} if slug else {})}
        total = await db.products.count_documents(q)
        pages = max(1, -(-total // 12))
        if page > pages:
            return not_found(categories)
        items = await db.products.find(q, {"_id": 0}).sort("popularity", -1).skip((page - 1) * 12).to_list(12)

        def url(n):
            return f"/{slug or 'catalogue'}{f'?page={n}' if n > 1 else ''}"

        name = cat["name"] if cat else "Catalogue"
        intro = CATEGORY_INTRO.get(slug) or "Tous les articles de sport Aurora : maillots, survêtements, Nike Tech, sneakers, ensembles, accessoires, lots et palettes."
        pager = "".join(f'<li><a href="{url(n)}"{" aria-current=page" if n == page else ""}>{n}</a></li>' for n in range(1, pages + 1)) if pages > 1 else ""
        body = (f"<h1>{escape(name)}</h1><p>{escape(intro)}</p><p>{total} articles</p><ul>{''.join(card_html(p) for p in items)}</ul>"
                + (f'<nav aria-label="Pagination"><ul>{pager}</ul></nav>' if pager else ""))
        filtered = any(params.get(k) for k in CATALOG_FILTERS)
        title = f"{name} — {'page ' + str(page) + ' — ' if page > 1 else ''}{SHOP}" if cat else f"Catalogue articles de sport{' — page ' + str(page) if page > 1 else ''} | {SHOP}"
        crumbs = [("Accueil", "/"), ("Catalogue", "/catalogue")] + ([(name, url(1))] if cat else [])
        return Page(title, clip(intro), f"{base}{url(1 if filtered else page)}",
                    robots="noindex,follow" if params.get("q") else "index,follow",
                    ld=[ld_breadcrumb(crumbs), {"@type": "CollectionPage", "name": name, "url": f"{base}{url(page)}", "description": intro}],
                    body=wrap(categories, body))

    m = re.fullmatch(r"produit/([a-z0-9-]+)", path)
    if m:
        p = await db.products.find_one({"slug": m.group(1), "active": True}, {"_id": 0})
        if not p:
            moved = await db.products.find_one({"old_slugs": m.group(1), "active": True}, {"_id": 0, "slug": 1})
            return redirect(f"/produit/{moved['slug']}") if moved else not_found(categories)
        url = f"{base}/produit/{p['slug']}"
        cat = next((c for c in categories if c["slug"] == p["category"]), {"slug": p["category"], "name": p["category"]})
        title = product_title(p)
        colors = sorted({v["color"] for v in p["variants"]})
        sizes = list(dict.fromkeys(v["size"] for v in p["variants"]))
        if p.get("pro_only"):
            price = f"<p>Offre réservée aux professionnels : {escape(str(p.get('offer_type', '')))} de {escape(str(p.get('lot_size', '')))} pièces, à partir de {euros(p['pro_price_ht'])} HT.</p>"
        else:
            price = f"<p>Prix : {euros(p['price_ttc'])} TTC</p>"
            if p.get("compare_at_ttc"):
                price += f"<p>Prix barré : {euros(p['compare_at_ttc'])}</p>"
            if p.get("lowest_30d_ttc"):
                price += f"<p>Prix le plus bas des 30 derniers jours : {euros(p['lowest_30d_ttc'])}</p>"
        imgs = "".join(f'<img src="{escape(u)}" alt="{escape(title)} — vue {i + 1}" width="400" height="500"{" loading=lazy" if i else ""}>'
                       for i, u in enumerate(p.get("images") or []))
        related = await db.products.find({"category": p["category"], "active": True, "id": {"$ne": p["id"]}}, {"_id": 0}).to_list(4)
        body = (f'<nav aria-label="Fil d\'Ariane"><a href="/">Accueil</a> / <a href="/{cat["slug"]}">{escape(cat["name"])}</a> / {escape(p["name"])}</nav>'
                f"<h1>{escape(title)}</h1><p>Marque : {escape(p['brand'])} · Référence : {escape(p['sku'])}</p>{imgs}{price}"
                f"<p>{'En stock' if in_stock(p) else 'Rupture de stock'}</p>"
                + (f"<p>Coloris : {escape(', '.join(colors))}</p>" if colors and colors != ["Unique"] else "")
                + (f"<p>Tailles : {escape(', '.join(sizes))}</p>" if sizes and sizes != ["Unique"] else "")
                + "<h2>Description</h2>" + "".join(f"<p>{escape(t)}</p>" for t in (p.get("description") or "").split("\n\n") if t.strip())
                + "<p>Livraison en France métropolitaine en 48-72h (domicile ou point relais), offerte dès 80 €. Retours sous 14 jours.</p>"
                + (f"<h2>Vous aimerez aussi</h2><ul>{''.join(card_html(r) for r in related)}</ul>" if related else ""))
        return Page(f"{title} | {SHOP}", product_description(p), url, image=absolute((p.get("images") or [""])[0]) or None, og_type="product",
                    ld=[ld_product(p, url), ld_breadcrumb([("Accueil", "/"), (cat["name"], f"/{cat['slug']}"), (p["name"], f"/produit/{p['slug']}")])],
                    body=wrap(categories, body))

    m = re.fullmatch(r"pages/([a-z-]+)", path)
    if m:
        t = LEGAL_TITLES.get(m.group(1))
        if not t:
            return not_found(categories)
        return Page(f"{t} | {SHOP}", clip(f"{t} du site {SHOP}, boutique d'articles de sport de marque pour particuliers et professionnels."),
                    f"{base}/{path}", body=wrap(categories, f"<h1>{escape(t)}</h1>"))

    if path in STATIC_PAGES:
        t, d = STATIC_PAGES[path]
        return Page(f"{t} | {SHOP}", d, f"{base}/{path}", body=wrap(categories, f"<h1>{escape(t)}</h1><p>{escape(d)}</p>"))

    if NOINDEX.fullmatch(path):
        return Page(SHOP, clip(SITE_DESCRIPTION), None, robots="noindex,nofollow")

    return not_found(categories)


def not_found(categories) -> Page:
    return Page(f"Page introuvable | {SHOP}", "Cette page n'existe pas ou n'est plus disponible.", None, status=404, robots="noindex,follow",
                body=wrap(categories, '<h1>Page introuvable</h1><p><a href="/catalogue">Voir le catalogue</a></p>'))


# ---------------- Fichiers pour robots ----------------
def make_router(db, categories, frontend_dir: Path) -> APIRouter:
    r = APIRouter(include_in_schema=False)

    @r.get("/robots.txt")
    async def robots():
        disallow = ["/admin", "/compte", "/panier", "/commande", "/payment/", "/connexion", "/inscription",
                    "/mot-de-passe-oublie", "/reinitialiser", "/api/", "/*?*q=", "/*?*tri=", "/*?*marque=", "/*?*taille=", "/*?*couleur="]
        body = "User-agent: *\n" + "".join(f"Disallow: {d}\n" for d in disallow) + "Allow: /api/files/\n\n" + f"Sitemap: {site_url()}/sitemap.xml\n"
        return PlainTextResponse(body, headers={"Cache-Control": "public, max-age=3600"})

    @r.get("/sitemap.xml")
    async def sitemap():
        base = site_url()
        urls = [(f"{base}/", None), (f"{base}/catalogue", None)]
        urls += [(f"{base}/{c['slug']}", None) for c in categories]
        urls += [(f"{base}/{p}", None) for p in STATIC_PAGES] + [(f"{base}/pages/{s}", None) for s in LEGAL_TITLES]
        async for p in db.products.find({"active": True}, {"_id": 0, "slug": 1, "created_at": 1}):
            urls.append((f"{base}/produit/{p['slug']}", (p.get("created_at") or "")[:10] or None))
        xml = "".join(f"<url><loc>{escape(u)}</loc>{f'<lastmod>{d}</lastmod>' if d else ''}</url>" for u, d in urls)
        return Response(f'<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">{xml}</urlset>',
                        media_type="application/xml", headers={"Cache-Control": "public, max-age=3600"})

    @r.get("/llms.txt")
    async def llms():
        base = site_url()
        lines = [f"# {SHOP}", "", f"> {SITE_DESCRIPTION}", "",
                 "Prix particuliers en euros TTC ; prix professionnels HT, visibles après validation du compte pro. "
                 "Livraison en France métropolitaine en 48-72h, offerte dès 80 € ; retours sous 14 jours.", "", "## Catégories", ""]
        lines += [f"- [{c['name']}]({base}/{c['slug']}): {CATEGORY_INTRO.get(c['slug'], '')}" for c in categories]
        lines += ["", "## Produits", ""]
        async for p in db.products.find({"active": True}, {"_id": 0}).sort("popularity", -1).limit(500):
            price = "réservé aux professionnels" if p.get("pro_only") else f"{euros(p['price_ttc'])} TTC"
            lines.append(f"- [{product_title(p)}]({base}/produit/{p['slug']}): {price}, {'en stock' if in_stock(p) else 'rupture'}")
        lines += ["", "## Informations", "", f"- [Espace professionnel]({base}/espace-pro)", f"- [FAQ]({base}/faq)",
                  f"- [Contact]({base}/contact)"] + [f"- [{t}]({base}/pages/{s})" for s, t in LEGAL_TITLES.items()]
        return PlainTextResponse("\n".join(lines) + "\n", headers={"Cache-Control": "public, max-age=3600"})

    index = frontend_dir / "index.html"
    if index.is_file():
        template = index.read_text(encoding="utf-8")

        @r.get("/{path:path}")
        async def frontend(path: str, request: Request):
            if path == "api" or path.startswith("api/"):
                raise HTTPException(404, "Not Found")
            file = (frontend_dir / path).resolve()
            if path and frontend_dir in file.parents and file.is_file():
                return FileResponse(file)
            if "." in path.rsplit("/", 1)[-1]:  # fichier statique absent (ex. ancien bundle JS)
                return Response(status_code=404)
            pg = await build_page(db, categories, path, request.query_params)
            if pg.redirect:
                return RedirectResponse(pg.redirect, status_code=301)
            return HTMLResponse(inject(template, pg), status_code=pg.status, headers={"Cache-Control": "no-cache"})

    return r
