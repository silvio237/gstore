import io
import os
from PIL import Image, ImageOps
from pillow_heif import register_heif_opener

register_heif_opener()
import secrets
import logging
import asyncio
from datetime import datetime, timezone, timedelta
from zoneinfo import ZoneInfo
from html import escape
from pathlib import Path
from typing import List, Optional

import httpx
import stripe
from fastapi import FastAPI, APIRouter, Request, Response, HTTPException, Depends, UploadFile, File
from starlette.concurrency import run_in_threadpool
from starlette.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field, EmailStr

from core import (db, set_cookie, EMAIL_PROVIDER, client, now, now_iso, new_id, hash_password, verify_password, set_auth_cookies, clear_auth_cookies,
                  decode_token, create_access_token, create_refresh_token, public_user, get_optional_user, get_current_user, require_admin,
                  is_pro, send_email_safe, send_email, email_layout, bg, VAT_RATE, EMAIL_FROM, EMAIL_FROM_NAME)
from seed_data import build_products, slugify
from storage import APP_NAME, init_storage, put_object, get_object

logging.basicConfig(level=logging.INFO, format="%(asctime)s - %(name)s - %(levelname)s - %(message)s")
logger = logging.getLogger("gstore")

# Origines autorisées du site (CORS) ; FRONTEND_URL = adresse utilisée dans les liens envoyés par e-mail
# Sur Render, RENDER_EXTERNAL_URL (fourni automatiquement) sert de valeur par défaut
ALLOWED_ORIGINS = [o.strip().rstrip("/") for o in (os.environ.get("CORS_ORIGINS") or os.environ["RENDER_EXTERNAL_URL"]).split(",") if o.strip()]
FRONTEND_URL = (os.environ.get("FRONTEND_URL") or ALLOWED_ORIGINS[0]).strip().rstrip("/")


def safe_origin(origin: str) -> str:
    """N'accepte qu'une origine déclarée dans CORS_ORIGINS (évite les liens piégés vers un site tiers)."""
    o = (origin or "").strip().rstrip("/")
    return o if o in ALLOWED_ORIGINS else FRONTEND_URL


stripe.api_key = os.environ.get("STRIPE_SECRET_KEY")
STRIPE_WEBHOOK_SECRET = os.environ.get("STRIPE_WEBHOOK_SECRET", "")

IS_PRODUCTION = os.environ.get("COOKIE_SECURE", "true").strip().lower() == "true"
# Documentation de l'API (/docs, /redoc, /openapi.json) : fermée en production sauf ENABLE_API_DOCS=true
_DOCS = os.environ.get("ENABLE_API_DOCS", "false" if IS_PRODUCTION else "true").strip().lower() == "true"
app = FastAPI(docs_url="/docs" if _DOCS else None, redoc_url="/redoc" if _DOCS else None, openapi_url="/openapi.json" if _DOCS else None)
api = APIRouter(prefix="/api")

CATEGORIES = [
    {"slug": "maillots", "name": "Maillots de football"},
    {"slug": "survetements", "name": "Survêtements"},
    {"slug": "nike-tech", "name": "Nike Tech"},
    {"slug": "sneakers", "name": "Sneakers & Chaussures"},
    {"slug": "ensembles-shorts", "name": "Ensembles & Shorts"},
    {"slug": "accessoires", "name": "Accessoires"},
    {"slug": "lots-palettes", "name": "Lots & Palettes"},
]
SHIP_B2C = {"home": ("Livraison à domicile (48-72h)", 5.90), "relay": ("Point relais (48-72h)", 3.90)}
FREE_B2C = 80.0
SHIP_B2B = {"carton": ("Transport carton (3-7 jours)", 15.0), "palette": ("Transport palette — tarif sur devis", 0.0)}
FREE_B2B = 600.0
ORDER_STATUSES = ["pending_payment", "paid", "preparing", "shipped", "delivered", "cancelled"]
STATUS_FR = {"pending_payment": "En attente de paiement", "paid": "Payée", "preparing": "En préparation", "shipped": "Expédiée", "delivered": "Livrée", "cancelled": "Annulée"}


ORDER_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"  # sans 0/O/1/I pour éviter les confusions


def order_number():
    return f"AU-{now().strftime('%y%m%d')}-{''.join(secrets.choice(ORDER_ALPHABET) for _ in range(8))}"


def r2(x):
    return round(float(x) + 1e-9, 2)


# ---------------- Models ----------------
class ProInfo(BaseModel):
    company: str = Field(min_length=2)
    siret: str = Field(min_length=9)
    vat_number: str = ""
    activity: str = ""
    phone: str = ""


class RegisterIn(BaseModel):
    name: str = Field(min_length=2)
    email: EmailStr
    password: str = Field(min_length=8)
    pro: Optional[ProInfo] = None


class LoginIn(BaseModel):
    email: EmailStr
    password: str


class CartItem(BaseModel):
    product_id: str
    variant_id: str
    qty: int = Field(ge=1, le=10000)


class QuoteIn(BaseModel):
    items: List[CartItem]
    promo_code: Optional[str] = None
    shipping_method: Optional[str] = None


class Address(BaseModel):
    line1: str = ""
    line2: str = ""
    postal_code: str = ""
    city: str = ""
    country: str = "France"


class CheckoutIn(QuoteIn):
    email: EmailStr
    name: str = Field(min_length=2)
    phone: str = ""
    address: Address
    relay_point: str = ""
    payment_method: str = "card"
    origin_url: str


# ---------------- Helpers ----------------
def tier_price(p, qty):
    price = p["pro_price_ht"]
    for t in sorted(p.get("tiers") or [], key=lambda t: t["min_qty"]):
        if qty >= t["min_qty"]:
            price = t["price_ht"]
    return price


def shape_product(p, pro, full=False):
    stock = sum(v["stock"] for v in p["variants"])
    badges = list(p.get("badges") or [])
    if p.get("is_new") and "new" not in badges:
        badges.insert(0, "new")
    if 0 < stock <= 10 and not p.get("pro_only"):
        badges.append("last_sizes")
    out = {k: p.get(k) for k in ("id", "slug", "name", "brand", "category", "sku", "images", "offer_type", "lot_size", "pro_only", "is_new", "created_at")}
    out.update({"badges": badges, "stock_total": stock, "colors": sorted({v["color"] for v in p["variants"]}),
                "sizes": list(dict.fromkeys(v["size"] for v in p["variants"]))})
    if pro:
        out.update({"price": p["pro_price_ht"], "price_mode": "HT", "from_price": min([t["price_ht"] for t in p["tiers"]] + [p["pro_price_ht"]]),
                    "tiers": p["tiers"], "min_qty_pro": p["min_qty_pro"], "lot_composition": p.get("lot_composition", ""),
                    "price_ttc_public": p.get("price_ttc")})
    else:
        out.update({"price": None if p.get("pro_only") else p["price_ttc"], "price_mode": "TTC",
                    "compare_at": p.get("compare_at_ttc"), "lowest_30d": p.get("lowest_30d_ttc")})
        if p.get("pro_only"):
            out["lot_composition"] = p.get("lot_composition", "")
    if full:
        out["description"] = p.get("description", "")
        out["variants"] = p["variants"]
    return out


async def find_promo(code, pro):
    if not code:
        return None, None
    promo = await db.promos.find_one({"code": code.strip().upper(), "active": True}, {"_id": 0})
    if not promo:
        return None, "Code promo invalide"
    if promo.get("expires_at") and promo["expires_at"] < now_iso():
        return None, "Code promo expiré"
    aud = promo.get("audience", "all")
    if (aud == "b2c" and pro) or (aud == "b2b" and not pro):
        return None, "Code promo non applicable à votre compte"
    return promo, None


async def compute_cart(items, user, promo_code=None, shipping_method=None):
    pro = is_pro(user)
    ids = list({i.product_id for i in items})
    products = {p["id"]: p async for p in db.products.find({"id": {"$in": ids}, "active": True}, {"_id": 0})}
    qty_by_prod = {}
    for i in items:
        qty_by_prod[i.product_id] = qty_by_prod.get(i.product_id, 0) + i.qty
    lines, errors = [], []
    for i in items:
        p = products.get(i.product_id)
        if not p:
            errors.append("Un produit n'est plus disponible")
            continue
        v = next((v for v in p["variants"] if v["id"] == i.variant_id), None)
        if not v:
            errors.append(f"{p['name']} : variante indisponible")
            continue
        if p.get("pro_only") and not pro:
            errors.append(f"{p['name']} : offre réservée aux professionnels validés")
            continue
        if i.qty > v["stock"]:
            errors.append(f"{p['name']} ({v['size']}, {v['color']}) : stock insuffisant ({v['stock']} disponible(s))")
        unit = tier_price(p, qty_by_prod[p["id"]]) if pro else p["price_ttc"]
        lines.append({"product_id": p["id"], "variant_id": v["id"], "slug": p["slug"], "name": p["name"], "brand": p["brand"],
                      "sku": p["sku"], "size": v["size"], "color": v["color"], "image": (p.get("images") or [""])[0],
                      "qty": i.qty, "stock": v["stock"], "unit_price": unit, "line_total": r2(unit * i.qty), "offer_type": p["offer_type"]})
    if pro:
        for pid, q in qty_by_prod.items():
            p = products.get(pid)
            if p and q < p["min_qty_pro"]:
                errors.append(f"{p['name']} : quantité minimale pro {p['min_qty_pro']} (actuellement {q})")
    subtotal = r2(sum(l["line_total"] for l in lines))
    promo, promo_err = await find_promo(promo_code, pro)
    discount = 0.0
    if promo:
        if subtotal < promo.get("min_amount", 0):
            promo_err, promo = f"Montant minimum {promo['min_amount']} € pour ce code", None
        else:
            discount = r2(subtotal * promo["value"] / 100) if promo["type"] == "percent" else min(promo["value"], subtotal)
    methods = SHIP_B2B if pro else SHIP_B2C
    sm = shipping_method if shipping_method in methods else list(methods)[0]
    label, ship = methods[sm]
    base = subtotal - discount
    if (not pro and base >= FREE_B2C) or (pro and sm == "carton" and base >= FREE_B2B) or not lines:
        ship = 0.0
    if pro:
        total_ht = r2(base + ship)
        vat = r2(total_ht * VAT_RATE)
        total = r2(total_ht + vat)
    else:
        total = r2(base + ship)
        vat = r2(total - total / (1 + VAT_RATE))
        total_ht = r2(total - vat)
    return {"mode": "b2b" if pro else "b2c", "price_mode": "HT" if pro else "TTC", "lines": lines, "subtotal": subtotal,
            "discount": r2(discount), "promo_code": promo["code"] if promo else None, "promo_error": promo_err,
            "shipping_method": sm, "shipping_label": label, "shipping": r2(ship),
            "shipping_options": [{"id": k, "label": v[0], "price": v[1]} for k, v in methods.items()],
            "free_shipping_threshold": FREE_B2B if pro else FREE_B2C, "vat": vat, "total_ht": total_ht, "total": total,
            "errors": errors, "total_qty": sum(l["qty"] for l in lines)}


async def reserve_stock(lines):
    done = []
    for l in lines:
        res = await db.products.update_one({"id": l["product_id"], "variants": {"$elemMatch": {"id": l["variant_id"], "stock": {"$gte": l["qty"]}}}},
                                           {"$inc": {"variants.$.stock": -l["qty"]}})
        if res.modified_count != 1:
            await release_stock(done)
            raise HTTPException(409, f"Stock insuffisant pour {l['name']} ({l['size']})")
        done.append(l)


async def release_stock(lines):
    for l in lines:
        await db.products.update_one({"id": l["product_id"], "variants.id": l["variant_id"]}, {"$inc": {"variants.$.stock": l["qty"]}})


def order_lines_html(order):
    rows = "".join(f'<tr><td style="padding:6px 0">{escape(l["name"])} — {escape(l["size"])} / {escape(l["color"])} × {l["qty"]}</td>'
                   f'<td align="right">{l["line_total"]:.2f} €</td></tr>' for l in order["lines"])
    mode = order["price_mode"]
    return (f'<table width="100%" style="font-size:14px;border-collapse:collapse">{rows}'
            f'<tr><td style="padding-top:10px">Livraison</td><td align="right">{order["shipping"]:.2f} €</td></tr>'
            f'<tr><td>TVA (20 %){" incluse" if mode == "TTC" else ""}</td><td align="right">{order["vat"]:.2f} €</td></tr>'
            f'<tr><td style="font-weight:bold">Total TTC</td><td align="right" style="font-weight:bold">{order["total"]:.2f} €</td></tr></table>')


async def mark_order_paid(order_id, extra=None):
    res = await db.orders.update_one({"id": order_id, "status": "pending_payment"},
                                     {"$set": {"status": "paid", "paid_at": now_iso(), **(extra or {})},
                                      "$push": {"history": {"status": "paid", "at": now_iso()}}})
    if res.modified_count:
        o = await db.orders.find_one({"id": order_id}, {"_id": 0})
        body = (f'<p>Bonjour {escape(o["name"])},</p><p>Merci pour votre commande <strong>{escape(o["number"])}</strong>. '
                f'Le paiement est confirmé et nous préparons votre colis.</p>{order_lines_html(o)}')
        bg(send_email_safe(o["email"], f"Aurora — Commande {o['number']} confirmée", email_layout("Commande confirmée", body)))
        notify_admin(f"Nouvelle commande payée {o['number']} — {o['total']:.2f} €", admin_order_body(o))


def notify_admin(subject, body):
    to = os.environ.get("ADMIN_NOTIFY_EMAIL")
    if to:
        bg(send_email_safe(to, f"Aurora admin — {subject}", email_layout(subject, body)))


def admin_order_body(o):
    who = f'{escape(o["name"])} ({escape(o["email"])}{", " + escape(o["phone"]) if o.get("phone") else ""})'
    comp = f'<p>Société : {escape(o["company"]["company"])} — SIRET {escape(o["company"]["siret"])}</p>' if o.get("company") else ""
    pay = "Carte (payée)" if o["payment_method"] == "card" else "Virement / différé — À VALIDER"
    dest = escape(o.get("relay_point") or f'{o["address"]["line1"]}, {o["address"]["postal_code"]} {o["address"]["city"]}')
    return (f'<p>Nouvelle commande <strong>{escape(o["number"])}</strong> ({o["customer_type"].upper()})</p><p>Client : {who}</p>{comp}'
            f'<p>Paiement : {pay}<br>Livraison : {escape(o["shipping_label"])} — {dest}</p>{order_lines_html(o)}')


async def notify_order_received(o):
    body = (f'<p>Bonjour {escape(o["name"])},</p><p>Votre commande <strong>{escape(o["number"])}</strong> est enregistrée en '
            f'<strong>paiement par virement / différé</strong>. Elle sera préparée dès validation du paiement par notre équipe.</p>{order_lines_html(o)}')
    bg(send_email_safe(o["email"], f"Aurora — Commande {o['number']} enregistrée", email_layout("Commande enregistrée", body)))
    notify_admin(f"Nouvelle commande virement {o['number']} — {o['total']:.2f} € à valider", admin_order_body(o))


def with_tokens(user):
    return {**public_user(user), "access_token": create_access_token(user["user_id"]), "refresh_token": create_refresh_token(user["user_id"])}


def clean(doc):
    if doc:
        doc.pop("_id", None)
    return doc


# ---------------- Auth ----------------
@api.post("/auth/register")
async def register(data: RegisterIn, response: Response):
    email = data.email.lower()
    if await db.users.find_one({"email": email}):
        raise HTTPException(400, "Un compte existe déjà avec cet email")
    user = {"user_id": new_id("user"), "email": email, "name": data.name.strip(), "password_hash": hash_password(data.password),
            "role": "customer", "pro_status": "pending" if data.pro else "none", "company": data.pro.model_dump() if data.pro else None,
            "addresses": [], "phone": data.pro.phone if data.pro else "", "created_at": now_iso()}
    if data.pro:
        user["pro_requested_at"] = now_iso()
    await db.users.insert_one(user)
    if data.pro:
        notify_admin(f"Demande de compte pro — {data.pro.company}", f"<p>{escape(user['name'])} ({escape(email)}) demande un compte pro pour <strong>{escape(data.pro.company)}</strong>, SIRET {escape(data.pro.siret)}. À valider dans le back-office.</p>")
    set_auth_cookies(response, user["user_id"])
    return with_tokens(user)


@api.post("/auth/login")
async def login(data: LoginIn, request: Request, response: Response):
    email = data.email.lower()
    ident = f"login:{email}"
    att = await db.login_attempts.find_one({"identifier": ident})
    if att and att.get("count", 0) >= 5 and att.get("locked_until", "") > now_iso():
        raise HTTPException(429, "Trop de tentatives. Réessayez dans 15 minutes.")
    user = await db.users.find_one({"email": email})
    if not user or not user.get("password_hash") or not verify_password(data.password, user["password_hash"]):
        cnt = (att or {}).get("count", 0) + 1
        await db.login_attempts.update_one({"identifier": ident}, {"$set": {"count": cnt, "locked_until": (now() + timedelta(minutes=15)).isoformat()}}, upsert=True)
        raise HTTPException(401, "Email ou mot de passe incorrect")
    await db.login_attempts.delete_one({"identifier": ident})
    set_auth_cookies(response, user["user_id"])
    return with_tokens(user)


@api.post("/auth/logout")
async def logout(request: Request, response: Response):
    auth = request.headers.get("Authorization", "")
    for st in (request.cookies.get("session_token"), auth[7:] if auth.startswith("Bearer ") else None):
        if st:
            await db.user_sessions.delete_one({"session_token": st})
    clear_auth_cookies(response)
    return {"ok": True}


@api.get("/auth/me")
async def me(user=Depends(get_current_user)):
    return user


class RefreshIn(BaseModel):
    refresh_token: str = ""


@api.post("/auth/refresh")
async def refresh(request: Request, response: Response, data: Optional[RefreshIn] = None):
    uid = decode_token((data.refresh_token if data else "") or request.cookies.get("refresh_token", ""), "refresh")
    if not uid or not await db.users.find_one({"user_id": uid}):
        raise HTTPException(401, "Session expirée")
    set_cookie(response, "access_token", create_access_token(uid), 900)
    return {"ok": True, "access_token": create_access_token(uid)}


class GoogleIn(BaseModel):
    credential: str


@api.post("/auth/google/session")
async def google_session(data: GoogleIn, response: Response):
    client_id = os.environ.get("GOOGLE_CLIENT_ID")
    if not client_id:
        raise HTTPException(503, "Connexion Google non configurée")
    async with httpx.AsyncClient(timeout=20) as c:
        r = await c.get("https://oauth2.googleapis.com/tokeninfo", params={"id_token": data.credential})
    if r.status_code != 200:
        raise HTTPException(401, "Session Google invalide")
    g = r.json()
    if g.get("aud") != client_id or str(g.get("email_verified")).lower() != "true" or not g.get("email"):
        raise HTTPException(401, "Session Google invalide")
    email = g["email"].lower()
    user = await db.users.find_one({"email": email}, {"_id": 0, "password_hash": 0})
    if not user:
        user = {"user_id": new_id("user"), "email": email, "name": g.get("name") or email, "picture": g.get("picture"), "role": "customer",
                "pro_status": "none", "company": None, "addresses": [], "phone": "", "created_at": now_iso()}
        await db.users.insert_one(dict(user))
        user.pop("_id", None)
    else:
        await db.users.update_one({"email": email}, {"$set": {"picture": g.get("picture")}})
    set_auth_cookies(response, user["user_id"])
    return with_tokens(user)


class ForgotIn(BaseModel):
    email: EmailStr
    origin_url: str = ""


@api.post("/auth/forgot-password")
async def forgot(data: ForgotIn):
    user = await db.users.find_one({"email": data.email.lower()})
    if user:
        token = secrets.token_urlsafe(32)
        await db.password_reset_tokens.insert_one({"token": token, "user_id": user["user_id"], "used": False, "expires_at": now() + timedelta(hours=1)})
        link = f"{FRONTEND_URL}/reinitialiser?token={token}"
        if EMAIL_PROVIDER == "console":  # développement uniquement : on n'écrit jamais le jeton dans les logs en production
            logger.info(f"Lien de réinitialisation: {link}")
        link = link if link.startswith(("https://", "http://localhost")) else None
        body = "<p>Vous avez demandé à réinitialiser votre mot de passe Aurora. Ce lien est valable 1 heure.</p>"
        try:
            sent_at = now().astimezone(ZoneInfo("Europe/Paris")).strftime("%Hh%M")
        except Exception:  # image sans tzdata
            sent_at = now().strftime("%Hh%M UTC")
        # l'heure dans l'objet évite que Gmail regroupe les demandes successives dans une même conversation
        bg(send_email_safe(user["email"], f"Aurora — Réinitialisation du mot de passe ({sent_at})", email_layout("Mot de passe oublié", body, link, "Choisir un nouveau mot de passe")))
    return {"ok": True}


class ResetIn(BaseModel):
    token: str
    password: str = Field(min_length=8)


@api.post("/auth/reset-password")
async def reset(data: ResetIn):
    t = await db.password_reset_tokens.find_one({"token": data.token, "used": False})
    if not t:
        raise HTTPException(400, "Lien invalide ou déjà utilisé")
    exp = t["expires_at"] if t["expires_at"].tzinfo else t["expires_at"].replace(tzinfo=timezone.utc)
    if exp < now():
        raise HTTPException(400, "Lien expiré")
    await db.users.update_one({"user_id": t["user_id"]}, {"$set": {"password_hash": hash_password(data.password)}})
    await db.password_reset_tokens.update_one({"token": data.token}, {"$set": {"used": True}})
    return {"ok": True}


# ---------------- Account ----------------
class ProfileIn(BaseModel):
    name: str = Field(min_length=2)
    phone: str = ""


@api.put("/account/profile")
async def update_profile(data: ProfileIn, user=Depends(get_current_user)):
    await db.users.update_one({"user_id": user["user_id"]}, {"$set": data.model_dump()})
    return await db.users.find_one({"user_id": user["user_id"]}, {"_id": 0, "password_hash": 0})


class AddressBook(BaseModel):
    addresses: List[dict]


@api.put("/account/addresses")
async def update_addresses(data: AddressBook, user=Depends(get_current_user)):
    await db.users.update_one({"user_id": user["user_id"]}, {"$set": {"addresses": data.addresses[:10]}})
    return {"addresses": data.addresses[:10]}


@api.post("/account/pro-request")
async def pro_request(data: ProInfo, user=Depends(get_current_user)):
    if user.get("pro_status") == "approved":
        raise HTTPException(400, "Votre compte pro est déjà validé")
    await db.users.update_one({"user_id": user["user_id"]}, {"$set": {"company": data.model_dump(), "pro_status": "pending", "pro_requested_at": now_iso(), "pro_note": ""}})
    notify_admin(f"Demande de compte pro — {data.company}", f"<p>{escape(user['name'])} ({escape(user['email'])}) demande un compte pro pour <strong>{escape(data.company)}</strong>, SIRET {escape(data.siret)}. À valider dans le back-office.</p>")
    return await db.users.find_one({"user_id": user["user_id"]}, {"_id": 0, "password_hash": 0})


@api.get("/account/orders")
async def my_orders(user=Depends(get_current_user)):
    return await db.orders.find({"user_id": user["user_id"]}, {"_id": 0}).sort("created_at", -1).to_list(200)


@api.get("/account/orders/{order_id}")
async def my_order(order_id: str, user=Depends(get_current_user)):
    o = await db.orders.find_one({"id": order_id, "user_id": user["user_id"]}, {"_id": 0})
    if not o:
        raise HTTPException(404, "Commande introuvable")
    o["returns"] = await db.returns.find({"order_id": order_id}, {"_id": 0}).to_list(20)
    return o


class ReturnItem(BaseModel):
    variant_id: str
    qty: int = Field(ge=1)


class ReturnIn(BaseModel):
    order_id: str
    items: List[ReturnItem]
    reason: str = Field(min_length=3)


@api.post("/account/returns")
async def create_return(data: ReturnIn, user=Depends(get_current_user)):
    o = await db.orders.find_one({"id": data.order_id, "user_id": user["user_id"]}, {"_id": 0})
    if not o:
        raise HTTPException(404, "Commande introuvable")
    if o["status"] != "delivered":
        raise HTTPException(400, "Le retour est possible une fois la commande livrée")
    if datetime.fromisoformat(o.get("delivered_at", o["created_at"])) + timedelta(days=14) < now():
        raise HTTPException(400, "Le délai de rétractation de 14 jours est dépassé")
    by_v = {l["variant_id"]: l for l in o["lines"]}
    already = {}
    async for r in db.returns.find({"order_id": o["id"], "status": {"$ne": "refused"}}, {"_id": 0, "items": 1}):
        for ri in r["items"]:
            already[ri["variant_id"]] = already.get(ri["variant_id"], 0) + ri["qty"]
    items = []
    for it in data.items:
        l = by_v.get(it.variant_id)
        if not l or it.qty > l["qty"] - already.get(it.variant_id, 0):
            raise HTTPException(400, "Article ou quantité invalide (retour déjà demandé ?)")
        items.append({"variant_id": it.variant_id, "product_id": l["product_id"], "name": l["name"], "size": l["size"], "color": l["color"], "qty": it.qty})
    ret = {"id": new_id("ret"), "number": f"RET-{''.join(secrets.choice(ORDER_ALPHABET) for _ in range(8))}", "order_id": o["id"], "order_number": o["number"], "user_id": user["user_id"],
           "email": user["email"], "name": user["name"], "items": items, "reason": data.reason, "status": "requested", "admin_note": "", "created_at": now_iso()}
    await db.returns.insert_one(dict(ret))
    notify_admin(f"Demande de retour {ret['number']}", f"<p>{escape(user['name'])} ({escape(user['email'])}) — commande {escape(o['number'])}</p><p>Motif : {escape(data.reason)}</p>")
    date_fr = now().strftime("%d/%m/%Y à %H:%M")
    body = (f'<p>Bonjour {escape(user["name"])},</p><p>Nous accusons réception de votre demande de retour <strong>{ret["number"]}</strong> '
            f'pour la commande {escape(o["number"])}, enregistrée le <strong>{date_fr} (UTC)</strong>.</p><p>Notre équipe vous répondra sous 48h ouvrées.</p>')
    bg(send_email_safe(user["email"], f"Aurora — Accusé de réception retour {ret['number']}", email_layout("Demande de retour reçue", body)))
    return clean(ret)


@api.get("/account/returns")
async def my_returns(user=Depends(get_current_user)):
    return await db.returns.find({"user_id": user["user_id"]}, {"_id": 0}).sort("created_at", -1).to_list(100)


class QuoteItem(BaseModel):
    product_id: str
    qty: int = Field(ge=1)
    note: str = ""


class QuoteRequestIn(BaseModel):
    items: List[QuoteItem]
    message: str = ""


@api.post("/quotes")
async def create_quote(data: QuoteRequestIn, user=Depends(get_current_user)):
    if not is_pro(user):
        raise HTTPException(403, "Les devis sont réservés aux comptes pros validés")
    if not data.items:
        raise HTTPException(400, "Ajoutez au moins un produit")
    items = []
    for it in data.items:
        p = await db.products.find_one({"id": it.product_id}, {"_id": 0})
        if p:
            items.append({"product_id": p["id"], "name": p["name"], "sku": p["sku"], "qty": it.qty, "note": it.note,
                          "catalog_price_ht": tier_price(p, it.qty), "image": (p.get("images") or [""])[0]})
    q = {"id": new_id("qt"), "number": f"DEV-{''.join(secrets.choice(ORDER_ALPHABET) for _ in range(8))}", "user_id": user["user_id"], "email": user["email"], "name": user["name"],
         "company": (user.get("company") or {}).get("company", ""), "items": items, "message": data.message, "status": "pending",
         "proposed_amount_ht": None, "admin_reply": "", "created_at": now_iso()}
    await db.quotes.insert_one(dict(q))
    notify_admin(f"Nouvelle demande de devis {q['number']}", f"<p>{escape(q['company'])} — {escape(q['name'])} ({escape(q['email'])})</p><p>{escape(', '.join(i['name'] + ' x ' + str(i['qty']) for i in items))}</p><p>{escape(data.message)}</p>")
    return clean(q)


@api.get("/account/quotes")
async def my_quotes(user=Depends(get_current_user)):
    return await db.quotes.find({"user_id": user["user_id"]}, {"_id": 0}).sort("created_at", -1).to_list(100)


# ---------------- Catalog ----------------
@api.get("/categories")
async def categories():
    out = []
    for c in CATEGORIES:
        out.append({**c, "count": await db.products.count_documents({"category": c["slug"], "active": True})})
    return out


@api.get("/products")
async def list_products(request: Request, categorie: str = "", marque: str = "", taille: str = "", couleur: str = "", q: str = "",
                        prix_min: float = 0, prix_max: float = 0, en_stock: bool = False, nouveautes: bool = False, offre: str = "",
                        badge: str = "", tri: str = "pertinence", page: int = 1, limite: int = 12):
    user = await get_optional_user(request)
    pro = is_pro(user)
    docs = await db.products.find({"active": True}, {"_id": 0}).to_list(2000)
    base = [p for p in docs if not categorie or p["category"] == categorie]
    if q:
        ql = q.lower()
        base = [p for p in base if ql in f"{p['name']} {p['brand']} {p['sku']} {p['category']} {p.get('description','')}".lower()]
    facets = {"brands": sorted({p["brand"] for p in base}), "sizes": list(dict.fromkeys(v["size"] for p in base for v in p["variants"])),
              "colors": sorted({v["color"] for p in base for v in p["variants"]})}
    brands, sizes, colors, offers = [s for s in marque.split(",") if s], [s for s in taille.split(",") if s], [s for s in couleur.split(",") if s], [s for s in offre.split(",") if s]

    def price_of(p):
        return p["pro_price_ht"] if pro else (p["price_ttc"] or 0)

    res = []
    for p in base:
        if brands and p["brand"] not in brands:
            continue
        vs = p["variants"]
        if sizes:
            vs = [v for v in vs if v["size"] in sizes]
        if colors:
            vs = [v for v in vs if v["color"] in colors]
        if (sizes or colors) and not vs:
            continue
        if en_stock and not any(v["stock"] > 0 for v in vs):
            continue
        if nouveautes and not p.get("is_new"):
            continue
        if offers and p["offer_type"] not in offers:
            continue
        if badge and badge not in (p.get("badges") or []):
            continue
        if prix_min and price_of(p) < prix_min:
            continue
        if prix_max and price_of(p) > prix_max:
            continue
        res.append(p)
    if tri == "prix_asc":
        res.sort(key=price_of)
    elif tri == "prix_desc":
        res.sort(key=price_of, reverse=True)
    elif tri == "nouveautes":
        res.sort(key=lambda p: (not p.get("is_new"), p["id"]))
    else:
        res.sort(key=lambda p: -p.get("popularity", 0))
    limite = max(1, min(limite, 48))
    total = len(res)
    start = (max(page, 1) - 1) * limite
    return {"items": [shape_product(p, pro) for p in res[start:start + limite]], "total": total, "page": page,
            "pages": max(1, -(-total // limite)), "facets": facets, "price_mode": "HT" if pro else "TTC"}


@api.get("/products/{slug}")
async def get_product(slug: str, request: Request):
    user = await get_optional_user(request)
    p = await db.products.find_one({"slug": slug, "active": True}, {"_id": 0})
    if not p:
        raise HTTPException(404, "Produit introuvable")
    out = shape_product(p, is_pro(user), full=True)
    related = await db.products.find({"category": p["category"], "active": True, "id": {"$ne": p["id"]}}, {"_id": 0}).to_list(4)
    out["related"] = [shape_product(r, is_pro(user)) for r in related]
    return out


# ---------------- Cart & Checkout ----------------
@api.post("/cart/quote")
async def cart_quote(data: QuoteIn, request: Request):
    return await compute_cart(data.items, await get_optional_user(request), data.promo_code, data.shipping_method)


@api.post("/checkout")
async def checkout(data: CheckoutIn, request: Request):
    await cleanup_stale_orders()
    user = await get_optional_user(request)
    pro = is_pro(user)
    cart = await compute_cart(data.items, user, data.promo_code, data.shipping_method)
    if not cart["lines"]:
        raise HTTPException(400, "Votre panier est vide")
    if cart["errors"]:
        raise HTTPException(400, cart["errors"][0])
    if data.payment_method not in ("card", "transfer") or (data.payment_method == "transfer" and not pro):
        raise HTTPException(400, "Mode de paiement non disponible")
    if cart["shipping_method"] == "relay" and not data.relay_point.strip():
        raise HTTPException(400, "Indiquez le point relais choisi")
    if cart["shipping_method"] != "relay" and not (data.address.line1 and data.address.postal_code and data.address.city):
        raise HTTPException(400, "Adresse de livraison incomplète")
    await reserve_stock(cart["lines"])
    order = {"id": new_id("ord"), "number": order_number(),
             "user_id": user["user_id"] if user else None, "email": data.email.lower(), "name": data.name, "phone": data.phone,
             "customer_type": cart["mode"], "company": (user or {}).get("company") if pro else None,
             "address": data.address.model_dump(), "relay_point": data.relay_point, "payment_method": data.payment_method,
             "status": "pending_payment", "tracking_number": "", "carrier": "", "created_at": now_iso(),
             "history": [{"status": "pending_payment", "at": now_iso()}],
             **{k: cart[k] for k in ("lines", "subtotal", "discount", "promo_code", "shipping_method", "shipping_label", "shipping", "vat", "total_ht", "total", "price_mode")}}
    if data.payment_method == "transfer":
        await db.orders.insert_one(dict(order))
        await notify_order_received(order)
        return {"order_id": order["id"], "number": order["number"], "checkout_url": None}
    origin = safe_origin(data.origin_url)
    if not stripe.api_key:
        await release_stock(cart["lines"])
        raise HTTPException(503, "Paiement par carte non configuré (STRIPE_SECRET_KEY manquante)")
    try:
        session = stripe.checkout.Session.create(
            mode="payment", customer_email=order["email"],
            line_items=[{"price_data": {"currency": "eur", "unit_amount": int(round(order["total"] * 100)),
                                        "product_data": {"name": f"Commande Aurora {order['number']}",
                                                         "description": f"{cart['total_qty']} article(s) — {cart['shipping_label']}"}}, "quantity": 1}],
            success_url=f"{origin}/payment/success?session_id={{CHECKOUT_SESSION_ID}}", cancel_url=f"{origin}/payment/cancel?order={order['id']}",
            metadata={"order_id": order["id"], "user_id": order["user_id"] or ""}, expires_at=int((now() + timedelta(minutes=30)).timestamp()))
    except stripe.error.StripeError as e:
        await release_stock(cart["lines"])
        raise HTTPException(502, f"Erreur de paiement : {e.user_message or 'réessayez'}")
    order["session_id"] = session.id
    await db.orders.insert_one(dict(order))
    await db.payment_transactions.insert_one({"session_id": session.id, "order_id": order["id"], "user_id": order["user_id"], "amount": order["total"],
                                              "currency": "eur", "status": "initiated", "payment_status": "pending", "created_at": now(), "updated_at": now()})
    return {"order_id": order["id"], "number": order["number"], "checkout_url": session.url, "session_id": session.id}


async def cleanup_stale_orders():
    limit = (now() - timedelta(minutes=35)).isoformat()
    async for o in db.orders.find({"status": "pending_payment", "payment_method": "card", "created_at": {"$lt": limit}}, {"_id": 0}):
        try:
            s = stripe.checkout.Session.retrieve(o["session_id"]) if o.get("session_id") else None
            if s and s.payment_status == "paid":
                await mark_order_paid(o["id"], {"stripe_payment_intent_id": s.payment_intent})
                continue
            if s and s.status == "open":
                stripe.checkout.Session.expire(o["session_id"])
        except stripe.error.StripeError:
            pass
        await cancel_order(o, "payment_expired")


async def cancel_order(order, reason="cancelled"):
    res = await db.orders.update_one({"id": order["id"], "status": {"$ne": "cancelled"}},
                                     {"$set": {"status": "cancelled", "cancel_reason": reason}, "$push": {"history": {"status": "cancelled", "at": now_iso()}}})
    if res.modified_count:
        await release_stock(order["lines"])


@api.get("/payments/status/{session_id}")
async def payment_status(session_id: str):
    rec = await db.payment_transactions.find_one({"session_id": session_id})
    if not rec:
        raise HTTPException(404, "Transaction introuvable")
    if rec.get("payment_status") != "paid":
        try:
            s = stripe.checkout.Session.retrieve(session_id)
            if s.payment_status == "paid":
                await db.payment_transactions.update_one({"session_id": session_id, "payment_status": {"$ne": "paid"}},
                                                         {"$set": {"status": "completed", "payment_status": "paid", "stripe_payment_intent_id": s.payment_intent, "updated_at": now()}})
                await mark_order_paid(rec["order_id"], {"stripe_payment_intent_id": s.payment_intent})
            elif s.status == "expired":
                await db.payment_transactions.update_one({"session_id": session_id}, {"$set": {"status": "expired", "payment_status": "expired"}})
                o = await db.orders.find_one({"id": rec["order_id"], "status": "pending_payment"}, {"_id": 0})
                if o:
                    await cancel_order(o, "payment_expired")
            rec = await db.payment_transactions.find_one({"session_id": session_id})
        except stripe.error.StripeError:
            pass
    o = await db.orders.find_one({"id": rec["order_id"]}, {"_id": 0, "number": 1, "total": 1, "status": 1})
    return {"session_id": session_id, "status": rec["status"], "payment_status": rec["payment_status"], "order_number": o and o["number"], "order_total": o and o["total"]}


@api.get("/orders/public/{order_id}")
async def order_public(order_id: str):
    o = await db.orders.find_one({"id": order_id}, {"_id": 0, "number": 1, "total": 1, "status": 1, "payment_method": 1})
    if not o:
        raise HTTPException(404, "Commande introuvable")
    return o


@api.post("/payments/cancel/{order_id}")
async def payment_cancel(order_id: str):
    o = await db.orders.find_one({"id": order_id, "status": "pending_payment", "payment_method": "card"}, {"_id": 0})
    if o:
        try:
            if o.get("session_id"):
                stripe.checkout.Session.expire(o["session_id"])
        except stripe.error.StripeError:
            pass
        await cancel_order(o, "payment_cancelled")
    return {"ok": True}


@api.post("/stripe/webhook")
async def stripe_webhook(request: Request):
    if not STRIPE_WEBHOOK_SECRET:  # sans secret, une signature forgée avec une clé vide serait acceptée
        logger.error("Webhook Stripe reçu mais STRIPE_WEBHOOK_SECRET n'est pas défini : appel refusé")
        raise HTTPException(503, "Webhook non configuré")
    payload = await request.body()
    try:
        event = stripe.Webhook.construct_event(payload, request.headers.get("stripe-signature", ""), STRIPE_WEBHOOK_SECRET)
    except (stripe.error.SignatureVerificationError, ValueError):
        raise HTTPException(400, "Invalid signature")
    obj, t = event["data"]["object"], event["type"]
    if t in ("checkout.session.completed", "checkout.session.async_payment_succeeded") and obj.get("payment_status") == "paid":
        await db.payment_transactions.update_one({"session_id": obj["id"], "payment_status": {"$ne": "paid"}},
                                                 {"$set": {"status": "completed", "payment_status": "paid", "stripe_payment_intent_id": obj.get("payment_intent"), "updated_at": now()}})
        oid = (obj.get("metadata") or {}).get("order_id")
        if oid:
            await mark_order_paid(oid, {"stripe_payment_intent_id": obj.get("payment_intent")})
    elif t in ("checkout.session.expired", "checkout.session.async_payment_failed"):
        await db.payment_transactions.update_one({"session_id": obj["id"]}, {"$set": {"status": "expired", "payment_status": "expired", "updated_at": now()}})
        o = await db.orders.find_one({"session_id": obj["id"], "status": "pending_payment"}, {"_id": 0})
        if o:
            await cancel_order(o, "payment_expired")
    return {"status": "ok"}


@api.get("/files/{path:path}")
async def serve_file(path: str):
    if ".." in path.split("/") or path.startswith("/") or "\\" in path:
        raise HTTPException(404, "Fichier introuvable")
    rec = await db.files.find_one({"storage_path": path, "is_deleted": False}, {"_id": 0})
    if not rec:
        raise HTTPException(404, "Fichier introuvable")
    try:
        data, ctype = await run_in_threadpool(get_object, path)
    except Exception:
        raise HTTPException(404, "Fichier introuvable")
    return Response(content=data, media_type=rec.get("content_type", ctype), headers={"Cache-Control": "public, max-age=31536000, immutable"})


class ContactIn(BaseModel):
    name: str = Field(min_length=2)
    email: EmailStr
    subject: str = ""
    message: str = Field(min_length=5)


@api.post("/contact")
async def contact(data: ContactIn):
    await db.contact_messages.insert_one({"id": new_id("msg"), **data.model_dump(), "created_at": now_iso(), "read": False})
    return {"ok": True}


# ---------------- Admin ----------------
admin = APIRouter(prefix="/api/admin", dependencies=[Depends(require_admin)])


@admin.get("/stats")
async def stats():
    await cleanup_stale_orders()
    paid = [o async for o in db.orders.find({"status": {"$in": ["paid", "preparing", "shipped", "delivered"]}}, {"_id": 0, "total": 1, "customer_type": 1, "created_at": 1})]
    products = await db.products.find({"active": True}, {"_id": 0}).to_list(2000)
    low = []
    for p in products:
        s = sum(v["stock"] for v in p["variants"])
        if s <= 15:
            low.append({"id": p["id"], "name": p["name"], "sku": p["sku"], "stock": s})
    month = now().strftime("%Y-%m")
    return {"revenue_total": r2(sum(o["total"] for o in paid)), "revenue_month": r2(sum(o["total"] for o in paid if o["created_at"].startswith(month))),
            "revenue_b2c": r2(sum(o["total"] for o in paid if o["customer_type"] == "b2c")), "revenue_b2b": r2(sum(o["total"] for o in paid if o["customer_type"] == "b2b")),
            "orders_count": len(paid), "to_prepare": await db.orders.count_documents({"status": {"$in": ["paid", "preparing"]}}),
            "pending_payment": await db.orders.count_documents({"status": "pending_payment"}),
            "pros_pending": await db.users.count_documents({"pro_status": "pending"}), "quotes_pending": await db.quotes.count_documents({"status": "pending"}),
            "returns_pending": await db.returns.count_documents({"status": "requested"}), "customers": await db.users.count_documents({"role": "customer"}),
            "low_stock": sorted(low, key=lambda x: x["stock"])[:10],
            "recent_orders": await db.orders.find({}, {"_id": 0, "id": 1, "number": 1, "name": 1, "total": 1, "status": 1, "customer_type": 1, "created_at": 1}).sort("created_at", -1).to_list(6)}


class ProductIn(BaseModel):
    name: str = Field(min_length=2)
    brand: str
    category: str
    sku: str = ""
    description: str = ""
    images: List[str] = []
    price_ttc: Optional[float] = None
    compare_at_ttc: Optional[float] = None
    lowest_30d_ttc: Optional[float] = None
    pro_price_ht: float
    tiers: List[dict] = []
    min_qty_pro: int = 1
    offer_type: str = "unit"
    lot_size: int = 1
    lot_composition: str = ""
    pro_only: bool = False
    badges: List[str] = []
    is_new: bool = False
    variants: List[dict] = []
    active: bool = True


def normalize_product(data: ProductIn, sku_default):
    d = data.model_dump()
    d["sku"] = d["sku"] or sku_default
    if not d["pro_only"] and not d["price_ttc"]:
        raise HTTPException(400, "Prix TTC requis pour une offre particulier")
    d["variants"] = [{"id": v.get("id") or f"{d['sku']}-{slugify(str(v.get('color','')))}-{slugify(str(v.get('size','')))}-{secrets.token_hex(2)}",
                      "size": str(v.get("size") or "Unique"), "color": str(v.get("color") or "Unique"), "stock": max(0, int(v.get("stock") or 0))} for v in d["variants"]]
    if not d["variants"]:
        raise HTTPException(400, "Ajoutez au moins une variante")
    d["tiers"] = sorted([{"min_qty": int(t["min_qty"]), "price_ht": float(t["price_ht"])} for t in d["tiers"] if t.get("min_qty") and t.get("price_ht")], key=lambda t: t["min_qty"])
    d["images"] = [u.strip() for u in d["images"] if u.strip().startswith(("http", "/api/files/"))]
    return d


@admin.get("/products")
async def admin_products(q: str = ""):
    docs = await db.products.find({}, {"_id": 0}).sort("id", 1).to_list(2000)
    if q:
        docs = [p for p in docs if q.lower() in f"{p['name']} {p['sku']} {p['brand']}".lower()]
    return docs


@admin.post("/products")
async def admin_create_product(data: ProductIn):
    pid = new_id("prd")
    d = normalize_product(data, f"GS-{data.brand[:3].upper()}-{secrets.randbelow(9000) + 1000}")
    slug = slugify(f"{d['brand']} {d['name']}")
    if await db.products.find_one({"slug": slug}):
        slug = f"{slug}-{secrets.token_hex(2)}"
    d.update({"id": pid, "slug": slug, "created_at": now_iso(), "popularity": 50})
    await db.products.insert_one(dict(d))
    return clean(d)


@admin.put("/products/{pid}")
async def admin_update_product(pid: str, data: ProductIn):
    p = await db.products.find_one({"id": pid}, {"_id": 0})
    if not p:
        raise HTTPException(404, "Produit introuvable")
    d = normalize_product(data, p["sku"])
    await db.products.update_one({"id": pid}, {"$set": d})
    return await db.products.find_one({"id": pid}, {"_id": 0})


@admin.delete("/products/{pid}")
async def admin_delete_product(pid: str):
    if (await db.products.delete_one({"id": pid})).deleted_count == 0:
        raise HTTPException(404, "Produit introuvable")
    return {"ok": True}


@admin.get("/orders")
async def admin_orders(status: str = "", type: str = ""):
    f = {}
    if status:
        f["status"] = status
    if type:
        f["customer_type"] = type
    return await db.orders.find(f, {"_id": 0}).sort("created_at", -1).to_list(500)


class OrderStatusIn(BaseModel):
    status: str
    tracking_number: str = ""
    carrier: str = ""


@admin.put("/orders/{oid}")
async def admin_update_order(oid: str, data: OrderStatusIn):
    o = await db.orders.find_one({"id": oid}, {"_id": 0})
    if not o:
        raise HTTPException(404, "Commande introuvable")
    if data.status not in ORDER_STATUSES:
        raise HTTPException(400, "Statut invalide")
    if o["status"] == "cancelled":
        raise HTTPException(400, "Commande annulée")
    if data.status == "pending_payment" and o["status"] != "pending_payment":
        raise HTTPException(400, "Impossible de repasser une commande payée en attente de paiement")
    if o["status"] == "pending_payment" and data.status in ("preparing", "shipped", "delivered"):
        raise HTTPException(400, "Validez d'abord le paiement (statut Payée)")
    if data.status == "cancelled":
        await cancel_order(o, "admin")
        return await db.orders.find_one({"id": oid}, {"_id": 0})
    if data.status == "paid" and o["status"] == "pending_payment":
        await mark_order_paid(oid)
    sets = {"status": data.status, "tracking_number": data.tracking_number or o.get("tracking_number", ""), "carrier": data.carrier or o.get("carrier", "")}
    if data.status == "delivered":
        sets["delivered_at"] = now_iso()
    if data.status == "shipped":
        sets["shipped_at"] = now_iso()
    upd = {"$set": sets}
    if data.status != o["status"] and not (data.status == "paid" and o["status"] == "pending_payment"):
        upd["$push"] = {"history": {"status": data.status, "at": now_iso()}}
    await db.orders.update_one({"id": oid}, upd)
    if data.status == "shipped" and o["status"] != "shipped":
        trk = f"<p>Transporteur : <strong>{escape(sets['carrier'] or 'non précisé')}</strong><br>N° de suivi : <strong>{escape(sets['tracking_number'] or '—')}</strong></p>"
        body = f'<p>Bonjour {escape(o["name"])},</p><p>Bonne nouvelle : votre commande <strong>{escape(o["number"])}</strong> a été expédiée.</p>{trk}'
        bg(send_email_safe(o["email"], f"Aurora — Commande {o['number']} expédiée", email_layout("Commande expédiée", body)))
    return await db.orders.find_one({"id": oid}, {"_id": 0})


@admin.get("/pros")
async def admin_pros(status: str = ""):
    f = {"pro_status": status} if status else {"pro_status": {"$in": ["pending", "approved", "rejected"]}}
    return await db.users.find(f, {"_id": 0, "password_hash": 0}).sort("pro_requested_at", -1).to_list(500)


class DecisionIn(BaseModel):
    decision: str
    note: str = ""


@admin.post("/pros/{user_id}/decision")
async def admin_pro_decision(user_id: str, data: DecisionIn):
    u = await db.users.find_one({"user_id": user_id}, {"_id": 0})
    if not u:
        raise HTTPException(404, "Utilisateur introuvable")
    status = "approved" if data.decision == "approve" else "rejected"
    await db.users.update_one({"user_id": user_id}, {"$set": {"pro_status": status, "pro_note": data.note, "pro_decided_at": now_iso()}})
    if status == "approved":
        body = (f'<p>Bonjour {escape(u["name"])},</p><p>Votre compte professionnel <strong>{escape((u.get("company") or {}).get("company", ""))}</strong> est validé. '
                f'Vous avez désormais accès aux prix HT dégressifs, aux lots et palettes, et aux demandes de devis.</p>')
        subj, title = "Aurora — Votre compte pro est validé", "Compte pro validé"
    else:
        body = (f'<p>Bonjour {escape(u["name"])},</p><p>Après étude, nous ne pouvons pas valider votre demande de compte professionnel pour le moment.</p>'
                f'{("<p>Motif : " + escape(data.note) + "</p>") if data.note else ""}<p>Vous pouvez continuer à acheter en tant que particulier.</p>')
        subj, title = "Aurora — Votre demande de compte pro", "Demande de compte pro"
    bg(send_email_safe(u["email"], subj, email_layout(title, body)))
    return {"ok": True, "pro_status": status}


@admin.get("/quotes")
async def admin_quotes():
    return await db.quotes.find({}, {"_id": 0}).sort("created_at", -1).to_list(500)


class QuoteReplyIn(BaseModel):
    status: str
    proposed_amount_ht: Optional[float] = None
    admin_reply: str = ""


@admin.put("/quotes/{qid}")
async def admin_reply_quote(qid: str, data: QuoteReplyIn):
    q = await db.quotes.find_one({"id": qid}, {"_id": 0})
    if not q:
        raise HTTPException(404, "Devis introuvable")
    if data.status not in ("pending", "answered", "accepted", "declined"):
        raise HTTPException(400, "Statut invalide")
    await db.quotes.update_one({"id": qid}, {"$set": {**data.model_dump(), "answered_at": now_iso()}})
    if data.status in ("answered", "declined") and q["status"] != data.status:
        amount = f"<p>Montant proposé : <strong>{data.proposed_amount_ht:.2f} € HT</strong></p>" if data.proposed_amount_ht else ""
        body = f'<p>Bonjour {escape(q["name"])},</p><p>Notre réponse à votre demande de devis <strong>{q["number"]}</strong> :</p>{amount}<p>{escape(data.admin_reply)}</p>'
        bg(send_email_safe(q["email"], f"Aurora — Réponse à votre devis {q['number']}", email_layout("Réponse à votre devis", body)))
    return await db.quotes.find_one({"id": qid}, {"_id": 0})


@admin.get("/returns")
async def admin_returns():
    return await db.returns.find({}, {"_id": 0}).sort("created_at", -1).to_list(500)


class ReturnDecisionIn(BaseModel):
    status: str
    admin_note: str = ""


@admin.put("/returns/{rid}")
async def admin_return_decision(rid: str, data: ReturnDecisionIn):
    r = await db.returns.find_one({"id": rid}, {"_id": 0})
    if not r:
        raise HTTPException(404, "Retour introuvable")
    if data.status not in ("accepted", "refused", "requested"):
        raise HTTPException(400, "Statut invalide")
    await db.returns.update_one({"id": rid}, {"$set": {"status": data.status, "admin_note": data.admin_note, "decided_at": now_iso()}})
    if data.status != r["status"] and data.status != "requested":
        txt = "acceptée. Vous recevrez les instructions de renvoi prochainement." if data.status == "accepted" else "refusée."
        body = f'<p>Bonjour {escape(r["name"])},</p><p>Votre demande de retour <strong>{r["number"]}</strong> a été {txt}</p><p>{escape(data.admin_note)}</p>'
        bg(send_email_safe(r["email"], f"Aurora — Retour {r['number']}", email_layout("Votre demande de retour", body)))
    return await db.returns.find_one({"id": rid}, {"_id": 0})


class PromoIn(BaseModel):
    code: str = Field(min_length=3)
    type: str = "percent"
    value: float = Field(gt=0)
    expires_at: Optional[str] = None
    min_amount: float = 0
    audience: str = "all"
    active: bool = True


@admin.get("/promos")
async def admin_promos():
    return await db.promos.find({}, {"_id": 0}).sort("created_at", -1).to_list(200)


@admin.post("/promos")
async def admin_create_promo(data: PromoIn):
    d = data.model_dump()
    d["code"] = d["code"].strip().upper()
    if d["type"] not in ("percent", "amount") or (d["type"] == "percent" and d["value"] > 100):
        raise HTTPException(400, "Valeur de réduction invalide")
    d["created_at"] = now_iso()
    await db.promos.update_one({"code": d["code"]}, {"$set": d}, upsert=True)
    return d


@admin.delete("/promos/{code}")
async def admin_delete_promo(code: str):
    await db.promos.delete_one({"code": code.upper()})
    return {"ok": True}


IMAGE_TYPES = {"image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/heic": "heic", "image/heif": "heif", "image/gif": "gif"}


def to_jpeg(raw: bytes, max_side: int = 1800, quality: int = 85) -> bytes:
    img = Image.open(io.BytesIO(raw))
    img = ImageOps.exif_transpose(img).convert("RGB")
    img.thumbnail((max_side, max_side))
    out = io.BytesIO()
    img.save(out, "JPEG", quality=quality, optimize=True)
    return out.getvalue()


@admin.post("/upload")
async def admin_upload(file: UploadFile = File(...), user=Depends(require_admin)):
    ctype = (file.content_type or "").lower()
    if ctype not in IMAGE_TYPES:
        raise HTTPException(400, "Format non supporté (JPG, PNG, WEBP, HEIC)")
    data = await file.read()
    if len(data) > 15 * 1024 * 1024:
        raise HTTPException(400, "Image trop lourde (15 Mo max)")
    try:
        data = await run_in_threadpool(to_jpeg, data)
    except Exception:
        raise HTTPException(400, "Fichier image illisible")
    ctype = "image/jpeg"
    path = f"{APP_NAME}/products/{new_id('img')}.jpg"
    try:
        res = await run_in_threadpool(put_object, path, data, ctype)
    except Exception as e:
        logger.error(f"Upload failed: {e}")
        raise HTTPException(502, "Échec de l'envoi de la photo, réessayez")
    await db.files.insert_one({"id": new_id("file"), "storage_path": res["path"], "original_filename": file.filename, "content_type": ctype,
                               "size": res.get("size", len(data)), "is_deleted": False, "uploaded_by": user["user_id"], "created_at": now_iso()})
    base = (os.environ.get("PUBLIC_BASE_URL") or "").rstrip("/")  # ex : http://localhost:8001 en local ; vide si front et API partagent le même domaine
    return {"url": f"{base}/api/files/{res['path']}", "path": res["path"]}


@admin.get("/emails")
async def admin_emails():
    logs = await db.email_logs.find({}, {"_id": 0}).sort("at", -1).to_list(50)
    return {"provider": EMAIL_PROVIDER, "from": f"{EMAIL_FROM_NAME} <{EMAIL_FROM}>", "admin_notify": os.environ.get("ADMIN_NOTIFY_EMAIL", ""),
            "brevo_key_set": bool(os.environ.get("BREVO_API_KEY")), "logs": logs}


@admin.post("/emails/test")
async def admin_email_test(user=Depends(require_admin)):
    to = os.environ.get("ADMIN_NOTIFY_EMAIL") or user["email"]
    try:
        await send_email(to=to, subject="Aurora — E-mail de test",
                         html=email_layout("E-mail de test", "<p>Si vous lisez ce message, l'envoi des e-mails fonctionne.</p>"))
    except Exception as e:
        await db.email_logs.insert_one({"to": to, "subject": "Test", "status": "failed", "error": str(e)[:300], "at": now_iso()})
        return {"ok": False, "to": to, "provider": EMAIL_PROVIDER, "error": str(e)[:500]}
    await db.email_logs.insert_one({"to": to, "subject": "Test", "status": "sent", "at": now_iso()})
    return {"ok": True, "to": to, "provider": EMAIL_PROVIDER}


# ---------- Rapatriement des photos hébergées sur des sites externes (Nike, Adidas...) ----------
PHOTO_JOB = {"_id": "photo_import"}
DB_SIZE_LIMIT = int(os.environ.get("PHOTO_IMPORT_DB_LIMIT_MB", "440")) * 1024 * 1024  # MongoDB Atlas gratuit : 512 Mo


async def external_photo_urls():
    urls = set()
    async for p in db.products.find({}, {"_id": 0, "images": 1}):
        urls.update(u for u in (p.get("images") or []) if u.startswith("http") and "/api/files/" not in u)
    return sorted(urls)


async def db_size():
    try:
        st = await db.command("dbstats")
        return int(max(st.get("storageSize", 0), st.get("dataSize", 0)) + st.get("indexSize", 0))
    except Exception:
        return 0


async def import_external_photos():
    urls = await external_photo_urls()
    await db.jobs.replace_one(PHOTO_JOB, {"status": "running", "total": len(urls), "done": 0, "failed": 0, "bytes": 0, "errors": [],
                                          "started_at": now_iso(), "updated_at": now_iso()}, upsert=True)
    base = (os.environ.get("PUBLIC_BASE_URL") or "").rstrip("/")
    status = "done"
    headers = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36",
               "Accept": "image/avif,image/webp,image/jpeg,image/png,image/*;q=0.8"}
    try:
        async with httpx.AsyncClient(timeout=40, follow_redirects=True, headers=headers) as c:
            for i, url in enumerate(urls):
                if i % 25 == 0 and await db_size() > DB_SIZE_LIMIT:
                    status = "stopped_quota"
                    break
                try:
                    if not url.startswith("https://"):
                        raise ValueError("lien non https")
                    known = await db.files.find_one({"source_url": url, "is_deleted": False}, {"_id": 0, "storage_path": 1})
                    if known:
                        path, size = known["storage_path"], 0
                    else:
                        r = await c.get(url)
                        r.raise_for_status()
                        if len(r.content) > 20 * 1024 * 1024:
                            raise ValueError("image trop lourde")
                        data = await run_in_threadpool(to_jpeg, r.content, 1200, 82)
                        path = f"{APP_NAME}/products/{new_id('img')}.jpg"
                        await run_in_threadpool(put_object, path, data, "image/jpeg")
                        size = len(data)
                        await db.files.insert_one({"id": new_id("file"), "storage_path": path, "original_filename": url.rsplit("/", 1)[-1][:120],
                                                   "content_type": "image/jpeg", "size": size, "is_deleted": False, "uploaded_by": "photo_import",
                                                   "source_url": url, "created_at": now_iso()})
                    await db.products.update_many({"images": url}, {"$set": {"images.$[x]": f"{base}/api/files/{path}"}}, array_filters=[{"x": url}])
                    await db.jobs.update_one(PHOTO_JOB, {"$inc": {"done": 1, "bytes": size}, "$set": {"updated_at": now_iso()}})
                except Exception as e:
                    await db.jobs.update_one(PHOTO_JOB, {"$inc": {"failed": 1}, "$set": {"updated_at": now_iso()},
                                                         "$push": {"errors": {"$each": [f"{url[:120]} — {str(e)[:120]}"], "$slice": -30}}})
    except Exception as e:
        logger.error(f"Import photos interrompu : {e}")
        status = "error"
    await db.jobs.update_one(PHOTO_JOB, {"$set": {"status": status, "finished_at": now_iso(), "updated_at": now_iso()}})


async def photo_job_state():
    job = await db.jobs.find_one(PHOTO_JOB) or {}
    job.pop("_id", None)
    # Une tâche « running » sans nouvelle depuis 3 min a été interrompue (redémarrage du serveur)
    if job.get("status") == "running" and job.get("updated_at", "") < (now() - timedelta(minutes=3)).isoformat():
        job["status"] = "interrupted"
    job["remaining"] = len(await external_photo_urls())
    job["db_size_mb"] = round(await db_size() / 1024 / 1024, 1)
    return job


@admin.get("/photos/import")
async def admin_photo_import_status():
    return await photo_job_state()


@admin.post("/photos/import")
async def admin_photo_import_start():
    if (await photo_job_state()).get("status") == "running":
        raise HTTPException(409, "Import déjà en cours")
    await db.jobs.update_one(PHOTO_JOB, {"$set": {"status": "running", "updated_at": now_iso()}}, upsert=True)
    bg(import_external_photos())
    return {"ok": True}


@admin.get("/messages")
async def admin_messages():
    return await db.contact_messages.find({}, {"_id": 0}).sort("created_at", -1).to_list(200)


# ---------------- Startup ----------------
async def seed():
    await db.users.create_index("email", unique=True)
    await db.users.create_index("user_id", unique=True)
    await db.products.create_index("id", unique=True)
    await db.products.create_index("slug", unique=True)
    await db.orders.create_index("id", unique=True)
    await db.password_reset_tokens.create_index("expires_at", expireAfterSeconds=0)
    await db.login_attempts.create_index("identifier")
    accounts = [(os.environ["ADMIN_EMAIL"].strip().lower(), os.environ["ADMIN_PASSWORD"].strip(), "Admin Aurora", "admin", "none", None)]
    if os.environ.get("SEED_DEMO_ACCOUNTS", "false").lower() == "true":  # comptes de test : à NE PAS activer en production
        accounts += [
            ("client@gstore.fr", "Client123!", "Camille Martin", "customer", "none", None),
            ("pro@gstore.fr", "Pro123!", "Karim Benali", "customer", "approved",
             {"company": "Sport Avenue SARL", "siret": "81234567800021", "vat_number": "FR12812345678", "activity": "Boutique de sport", "phone": "0601020304"}),
        ]
    for email, pw, name, role, ps, company in accounts:
        ex = await db.users.find_one({"email": email})
        if not ex:
            await db.users.insert_one({"user_id": new_id("user"), "email": email, "name": name, "password_hash": hash_password(pw), "role": role,
                                       "pro_status": ps, "company": company, "addresses": [], "phone": "", "created_at": now_iso(), "pro_requested_at": now_iso() if company else None})
        elif not verify_password(pw, ex.get("password_hash", "")):
            await db.users.update_one({"email": email}, {"$set": {"password_hash": hash_password(pw)}})
    await db.users.delete_one({"email": "admin@gstore.fr", "role": "admin"})
    # Catalogue de démo uniquement si la base ne contient AUCUN produit : les produits existants ne sont jamais modifiés
    if os.environ.get("SEED_DEMO_PRODUCTS", "true").lower() == "true" and await db.products.count_documents({}) == 0:
        await db.products.insert_many(build_products(now_iso()))
        await db.promos.insert_many([
            {"code": "BIENVENUE10", "type": "percent", "value": 10, "expires_at": "2027-12-31", "min_amount": 0, "audience": "b2c", "active": True, "created_at": now_iso()},
            {"code": "PRO50", "type": "amount", "value": 50, "expires_at": "2027-12-31", "min_amount": 500, "audience": "b2b", "active": True, "created_at": now_iso()},
        ])


def check_production_config():
    """En production (COOKIE_SECURE=true), refuse de démarrer avec des secrets faibles ou d'exemple."""
    if not IS_PRODUCTION:
        return
    problems = []
    if len(os.environ.get("JWT_SECRET", "")) < 32 or os.environ.get("JWT_SECRET") == "changez-moi":
        problems.append("JWT_SECRET doit faire au moins 32 caractères (valeur aléatoire)")
    if len(os.environ.get("ADMIN_PASSWORD", "").strip()) < 10 or os.environ.get("ADMIN_PASSWORD", "").strip() == "ChangezMoi123!":
        problems.append("ADMIN_PASSWORD trop faible (10 caractères minimum, différent de l'exemple)")
    if not STRIPE_WEBHOOK_SECRET and stripe.api_key:
        logger.warning("STRIPE_WEBHOOK_SECRET absent : les paiements seront confirmés au retour du client, mais le webhook est refusé")
    if os.environ.get("SEED_DEMO_ACCOUNTS", "false").lower() == "true":
        problems.append("SEED_DEMO_ACCOUNTS doit être false en production")
    if problems:
        raise RuntimeError("Configuration de production invalide : " + " ; ".join(problems))


GSI = "https://accounts.google.com/gsi/"
CSP = "; ".join([
    "default-src 'self'",
    f"script-src 'self' {GSI}client",
    f"style-src 'self' 'unsafe-inline' https://fonts.googleapis.com {GSI}style",
    "font-src 'self' data: https://fonts.gstatic.com",
    "img-src 'self' data: blob: https:",
    f"connect-src 'self' {GSI}",
    f"frame-src {GSI}",
    "frame-ancestors 'none'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
])


@app.middleware("http")
async def security_headers(request: Request, call_next):
    resp = await call_next(request)
    h = resp.headers
    h.setdefault("X-Content-Type-Options", "nosniff")
    h.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
    h.setdefault("X-Frame-Options", "DENY")
    h.setdefault("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=()")
    h.setdefault("Cross-Origin-Opener-Policy", "same-origin-allow-popups")
    h.setdefault("Content-Security-Policy", CSP)
    if IS_PRODUCTION:
        h.setdefault("Strict-Transport-Security", "max-age=31536000; includeSubDomains")
    return resp


@app.on_event("startup")
async def startup():
    check_production_config()
    await seed()
    try:
        await run_in_threadpool(init_storage)
    except Exception as e:
        logger.error(f"Storage init failed: {e}")
    await cleanup_stale_orders()


@app.on_event("shutdown")
async def shutdown():
    client.close()


app.include_router(api)
app.include_router(admin)
app.add_middleware(CORSMiddleware, allow_credentials=True, allow_origins=ALLOWED_ORIGINS, allow_methods=["*"], allow_headers=["*"])

# Site React compilé servi par l'API (déploiement en un seul service, ex. Render) ; absent en développement
FRONTEND_DIR = Path(os.environ.get("FRONTEND_DIR") or Path(__file__).parent / "static").resolve()
if (FRONTEND_DIR / "index.html").is_file():
    @app.get("/{path:path}", include_in_schema=False)
    async def frontend(path: str):
        if path == "api" or path.startswith("api/"):
            raise HTTPException(404, "Not Found")
        file = (FRONTEND_DIR / path).resolve()
        if path and FRONTEND_DIR in file.parents and file.is_file():
            return FileResponse(file)
        return FileResponse(FRONTEND_DIR / "index.html", headers={"Cache-Control": "no-cache"})
