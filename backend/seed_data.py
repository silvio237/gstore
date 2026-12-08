import random
import re
import unicodedata

U = "https://images.unsplash.com/photo-"
P = "https://images.pexels.com/photos/"
Q = "?crop=entropy&cs=srgb&fm=jpg&q=80&w=900"
PQ = "?auto=compress&cs=tinysrgb&w=900"

IMG = {
    "j_paris": U + "1778454288878-9b3c0c975589" + Q,
    "j_arsenal": U + "1577212017184-80cc0da11082" + Q,
    "j_bresil": U + "1552066379-e7bfd22155c5" + Q,
    "j_rack": U + "1616124619460-ff4ed8f4683c" + Q,
    "j_player": P + "28996586/pexels-photo-28996586.jpeg" + PQ,
    "j_team": P + "38083557/pexels-photo-38083557.jpeg" + PQ,
    "s_dunk": U + "1608379743498-ac08f6d022ba" + Q,
    "s_court": U + "1625860191460-10a66c7384fb" + Q,
    "s_af1": U + "1695073621086-aa692bc32a3d" + Q,
    "s_puma": U + "1608231387042-66d1773070a5" + Q,
    "s_boost": P + "1456733/pexels-photo-1456733.jpeg" + PQ,
    "s_dark": P + "12628400/pexels-photo-12628400.jpeg" + PQ,
    "t_yellow": P + "2680272/pexels-photo-2680272.jpeg" + PQ,
    "t_white": P + "5692478/pexels-photo-5692478.jpeg" + PQ,
    "t_track": U + "1791133472604-852a274a24cc" + Q,
    "t_grey": U + "1779675789591-5b91f3acc404" + Q,
    "t_pink": U + "1779675787233-d8e1af4a86dd" + Q,
    "t_cap": U + "1516934955-a48560318e0b" + Q,
    "t_hood": P + "30162399/pexels-photo-30162399.jpeg" + PQ,
    "t_garage": U + "1767036841778-294c81791933" + Q,
    "e_nb": U + "1784137893789-cb62081b3169" + Q,
    "e_gym": P + "13633494/pexels-photo-13633494.jpeg" + PQ,
    "e_balcony": P + "27589179/pexels-photo-27589179.jpeg" + PQ,
    "a_nike": U + "1723020956214-89421e64aaeb" + Q,
    "a_nike2": U + "1723020966891-6c38f8d639cd" + Q,
    "a_adidas": U + "1621572953946-ed3cd69ad0dd" + Q,
    "a_bag": P + "1253979/pexels-photo-1253979.jpeg" + PQ,
    "w_yellow": U + "1586528116311-ad8dd3c8310d" + Q,
    "w_aisle": U + "1553413077-190dd305871c" + Q,
    "w_rack": U + "1587293852726-70cdb56c2866" + Q,
    "w_boxes": P + "5775099/pexels-photo-5775099.jpeg" + PQ,
    "w_workers": P + "4487383/pexels-photo-4487383.jpeg" + PQ,
}

SIZES = {"apparel": ["S", "M", "L", "XL", "XXL"], "shoes": ["39", "40", "41", "42", "43", "44", "45"], "unique": ["Unique"], "lot": ["Assortiment"]}

# name, brand, category, price_ttc, compare_at, offer_type, lot_size, images, colors, sizes, badges, is_new, desc
RAW = [
    ("Maillot Portugal Domicile 25/26", "Nike", "maillots", 89.99, None, "unit", 1, ["j_paris", "j_rack"], ["Rouge"], "apparel", [], True, "Maillot domicile officiel, tissu Dri-FIT respirant, coupe standard."),
    ("Maillot Arsenal Domicile 25/26", "Adidas", "maillots", 94.99, None, "unit", 1, ["j_arsenal", "j_rack"], ["Rouge"], "apparel", [], True, "Maillot domicile avec technologie AEROREADY qui évacue l'humidité."),
    ("Maillot Brésil Domicile", "Nike", "maillots", 84.99, 99.99, "unit", 1, ["j_bresil", "j_player"], ["Jaune"], "apparel", ["promo"], False, "Le maillot jaune emblématique, finitions brodées."),
    ("Maillot Manchester Third Rétro", "Adidas", "maillots", 69.99, 109.99, "unit", 1, ["j_rack", "j_arsenal"], ["Noir/Blanc"], "apparel", ["destock"], False, "Édition rétro graphique, coton technique léger."),
    ("Maillot Entraînement Dri-FIT Academy", "Nike", "maillots", 39.99, None, "unit", 1, ["j_player", "j_team"], ["Orange", "Noir"], "apparel", [], False, "Maillot d'entraînement léger pour les séances intensives."),
    ("Maillot teamFINAL", "Puma", "maillots", 34.99, None, "unit", 1, ["j_team", "j_player"], ["Vert", "Bleu"], "apparel", [], False, "Maillot club idéal pour les équipes, personnalisable."),
    ("Survêtement Tiro 24", "Adidas", "survetements", 89.99, None, "unit", 1, ["t_white", "t_track"], ["Blanc/Noir", "Noir"], "apparel", [], True, "Veste zippée et pantalon fuselé, les 3 bandes iconiques."),
    ("Survêtement Iconic T7", "Puma", "survetements", 79.99, None, "unit", 1, ["t_yellow", "t_white"], ["Jaune/Noir"], "apparel", [], True, "Le survêtement rétro T7 en tricot doux et brillant."),
    ("Survêtement Firebird Originals", "Adidas", "survetements", 99.99, None, "unit", 1, ["t_track", "t_hood"], ["Noir"], "apparel", [], False, "Un classique streetwear depuis les années 70."),
    ("Ensemble Molleton Oversize", "New Balance", "survetements", 89.99, 119.99, "unit", 1, ["t_grey", "t_pink"], ["Gris chiné"], "apparel", ["promo"], False, "Hoodie et jogging oversize en molleton gratté."),
    ("Ensemble Molleton Rose", "Puma", "survetements", 79.99, None, "unit", 1, ["t_pink", "t_grey"], ["Rose"], "apparel", [], False, "Ensemble confortable coupe ample, coton bio."),
    ("Survêtement Club Fleece", "Nike", "survetements", 74.99, 94.99, "unit", 1, ["t_cap", "t_track"], ["Noir"], "apparel", ["destock"], False, "Survêtement molleton à capuche, poches zippées."),
    ("Veste Tech Fleece Windrunner", "Nike", "nike-tech", 129.99, None, "unit", 1, ["t_hood", "t_cap"], ["Noir", "Gris"], "apparel", [], True, "La veste Tech Fleece légère et chaude, zip intégral."),
    ("Ensemble Tech Fleece Complet", "Nike", "nike-tech", 219.99, None, "unit", 1, ["t_cap", "t_hood"], ["Noir"], "apparel", [], True, "Veste + pantalon Tech Fleece, le duo incontournable."),
    ("Pantalon Tech Fleece Jogger", "Nike", "nike-tech", 99.99, 119.99, "unit", 1, ["t_garage", "t_cap"], ["Gris", "Noir"], "apparel", ["promo"], False, "Jogger fuselé, chevilles resserrées, poche zippée."),
    ("Veste Tech Fleece Gris Chiné", "Nike", "nike-tech", 129.99, None, "unit", 1, ["t_track", "t_hood"], ["Gris chiné"], "apparel", [], False, "Coloris gris chiné signature, coupe ajustée."),
    ("Air Force 1 '07", "Nike", "sneakers", 119.99, None, "unit", 1, ["s_af1", "s_court"], ["Blanc"], "shoes", [], False, "La légende du basket, cuir pleine fleur et semelle Air."),
    ("Dunk Low Panda", "Nike", "sneakers", 119.99, None, "unit", 1, ["s_dunk", "s_af1"], ["Noir/Blanc"], "shoes", [], True, "Le coloris noir et blanc le plus demandé."),
    ("Smash v2 Leather", "Puma", "sneakers", 54.99, 69.99, "unit", 1, ["s_puma", "s_court"], ["Blanc"], "shoes", ["promo"], False, "Sneaker tennis en cuir, look épuré."),
    ("Court Vision Low", "Nike", "sneakers", 79.99, None, "unit", 1, ["s_court", "s_af1"], ["Blanc"], "shoes", [], False, "Inspirée du basket des années 80."),
    ("Ultraboost Light", "Adidas", "sneakers", 179.99, 199.99, "unit", 1, ["s_boost", "s_dark"], ["Gris"], "shoes", ["promo"], False, "Running ultra-léger avec amorti BOOST."),
    ("Air Jordan 1 Low", "Jordan", "sneakers", 129.99, None, "unit", 1, ["s_dark", "s_dunk"], ["Blanc/Gris"], "shoes", [], True, "L'icône Jordan en version basse."),
    ("550 White Grey", "New Balance", "sneakers", 139.99, None, "unit", 1, ["s_court", "s_puma"], ["Blanc/Gris"], "shoes", [], False, "Le modèle basket rétro de New Balance."),
    ("T-shirt Sport Club", "New Balance", "ensembles-shorts", 34.99, None, "unit", 1, ["e_nb", "e_balcony"], ["Noir"], "apparel", [], True, "T-shirt coton épais, logo imprimé dos."),
    ("Short Dri-FIT Challenger", "Nike", "ensembles-shorts", 34.99, None, "unit", 1, ["e_gym", "e_nb"], ["Noir"], "apparel", [], False, "Short de training léger avec sous-short intégré."),
    ("Ensemble Short + T-shirt Essentials", "Adidas", "ensembles-shorts", 54.99, None, "unit", 1, ["e_balcony", "e_gym"], ["Noir/Bleu"], "apparel", [], False, "Le combo été parfait, coton doux."),
    ("Short teamGOAL", "Puma", "ensembles-shorts", 19.99, 29.99, "unit", 1, ["j_team", "e_gym"], ["Noir", "Blanc"], "apparel", ["destock"], False, "Short de match léger dryCELL."),
    ("Casquette Dri-FIT Club", "Nike", "accessoires", 27.99, None, "unit", 1, ["a_nike", "a_nike2"], ["Blanc", "Noir"], "unique", [], False, "Casquette réglable, bande anti-transpiration."),
    ("Casquette 3-Stripes", "Adidas", "accessoires", 24.99, None, "unit", 1, ["a_adidas", "a_nike"], ["Noir"], "unique", [], True, "Casquette coton avec 3 bandes brodées."),
    ("Sac à dos Phase", "Puma", "accessoires", 34.99, None, "unit", 1, ["a_bag", "e_balcony"], ["Rouge", "Noir"], "unique", [], False, "Sac à dos 22 L, poche avant zippée."),
    ("Lot 3 paires chaussettes Everyday", "Nike", "accessoires", 16.99, None, "unit", 1, ["a_nike2", "a_adidas"], ["Blanc", "Noir"], "unique", [], False, "Chaussettes rembourrées, pack de 3 paires."),
    ("Lot 20 maillots replica assortis", "Nike", "lots-palettes", None, None, "lot", 20, ["w_rack", "w_boxes"], ["Assortis"], "lot", ["pro_lot"], True, "Lot de 20 maillots clubs européens, tailles S à XL."),
    ("Pack 12 survêtements tailles mixtes", "Adidas", "lots-palettes", None, None, "pack", 12, ["w_yellow", "w_rack"], ["Assortis"], "lot", ["pro_lot"], False, "Pack de 12 survêtements Tiro, répartition S/M/L/XL."),
    ("Palette 150 paires sneakers déstockage", "Nike", "lots-palettes", None, None, "palette", 150, ["w_aisle", "w_workers"], ["Assortis"], "lot", ["pro_lot", "destock"], False, "Palette mixte Nike / Jordan / Puma, pointures 39 à 45."),
    ("Lot 50 casquettes assorties", "Puma", "lots-palettes", None, None, "lot", 50, ["w_boxes", "w_yellow"], ["Assortis"], "lot", ["pro_lot"], False, "50 casquettes de marques, coloris variés."),
    ("Pack 10 Nike Tech Fleece", "Nike", "lots-palettes", None, None, "pack", 10, ["w_workers", "w_aisle"], ["Assortis"], "lot", ["pro_lot"], True, "10 vestes Tech Fleece, tailles mixtes S à XL."),
]

LOT_HT = {"Lot 20 maillots replica assortis": 520.0, "Pack 12 survêtements tailles mixtes": 690.0, "Palette 150 paires sneakers déstockage": 6750.0, "Lot 50 casquettes assorties": 450.0, "Pack 10 Nike Tech Fleece": 890.0}
LOT_COMPO = {
    "Lot 20 maillots replica assortis": "20 maillots : 4 S, 6 M, 6 L, 4 XL — clubs PSG, Arsenal, Brésil, Juventus",
    "Pack 12 survêtements tailles mixtes": "12 survêtements : 3 S, 3 M, 3 L, 3 XL — coloris noir et blanc",
    "Palette 150 paires sneakers déstockage": "150 paires : 50 Nike, 50 Jordan, 50 Puma — pointures 39 à 45 réparties",
    "Lot 50 casquettes assorties": "50 casquettes : 20 Puma, 15 Nike, 15 Adidas — tailles réglables",
    "Pack 10 Nike Tech Fleece": "10 vestes : 2 S, 3 M, 3 L, 2 XL — coloris noir et gris",
}


def slugify(s):
    # « Côte d'Ivoire » → cote-divoire (tous les accents, pas seulement é/è/ê/à/ç)
    s = unicodedata.normalize("NFKD", s.lower().replace("'", "").replace("’", ""))
    s = "".join(c for c in s if not unicodedata.combining(c))
    return re.sub(r"[^a-z0-9]+", "-", s).strip("-")


def product_slug(brand, name, max_len=80):
    """URL d'un produit : marque + nom, sans répéter la marque (« nike-nike-… », « jordan-air-jordan-… ») et sans dépasser max_len."""
    b, n = slugify(brand), slugify(name)
    s = n if f"-{b}-" in f"-{n}-" else f"{b}-{n}"
    return s if len(s) <= max_len else s[:max_len].rsplit("-", 1)[0]


def build_products(now_iso):
    rng = random.Random(42)
    out = []
    for i, (name, brand, cat, ttc, cmp, offer, lot_size, imgs, colors, sk, badges, is_new, desc) in enumerate(RAW):
        sku = f"GS-{brand[:3].upper()}-{1000 + i}"
        is_lot = offer != "unit"
        variants = []
        for c in colors:
            for s in SIZES[sk]:
                stock = rng.choice([0, 2, 3, 6, 12, 20, 35]) if not is_lot else rng.choice([3, 5, 8])
                variants.append({"id": f"{sku}-{slugify(c)}-{slugify(s)}", "size": s, "color": c, "stock": stock})
        if is_lot:
            ht = LOT_HT[name]
            tiers = [{"min_qty": 1, "price_ht": ht}, {"min_qty": 3, "price_ht": round(ht * 0.95, 2)}, {"min_qty": 10, "price_ht": round(ht * 0.9, 2)}]
            min_qty = 1
        else:
            ht = round(ttc / 1.2 * 0.6, 2)
            tiers = [{"min_qty": 5, "price_ht": ht}, {"min_qty": 24, "price_ht": round(ht * 0.93, 2)}, {"min_qty": 60, "price_ht": round(ht * 0.87, 2)}]
            min_qty = 5
        out.append({
            "id": f"prd_{i:03d}", "slug": slugify(f"{brand} {name}"), "name": name, "brand": brand, "category": cat,
            "sku": sku, "description": desc, "images": [IMG[k] for k in imgs],
            "price_ttc": ttc, "compare_at_ttc": cmp, "lowest_30d_ttc": round(cmp * 0.92, 2) if cmp else None,
            "pro_price_ht": ht, "tiers": tiers, "min_qty_pro": min_qty,
            "offer_type": offer, "lot_size": lot_size, "lot_composition": LOT_COMPO.get(name, ""), "pro_only": is_lot,
            "badges": badges, "is_new": is_new, "variants": variants, "active": True,
            "created_at": now_iso, "popularity": rng.randint(1, 100),
        })
    return out
