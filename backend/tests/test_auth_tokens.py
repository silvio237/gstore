# Auth token fallback (Bearer / body refresh) tests — iOS iframe cookie-less scenario
import os
import pytest
import requests

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL").rstrip("/")
ADMIN = {"email": os.environ["ADMIN_EMAIL"], "password": os.environ["ADMIN_PASSWORD"]}
CLIENT = {"email": "client@gstore.fr", "password": "Client123!"}
PRO = {"email": "pro@gstore.fr", "password": "Pro123!"}


def login(creds):
    # Fresh session each time, cookies never reused
    r = requests.post(f"{BASE_URL}/api/auth/login", json=creds)
    assert r.status_code == 200, r.text
    return r


@pytest.fixture(scope="module")
def admin_tokens():
    d = login(ADMIN).json()
    return d


# Login response includes tokens
class TestLoginTokens:
    def test_admin_login_returns_tokens(self, admin_tokens):
        assert isinstance(admin_tokens.get("access_token"), str) and len(admin_tokens["access_token"]) > 20
        assert isinstance(admin_tokens.get("refresh_token"), str) and len(admin_tokens["refresh_token"]) > 20
        assert admin_tokens["role"] == "admin"
        assert "password_hash" not in admin_tokens and "_id" not in admin_tokens

    def test_login_sets_cookies_too(self):
        r = login(CLIENT)
        assert "access_token" in r.cookies or "access_token" in r.headers.get("set-cookie", "")
        assert "refresh_token" in r.headers.get("set-cookie", "")

    def test_register_returns_tokens(self):
        import uuid
        em = f"test_{uuid.uuid4().hex[:8]}@example.com"
        r = requests.post(f"{BASE_URL}/api/auth/register", json={"email": em, "password": "Test1234!", "name": "TEST user"})
        assert r.status_code in (200, 201), r.text
        d = r.json()
        assert d.get("access_token") and d.get("refresh_token")
        me = requests.get(f"{BASE_URL}/api/auth/me", headers={"Authorization": f"Bearer {d['access_token']}"})
        assert me.status_code == 200 and me.json()["email"] == em


# Bearer-only access (no cookies)
class TestBearerOnly:
    def test_me_bearer(self, admin_tokens):
        r = requests.get(f"{BASE_URL}/api/auth/me", headers={"Authorization": f"Bearer {admin_tokens['access_token']}"})
        assert r.status_code == 200
        assert r.json()["email"] == ADMIN["email"]

    def test_admin_stats_bearer(self, admin_tokens):
        r = requests.get(f"{BASE_URL}/api/admin/stats", headers={"Authorization": f"Bearer {admin_tokens['access_token']}"})
        assert r.status_code == 200, r.text
        assert isinstance(r.json(), dict)

    def test_admin_stats_no_auth(self):
        assert requests.get(f"{BASE_URL}/api/admin/stats").status_code == 401

    def test_admin_stats_invalid_bearer(self):
        r = requests.get(f"{BASE_URL}/api/admin/stats", headers={"Authorization": "Bearer garbage.token.x"})
        assert r.status_code == 401

    def test_refresh_token_as_bearer_rejected(self, admin_tokens):
        r = requests.get(f"{BASE_URL}/api/auth/me", headers={"Authorization": f"Bearer {admin_tokens['refresh_token']}"})
        assert r.status_code == 401

    def test_client_bearer_forbidden_admin(self):
        d = login(CLIENT).json()
        r = requests.get(f"{BASE_URL}/api/admin/stats", headers={"Authorization": f"Bearer {d['access_token']}"})
        assert r.status_code == 403

    def test_invalid_cookie_valid_bearer(self, admin_tokens):
        r = requests.get(f"{BASE_URL}/api/admin/stats", headers={"Authorization": f"Bearer {admin_tokens['access_token']}"},
                         cookies={"access_token": "stale.invalid.cookie"})
        assert r.status_code == 200


# Refresh via body
class TestRefreshBody:
    def test_refresh_body(self, admin_tokens):
        r = requests.post(f"{BASE_URL}/api/auth/refresh", json={"refresh_token": admin_tokens["refresh_token"]})
        assert r.status_code == 200, r.text
        at = r.json()["access_token"]
        me = requests.get(f"{BASE_URL}/api/auth/me", headers={"Authorization": f"Bearer {at}"})
        assert me.status_code == 200 and me.json()["role"] == "admin"

    def test_refresh_no_body(self):
        assert requests.post(f"{BASE_URL}/api/auth/refresh").status_code == 401

    def test_refresh_empty_body(self):
        assert requests.post(f"{BASE_URL}/api/auth/refresh", json={"refresh_token": ""}).status_code == 401

    def test_refresh_with_access_token_rejected(self, admin_tokens):
        r = requests.post(f"{BASE_URL}/api/auth/refresh", json={"refresh_token": admin_tokens["access_token"]})
        assert r.status_code == 401

    def test_pro_bearer_me(self):
        d = login(PRO).json()
        me = requests.get(f"{BASE_URL}/api/auth/me", headers={"Authorization": f"Bearer {d['access_token']}"})
        assert me.status_code == 200 and me.json()["pro_status"] == "approved"
