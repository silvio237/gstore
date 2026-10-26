"""g_store e-commerce API regression tests (catalogue, cart, checkout, auth, account, pro, admin)."""
import os
import uuid
import pytest
import requests

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL").rstrip("/")
API = f"{BASE_URL}/api"


def login(email, pw):
    s = requests.Session()
    r = s.post(f"{API}/auth/login", json={"email": email, "password": pw})
    if r.status_code != 200:
        pytest.skip(f"login failed for {email}: {r.status_code} {r.text}")
    return s


@pytest.fixture(scope="module")
def admin():
    return login(os.environ["ADMIN_EMAIL"], os.environ["ADMIN_PASSWORD"])


@pytest.fixture(scope="module")
def client_s():
    return login("client@gstore.fr", "Client123!")


@pytest.fixture(scope="module")
def pro():
    return login("pro@gstore.fr", "Pro123!")


def find_variant(min_stock=1, pro_only=False, sess=None, max_stock=None):
    sess = sess or requests
    items = sess.get(f"{API}/products", params={"limite": 48}).json()["items"]
    items += sess.get(f"{API}/products", params={"limite": 48, "page": 2}).json()["items"]
    for it in items:
        if bool(it["pro_only"]) != pro_only:
            continue
        p = sess.get(f"{API}/products/{it['slug']}").json()
        for v in p["variants"]:
            if v["stock"] >= min_stock and (max_stock is None or v["stock"] <= max_stock):
                return p, v
    pytest.skip("no suitable variant")


ADDR = {"line1": "1 rue de Test", "postal_code": "75001", "city": "Paris", "country": "France"}


# --- Catalogue ---
class TestCatalog:
    def test_categories(self):
        r = requests.get(f"{API}/categories")
        assert r.status_code == 200
        slugs = [c["slug"] for c in r.json()]
        assert "lots-palettes" in slugs and len(slugs) == 7
        assert all(c["count"] > 0 for c in r.json())

    def test_products_list_and_filters(self):
        r = requests.get(f"{API}/products", params={"categorie": "sneakers"})
        d = r.json()
        assert r.status_code == 200 and d["total"] > 0
        assert all(p["category"] == "sneakers" for p in d["items"])
        assert d["price_mode"] == "TTC"
        r = requests.get(f"{API}/products", params={"marque": "Nike"}).json()
        assert all(p["brand"] == "Nike" for p in r["items"])
        r = requests.get(f"{API}/products", params={"prix_min": 50, "prix_max": 90}).json()
        assert all(50 <= p["price"] <= 90 for p in r["items"] if p["price"] is not None)
        r = requests.get(f"{API}/products", params={"tri": "prix_asc", "limite": 48}).json()
        prices = [p["price"] or 0 for p in r["items"]]
        assert prices == sorted(prices)
        r = requests.get(f"{API}/products", params={"nouveautes": "true"}).json()
        assert all(p["is_new"] for p in r["items"])
        r = requests.get(f"{API}/products", params={"q": "maillot"}).json()
        assert r["total"] > 0

    def test_pagination(self):
        d = requests.get(f"{API}/products", params={"limite": 12, "page": 1}).json()
        assert d["total"] == 36 and d["pages"] == 3 and len(d["items"]) == 12
        d3 = requests.get(f"{API}/products", params={"limite": 12, "page": 3}).json()
        assert len(d3["items"]) == 12

    def test_product_detail_promo_lowest30(self):
        d = requests.get(f"{API}/products", params={"badge": "promo"}).json()
        assert d["total"] > 0
        p = requests.get(f"{API}/products/{d['items'][0]['slug']}").json()
        assert p["compare_at"] and p["compare_at"] > p["price"]
        assert p["lowest_30d"] is not None
        assert "variants" in p and "tiers" not in p  # B2C must not see tiers

    def test_lot_pro_only_guest(self):
        d = requests.get(f"{API}/products", params={"categorie": "lots-palettes"}).json()
        assert d["total"] > 0
        assert all(p["price"] is None and p["pro_only"] for p in d["items"])

    def test_product_404(self):
        assert requests.get(f"{API}/products/nope-xyz").status_code == 404


# --- Cart ---
class TestCart:
    def test_cart_quote_promo_b2c(self):
        p, v = find_variant(2)
        r = requests.post(f"{API}/cart/quote", json={"items": [{"product_id": p["id"], "variant_id": v["id"], "qty": 1}], "promo_code": "BIENVENUE10"})
        d = r.json()
        assert r.status_code == 200 and d["promo_code"] == "BIENVENUE10"
        assert abs(d["discount"] - round(d["subtotal"] * 0.1, 2)) < 0.02
        assert abs(d["total"] - (d["subtotal"] - d["discount"] + d["shipping"])) < 0.02
        assert abs(d["vat"] - round(d["total"] - d["total"] / 1.2, 2)) < 0.02

    def test_invalid_promo(self):
        p, v = find_variant(1)
        d = requests.post(f"{API}/cart/quote", json={"items": [{"product_id": p["id"], "variant_id": v["id"], "qty": 1}], "promo_code": "FAUX"}).json()
        assert d["promo_error"] == "Code promo invalide" and d["discount"] == 0

    def test_free_shipping_over_80(self):
        p, v = find_variant(2)
        d = requests.post(f"{API}/cart/quote", json={"items": [{"product_id": p["id"], "variant_id": v["id"], "qty": 2}]}).json()
        if d["subtotal"] >= 80:
            assert d["shipping"] == 0

    def test_stock_exceeded(self):
        p, v = find_variant(1)
        d = requests.post(f"{API}/cart/quote", json={"items": [{"product_id": p["id"], "variant_id": v["id"], "qty": v["stock"] + 1}]}).json()
        assert any("stock insuffisant" in e for e in d["errors"])
        r = requests.post(f"{API}/checkout", json={"items": [{"product_id": p["id"], "variant_id": v["id"], "qty": v["stock"] + 1}], "email": "delivered@resend.dev",
                                                   "name": "TEST Guest", "address": ADDR, "origin_url": BASE_URL})
        assert r.status_code in (400, 409)

    def test_guest_cannot_buy_lot(self):
        p, v = find_variant(1, pro_only=True)
        d = requests.post(f"{API}/cart/quote", json={"items": [{"product_id": p["id"], "variant_id": v["id"], "qty": 1}]}).json()
        assert d["errors"] and not d["lines"]


# --- Checkout ---
class TestCheckout:
    def test_guest_card_checkout_stripe_and_cancel(self):
        p, v = find_variant(2)
        before = v["stock"]
        r = requests.post(f"{API}/checkout", json={"items": [{"product_id": p["id"], "variant_id": v["id"], "qty": 1}], "email": "delivered@resend.dev",
                                                   "name": "TEST Guest", "address": ADDR, "origin_url": BASE_URL, "payment_method": "card"})
        assert r.status_code == 200, r.text
        d = r.json()
        assert d["checkout_url"].startswith("https://checkout.stripe.com")
        p2 = requests.get(f"{API}/products/{p['slug']}").json()
        assert next(x for x in p2["variants"] if x["id"] == v["id"])["stock"] == before - 1  # reserved
        st = requests.get(f"{API}/payments/status/{d['session_id']}").json()
        assert st["payment_status"] != "paid"
        requests.post(f"{API}/payments/cancel/{d['order_id']}")
        p3 = requests.get(f"{API}/products/{p['slug']}").json()
        assert next(x for x in p3["variants"] if x["id"] == v["id"])["stock"] == before  # released
        assert requests.get(f"{API}/orders/public/{d['order_id']}").json()["status"] == "cancelled"

    def test_guest_transfer_refused(self):
        p, v = find_variant(1)
        r = requests.post(f"{API}/checkout", json={"items": [{"product_id": p["id"], "variant_id": v["id"], "qty": 1}], "email": "delivered@resend.dev",
                                                   "name": "TEST Guest", "address": ADDR, "origin_url": BASE_URL, "payment_method": "transfer"})
        assert r.status_code == 400

    def test_incomplete_address(self):
        p, v = find_variant(1)
        r = requests.post(f"{API}/checkout", json={"items": [{"product_id": p["id"], "variant_id": v["id"], "qty": 1}], "email": "delivered@resend.dev",
                                                   "name": "TEST Guest", "address": {}, "origin_url": BASE_URL})
        assert r.status_code == 400


# --- Auth ---
class TestAuth:
    def test_register_b2c_and_pro(self):
        s = requests.Session()
        em = f"test_{uuid.uuid4().hex[:6]}@example.com"
        r = s.post(f"{API}/auth/register", json={"name": "TEST User", "email": em, "password": "Test123!"})
        assert r.status_code == 200 and r.json()["pro_status"] == "none" and "password_hash" not in r.json()
        assert s.get(f"{API}/auth/me").json()["email"] == em
        assert s.post(f"{API}/auth/register", json={"name": "TEST User", "email": em, "password": "Test123!"}).status_code == 400
        s.post(f"{API}/auth/logout")
        assert s.get(f"{API}/auth/me").status_code == 401
        s2 = requests.Session()
        r = s2.post(f"{API}/auth/register", json={"name": "TEST Pro", "email": f"testpro_{uuid.uuid4().hex[:6]}@example.com", "password": "Test123!",
                                                  "pro": {"company": "TEST SARL", "siret": "12345678900011"}})
        assert r.status_code == 200 and r.json()["pro_status"] == "pending"
        # pending pro still sees TTC
        assert s2.get(f"{API}/products").json()["price_mode"] == "TTC"

    def test_login_cookies_and_bad_password(self):
        r = requests.post(f"{API}/auth/login", json={"email": "client@gstore.fr", "password": "Client123!"})
        assert r.status_code == 200
        sc = r.headers.get("set-cookie", "").lower()
        assert "access_token" in sc and "httponly" in sc
        em = f"nouser_{uuid.uuid4().hex[:6]}@example.com"
        codes = [requests.post(f"{API}/auth/login", json={"email": em, "password": "x"}).status_code for _ in range(6)]
        assert codes[0] == 401 and codes[-1] == 429


# --- Pro (B2B) ---
class TestPro:
    def test_pro_prices_ht_and_min_qty(self, pro):
        d = pro.get(f"{API}/products").json()
        assert d["price_mode"] == "HT"
        p, v = find_variant(1, sess=pro)
        assert "tiers" in p and p["min_qty_pro"] >= 1
        q = pro.post(f"{API}/cart/quote", json={"items": [{"product_id": p["id"], "variant_id": v["id"], "qty": 1}]}).json()
        assert q["mode"] == "b2b"
        if p["min_qty_pro"] > 1:
            assert any("quantité minimale" in e for e in q["errors"])
        assert {o["id"] for o in q["shipping_options"]} == {"carton", "palette"}
        assert abs(q["vat"] - round(q["total_ht"] * 0.2, 2)) < 0.02

    def test_pro_transfer_order_pending(self, pro):
        p, v = find_variant(10, sess=pro)
        qty = max(p["min_qty_pro"], 1)
        r = pro.post(f"{API}/checkout", json={"items": [{"product_id": p["id"], "variant_id": v["id"], "qty": qty}], "email": "pro@gstore.fr",
                                              "name": "TEST Pro", "address": ADDR, "origin_url": BASE_URL, "payment_method": "transfer", "shipping_method": "carton"})
        assert r.status_code == 200, r.text
        oid = r.json()["order_id"]
        o = pro.get(f"{API}/account/orders/{oid}").json()
        assert o["status"] == "pending_payment" and o["customer_type"] == "b2b" and o["price_mode"] == "HT"
        pytest.pro_order_id = oid

    def test_pro_quote(self, pro, client_s):
        p, _ = find_variant(1, pro_only=True, sess=pro)
        r = pro.post(f"{API}/quotes", json={"items": [{"product_id": p["id"], "qty": 3}], "message": "TEST devis"})
        assert r.status_code == 200
        qid = r.json()["id"]
        assert any(q["id"] == qid for q in pro.get(f"{API}/account/quotes").json())
        assert client_s.post(f"{API}/quotes", json={"items": [{"product_id": p["id"], "qty": 3}]}).status_code == 403
        pytest.quote_id = qid


# --- Admin ---
class TestAdmin:
    def test_admin_403_for_non_admin(self, client_s):
        for ep in ("stats", "products", "orders", "pros", "quotes", "returns", "promos", "messages"):
            assert client_s.get(f"{API}/admin/{ep}").status_code == 403
        assert requests.get(f"{API}/admin/stats").status_code == 401

    def test_stats(self, admin):
        d = admin.get(f"{API}/admin/stats").json()
        for k in ("revenue_total", "orders_count", "pros_pending", "low_stock", "recent_orders"):
            assert k in d

    def test_product_crud(self, admin):
        payload = {"name": "TEST Produit", "brand": "Nike", "category": "accessoires", "price_ttc": 19.99, "pro_price_ht": 8.0,
                   "tiers": [{"min_qty": 10, "price_ht": 7}], "min_qty_pro": 5, "variants": [{"size": "Unique", "color": "Noir", "stock": 5}]}
        r = admin.post(f"{API}/admin/products", json=payload)
        assert r.status_code == 200
        pid, slug = r.json()["id"], r.json()["slug"]
        assert requests.get(f"{API}/products/{slug}").json()["price"] == 19.99
        payload["price_ttc"] = 24.99
        assert admin.put(f"{API}/admin/products/{pid}", json=payload).json()["price_ttc"] == 24.99
        assert requests.get(f"{API}/products/{slug}").json()["price"] == 24.99
        admin.delete(f"{API}/admin/products/{pid}")
        assert requests.get(f"{API}/products/{slug}").status_code == 404

    def test_order_status_flow_and_return(self, admin, client_s):
        p, v = find_variant(2, sess=client_s)
        r = client_s.post(f"{API}/checkout", json={"items": [{"product_id": p["id"], "variant_id": v["id"], "qty": 1}], "email": "client@gstore.fr",
                                                   "name": "TEST Client", "address": ADDR, "origin_url": BASE_URL})
        assert r.status_code == 200
        oid = r.json()["order_id"]
        # return before delivery refused
        assert client_s.post(f"{API}/account/returns", json={"order_id": oid, "items": [{"variant_id": v["id"], "qty": 1}], "reason": "Taille"}).status_code == 400
        for st in ("paid", "preparing"):
            assert admin.put(f"{API}/admin/orders/{oid}", json={"status": st}).json()["status"] == st
        o = admin.put(f"{API}/admin/orders/{oid}", json={"status": "shipped", "tracking_number": "TRK123", "carrier": "Colissimo"}).json()
        assert o["status"] == "shipped" and o["tracking_number"] == "TRK123"
        assert admin.put(f"{API}/admin/orders/{oid}", json={"status": "delivered"}).json()["status"] == "delivered"
        co = client_s.get(f"{API}/account/orders/{oid}").json()
        assert co["status"] == "delivered" and co["tracking_number"] == "TRK123"
        r = client_s.post(f"{API}/account/returns", json={"order_id": oid, "items": [{"variant_id": v["id"], "qty": 1}], "reason": "TEST taille"})
        assert r.status_code == 200
        rid = r.json()["id"]
        assert any(x["id"] == rid for x in client_s.get(f"{API}/account/returns").json())
        assert any(x["id"] == rid for x in admin.get(f"{API}/admin/returns").json())
        assert admin.put(f"{API}/admin/returns/{rid}", json={"status": "accepted", "admin_note": "ok"}).json()["status"] == "accepted"

    def test_pro_decision(self, admin):
        s = requests.Session()
        r = s.post(f"{API}/auth/register", json={"name": "TEST Pro2", "email": f"testpro2_{uuid.uuid4().hex[:6]}@example.com", "password": "Test123!",
                                                 "pro": {"company": "TEST2 SARL", "siret": "12345678900022"}})
        uid = r.json()["user_id"]
        assert any(u["user_id"] == uid for u in admin.get(f"{API}/admin/pros", params={"status": "pending"}).json())
        assert admin.post(f"{API}/admin/pros/{uid}/decision", json={"decision": "approve"}).json()["pro_status"] == "approved"
        assert s.get(f"{API}/products").json()["price_mode"] == "HT"

    def test_quote_reply(self, admin, pro):
        qid = getattr(pytest, "quote_id", None)
        if not qid:
            pytest.skip("no quote")
        r = admin.put(f"{API}/admin/quotes/{qid}", json={"status": "answered", "proposed_amount_ht": 300, "admin_reply": "TEST offre"})
        assert r.status_code == 200 and r.json()["status"] == "answered"
        assert next(q for q in pro.get(f"{API}/account/quotes").json() if q["id"] == qid)["proposed_amount_ht"] == 300

    def test_promo_crud(self, admin):
        r = admin.post(f"{API}/admin/promos", json={"code": "test_promo5", "type": "percent", "value": 5})
        assert r.status_code == 200 and r.json()["code"] == "TEST_PROMO5"
        assert any(p["code"] == "TEST_PROMO5" for p in admin.get(f"{API}/admin/promos").json())
        admin.delete(f"{API}/admin/promos/TEST_PROMO5")
        assert not any(p["code"] == "TEST_PROMO5" for p in admin.get(f"{API}/admin/promos").json())

    def test_contact_message(self, admin):
        assert requests.post(f"{API}/contact", json={"name": "TEST", "email": "delivered@resend.dev", "subject": "x", "message": "TEST message"}).status_code == 200
        assert any(m["message"] == "TEST message" for m in admin.get(f"{API}/admin/messages").json())

    def test_cancel_pro_transfer_order(self, admin):
        oid = getattr(pytest, "pro_order_id", None)
        if oid:
            assert admin.put(f"{API}/admin/orders/{oid}", json={"status": "cancelled"}).json()["status"] == "cancelled"
