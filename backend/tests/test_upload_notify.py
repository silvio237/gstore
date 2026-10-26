# Iteration 3: new admin account, admin photo upload (object storage), file serving, admin email notifications
import io
import os
import time
import pytest
import requests
from PIL import Image
from pymongo import MongoClient

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL").rstrip("/")
API = f"{BASE_URL}/api"
ADMIN = {"email": os.environ["ADMIN_EMAIL"], "password": os.environ["ADMIN_PASSWORD"]}


def _env(key):
    for line in open(os.path.join(os.path.dirname(__file__), "..", ".env")):
        if line.startswith(key + "="):
            return line.split("=", 1)[1].strip().strip('"')


def jpg_bytes(color=(200, 30, 30)):
    b = io.BytesIO()
    Image.new("RGB", (64, 64), color).save(b, "JPEG")
    return b.getvalue()


def login(creds):
    s = requests.Session()
    r = s.post(f"{API}/auth/login", json=creds)
    if r.status_code != 200:
        pytest.skip(f"login failed {creds['email']}: {r.status_code} {r.text}")
    return s


@pytest.fixture(scope="module")
def admin():
    return login(ADMIN)


@pytest.fixture(scope="module")
def client_s():
    return login({"email": "client@gstore.fr", "password": "Client123!"})


@pytest.fixture(scope="module")
def mdb():
    return MongoClient(_env("MONGO_URL"))[_env("DB_NAME")]


# --- New admin account ---
class TestAdminAccount:
    def test_new_admin_login(self):
        r = requests.post(f"{API}/auth/login", json=ADMIN)
        assert r.status_code == 200, r.text
        assert r.json()["role"] == "admin" and r.json()["email"] == ADMIN["email"]

    def test_old_admin_removed(self):
        r = requests.post(f"{API}/auth/login", json={"email": "admin@gstore.fr", "password": "Admin123!"})
        assert r.status_code == 401

    def test_admin_hash_bcrypt(self, mdb):
        u = mdb.users.find_one({"email": ADMIN["email"]})
        assert u["password_hash"].startswith("$2b$")
        assert mdb.users.count_documents({"email": "admin@gstore.fr"}) == 0

    def test_client_pro_logins(self):
        for c in ({"email": "client@gstore.fr", "password": "Client123!"}, {"email": "pro@gstore.fr", "password": "Pro123!"}):
            assert requests.post(f"{API}/auth/login", json=c).status_code == 200


# --- Upload + file serving ---
class TestUpload:
    def test_upload_requires_auth(self, client_s):
        files = {"file": ("a.jpg", jpg_bytes(), "image/jpeg")}
        assert requests.post(f"{API}/admin/upload", files=files).status_code == 401
        files = {"file": ("a.jpg", jpg_bytes(), "image/jpeg")}
        assert client_s.post(f"{API}/admin/upload", files=files).status_code == 403

    def test_upload_rejects_non_image(self, admin):
        r = admin.post(f"{API}/admin/upload", files={"file": ("a.txt", b"hello", "text/plain")})
        assert r.status_code == 400
        r = admin.post(f"{API}/admin/upload", files={"file": ("a.svg", b"<svg/>", "image/svg+xml")})
        assert r.status_code == 400

    def test_upload_and_serve(self, admin):
        data = jpg_bytes()
        r = admin.post(f"{API}/admin/upload", files={"file": ("TEST_photo.jpg", data, "image/jpeg")})
        assert r.status_code == 200, r.text
        d = r.json()
        assert d["url"].startswith("/api/files/gstore/products/") and d["url"].endswith(".jpg")
        g = requests.get(f"{BASE_URL}{d['url']}")
        assert g.status_code == 200
        assert g.headers["content-type"].startswith("image/jpeg")
        # server re-encodes to JPEG (resize/EXIF transpose) -> verify it is a valid JPEG, not byte-equal
        assert g.content[:2] == b"\xff\xd8" and len(g.content) > 100
        pytest.uploaded_url = d["url"]

    def test_upload_png(self, admin):
        b = io.BytesIO()
        Image.new("RGB", (32, 32), (0, 0, 255)).save(b, "PNG")
        r = admin.post(f"{API}/admin/upload", files={"file": ("TEST.png", b.getvalue(), "image/png")})
        assert r.status_code == 200 and r.json()["url"].endswith(".jpg")  # PNG converted to JPEG

    def test_unknown_file_404(self):
        assert requests.get(f"{API}/files/gstore/products/nope_123.jpg").status_code == 404

    def test_product_with_uploaded_image(self, admin):
        url = getattr(pytest, "uploaded_url", None)
        if not url:
            pytest.skip("no upload")
        payload = {"name": "TEST Produit Photo", "brand": "Nike", "category": "accessoires", "price_ttc": 19.99, "pro_price_ht": 8.0,
                   "images": [url, "https://images.unsplash.com/photo-1542291026-7eec264c27ff"], "min_qty_pro": 1,
                   "variants": [{"size": "Unique", "color": "Noir", "stock": 5}]}
        r = admin.post(f"{API}/admin/products", json=payload)
        assert r.status_code == 200, r.text
        pid, slug = r.json()["id"], r.json()["slug"]
        try:
            p = requests.get(f"{API}/products/{slug}").json()
            assert p["images"][0] == url
        finally:
            admin.delete(f"{API}/admin/products/{pid}")


# --- Admin notification on ONE real order (pro transfer), customer email delivered@resend.dev ---
class TestAdminNotify:
    def test_transfer_order_notifies_admin(self, mdb):
        pro = login({"email": "pro@gstore.fr", "password": "Pro123!"})
        items = pro.get(f"{API}/products", params={"limite": 48}).json()["items"]
        chosen = None
        for it in items:
            if it["pro_only"]:
                continue
            p = pro.get(f"{API}/products/{it['slug']}").json()
            v = next((v for v in p["variants"] if v["stock"] >= 10), None)
            if v:
                chosen = (p, v)
                break
        if not chosen:
            pytest.skip("no variant")
        p, v = chosen
        r = pro.post(f"{API}/checkout", json={"items": [{"product_id": p["id"], "variant_id": v["id"], "qty": max(p["min_qty_pro"], 1)}],
                                              "email": "delivered@resend.dev", "name": "TEST Pro Notify",
                                              "address": {"line1": "1 rue de Test", "postal_code": "75001", "city": "Paris", "country": "France"},
                                              "origin_url": BASE_URL, "payment_method": "transfer", "shipping_method": "carton"})
        assert r.status_code == 200, r.text
        oid = r.json()["order_id"]
        number = mdb.orders.find_one({"id": oid})["number"]
        logs = []
        for _ in range(20):
            time.sleep(1)
            logs = list(mdb.email_logs.find({"subject": {"$regex": number}}, {"_id": 0}))
            if len(logs) >= 2:
                break
        print(logs)
        adm = [l for l in logs if l["to"] == ADMIN["email"]]
        cust = [l for l in logs if l["to"] == "delivered@resend.dev"]
        assert adm and adm[0]["subject"].startswith("g_store admin —") and adm[0]["status"] == "sent", logs
        assert cust and cust[0]["status"] == "sent", logs
        # cleanup: cancel order to release stock
        a = login(ADMIN)
        assert a.put(f"{API}/admin/orders/{oid}", json={"status": "cancelled"}).json()["status"] == "cancelled"
