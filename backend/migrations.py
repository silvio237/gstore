"""Corrections de données appliquées une seule fois au démarrage (suivi dans la collection `migrations`).

La base de production n'est pas accessible depuis le poste de développement : les corrections du catalogue
partent donc avec le code. Chaque migration est idempotente et ne remplace jamais une donnée modifiée depuis
dans l'admin (on compare avec la valeur d'origine avant d'écrire).
"""
import json
import logging
from pathlib import Path

from core import now_iso
from seed_data import product_slug

logger = logging.getLogger("gstore.migrations")
DATA = Path(__file__).parent / "data"

# Deux coloris publiés sous le même nom (doublon signalé par l'audit SEO) : on les distingue par le coloris.
# id → (nom d'origine, nouveau nom)
COLORWAY_RENAMES = {
    "prd_2e8ea2ba43c7": ("Air Jordan 1 Low", "Air Jordan 1 Low – Noir"),
    "prd_0f870b175cb1": ("Air Jordan 1 Low", "Air Jordan 1 Low – Vert"),
    "prd_27e5da18567f": ("Nigeria", "Nigeria – Blanc / Vert"),
    "prd_66782640638f": ("NIGERIA", "Nigeria – Vert"),
}


async def rename_colorways(db):
    for pid, (old, new) in COLORWAY_RENAMES.items():
        await db.products.update_one({"id": pid, "name": old}, {"$set": {"name": new}})


async def clean_slugs(db):
    """URL tirées du nom actuel (sans marque en double, accents corrects) ; l'ancienne URL redirige en 301."""
    products = await db.products.find({}, {"_id": 0, "id": 1, "slug": 1, "brand": 1, "name": 1}).sort("id", 1).to_list(5000)
    taken = {p["slug"] for p in products}
    changed = 0
    for p in products:
        want = product_slug(p["brand"], p["name"])
        if want == p["slug"]:
            continue
        slug, n = want, 2
        while slug in taken:
            slug, n = f"{want}-{n}", n + 1
        taken.discard(p["slug"])
        taken.add(slug)
        await db.products.update_one({"id": p["id"]}, {"$set": {"slug": slug}, "$addToSet": {"old_slugs": p["slug"]}})
        changed += 1
    logger.info(f"Slugs produit mis à jour : {changed}")


async def long_descriptions(db):
    """Descriptions détaillées (100 mots et plus) ; seulement si la description n'a pas été retouchée entre-temps."""
    texts = json.loads((DATA / "descriptions.json").read_text(encoding="utf-8"))
    done = 0
    for pid, t in texts.items():
        r = await db.products.update_one({"id": pid, "description": t["old"]}, {"$set": {"description": t["new"]}})
        done += r.modified_count
    logger.info(f"Descriptions produit enrichies : {done}/{len(texts)}")


MIGRATIONS = [
    ("2026-12-colorway-names", rename_colorways),
    ("2026-12-clean-slugs", clean_slugs),
    ("2026-12-long-descriptions", long_descriptions),
]


async def run(db):
    await db.products.create_index("old_slugs")
    for mid, fn in MIGRATIONS:
        if await db.migrations.find_one({"id": mid}):
            continue
        try:
            await fn(db)
            await db.migrations.insert_one({"id": mid, "applied_at": now_iso()})
            logger.info(f"Migration appliquée : {mid}")
        except Exception as e:
            logger.error(f"Migration {mid} en échec : {e}")
            break
