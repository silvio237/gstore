import os
import re
import asyncio
import uuid
import logging
import ipaddress
from datetime import datetime, timezone, timedelta
from pathlib import Path
from html import escape
from html.parser import HTMLParser
from urllib.parse import urlparse

from dotenv import load_dotenv

load_dotenv(Path(__file__).parent / ".env")

import bcrypt
import jwt
import httpx
from fastapi import Request, HTTPException
from motor.motor_asyncio import AsyncIOMotorClient

client = AsyncIOMotorClient(os.environ["MONGO_URL"])
db = client[os.environ["DB_NAME"]]
logger = logging.getLogger("gstore")

JWT_ALG = "HS256"
VAT_RATE = 0.20


def now():
    return datetime.now(timezone.utc)


def now_iso():
    return now().isoformat()


def new_id(prefix):
    return f"{prefix}_{uuid.uuid4().hex[:12]}"


# ---------- Auth ----------

def hash_password(pw: str) -> str:
    return bcrypt.hashpw(pw.encode(), bcrypt.gensalt()).decode()


def verify_password(pw: str, hashed: str) -> bool:
    try:
        return bcrypt.checkpw(pw.encode(), hashed.encode())
    except Exception:
        return False


def create_access_token(user_id: str) -> str:
    return jwt.encode(
        {
            "sub": user_id,
            "type": "access",
            "exp": now() + timedelta(minutes=15),
        },
        os.environ["JWT_SECRET"],
        algorithm=JWT_ALG,
    )


def create_refresh_token(user_id: str) -> str:
    return jwt.encode(
        {
            "sub": user_id,
            "type": "refresh",
            "exp": now() + timedelta(days=7),
        },
        os.environ["JWT_SECRET"],
        algorithm=JWT_ALG,
    )


def decode_token(token: str, expected: str):
    try:
        payload = jwt.decode(
            token,
            os.environ["JWT_SECRET"],
            algorithms=[JWT_ALG],
        )
        return payload["sub"] if payload.get("type") == expected else None
    except jwt.InvalidTokenError:
        return None


# En production (HTTPS) : COOKIE_SECURE=true et COOKIE_SAMESITE=none
# ou lax si le front et l'API partagent le même domaine.
# En local (HTTP) : COOKIE_SECURE=false et COOKIE_SAMESITE=lax.

COOKIE_SECURE = (
    os.environ.get("COOKIE_SECURE", "true").strip().lower() == "true"
)
COOKIE_SAMESITE = os.environ.get(
    "COOKIE_SAMESITE",
    "none" if COOKIE_SECURE else "lax",
).strip().lower()


def set_cookie(response, name: str, value: str, max_age: int):
    response.set_cookie(
        name,
        value,
        httponly=True,
        secure=COOKIE_SECURE,
        samesite=COOKIE_SAMESITE,
        max_age=max_age,
        path="/",
    )


def set_auth_cookies(response, user_id: str):
    set_cookie(response, "access_token", create_access_token(user_id), 900)
    set_cookie(response, "refresh_token", create_refresh_token(user_id), 604800)


def clear_auth_cookies(response):
    for k in ("access_token", "refresh_token", "session_token"):
        response.delete_cookie(
            k,
            path="/",
            secure=COOKIE_SECURE,
            samesite=COOKIE_SAMESITE,
        )


def public_user(u: dict) -> dict:
    u = dict(u)
    u.pop("_id", None)
    u.pop("password_hash", None)
    return u


async def get_optional_user(request: Request):
    auth = request.headers.get("Authorization", "")
    bearer = auth[7:] if auth.startswith("Bearer ") else None

    for tok in (request.cookies.get("access_token"), bearer):
        if tok:
            uid = decode_token(tok, "access")
            if uid:
                u = await db.users.find_one(
                    {"user_id": uid},
                    {"_id": 0, "password_hash": 0},
                )
                if u:
                    return u

    st = request.cookies.get("session_token") or bearer

    if st:
        s = await db.user_sessions.find_one(
            {"session_token": st},
            {"_id": 0},
        )

        if s:
            exp = s["expires_at"]

            if isinstance(exp, str):
                exp = datetime.fromisoformat(exp)

            if exp.tzinfo is None:
                exp = exp.replace(tzinfo=timezone.utc)

            if exp > now():
                return await db.users.find_one(
                    {"user_id": s["user_id"]},
                    {"_id": 0, "password_hash": 0},
                )

    return None


async def get_current_user(request: Request):
    u = await get_optional_user(request)

    if not u:
        raise HTTPException(401, "Non authentifié")

    return u


async def require_admin(request: Request):
    u = await get_current_user(request)

    if u.get("role") != "admin":
        raise HTTPException(
            403,
            "Accès réservé à l'administrateur",
        )

    return u


_BG_TASKS = set()


def bg(coro):
    """Lance une tâche de fond en gardant une référence (sinon Python peut l'abandonner avant la fin de l'envoi)."""
    t = asyncio.create_task(coro)
    _BG_TASKS.add(t)
    t.add_done_callback(_BG_TASKS.discard)
    return t


def is_pro(u) -> bool:
    return bool(u) and u.get("pro_status") == "approved"


# ---------- Email ----------

# EMAIL_PROVIDER = resend | brevo | smtp | console
# Par défaut : Resend si RESEND_API_KEY existe, Brevo si BREVO_API_KEY existe,
# SMTP si SMTP_HOST existe, sinon console.

EMAIL_FROM_NAME = os.environ.get("EMAIL_FROM_NAME", "Aurora").strip()
EMAIL_FROM = os.environ.get(
    "EMAIL_FROM",
    "onboarding@resend.dev",
).strip()
EMAIL_REPLY_TO = os.environ.get("EMAIL_REPLY_TO")

EMAIL_PROVIDER = (
    os.environ.get("EMAIL_PROVIDER")
    or (
        "resend"
        if os.environ.get("RESEND_API_KEY")
        else "brevo"
        if os.environ.get("BREVO_API_KEY")
        else "smtp"
        if os.environ.get("SMTP_HOST")
        else "console"
    )
).lower()


_SHORTENERS = (
    "bit.ly",
    "tinyurl.com",
    "t.co",
    "is.gd",
    "cutt.ly",
    "goo.gl",
    "rebrand.ly",
)

_CRED_ASK = (
    "reply with your password",
    "reply with the code",
    "send your password",
    "cvv",
    "send us your password",
    "enter your password below",
    "confirm your card number",
    "your full card number",
    "seed phrase",
    "recovery phrase",
    "verify your card",
    "social security number",
    "confirm your bank details",
)

_HOSTISH = re.compile(
    r"\b(?:https?://)?((?:[a-z0-9-]+\.)+[a-z]{2,})",
    re.I,
)


def _host_ok(host: str) -> bool:
    if not host or "xn--" in host:
        return False

    try:
        ipaddress.ip_address(host)
        return False
    except ValueError:
        pass

    return not any(
        host == s or host.endswith("." + s)
        for s in _SHORTENERS
    )


def _same_site(shown: str, real: str) -> bool:
    return (
        shown == real
        or real.endswith("." + shown)
        or shown.endswith("." + real)
    )


class _EmailScan(HTMLParser):
    def __init__(self):
        super().__init__()
        self.tags, self.urls, self.anchors = set(), [], []
        self._href, self._text = None, []

    def handle_starttag(self, tag, attrs):
        self.tags.add(tag.lower())

        self.urls += [
            v
            for k, v in attrs
            if k.lower() in ("href", "src") and v
        ]

        if tag.lower() == "a":
            self._href = dict(
                (k.lower(), v) for k, v in attrs
            ).get("href")
            self._text = []

    def handle_data(self, data):
        if self._href is not None:
            self._text.append(data)

    def handle_endtag(self, tag):
        if tag.lower() == "a" and self._href is not None:
            self.anchors.append(
                (self._href, "".join(self._text))
            )
            self._href, self._text = None, []


def _assert_safe_email(subject: str, html: str) -> None:
    scan = _EmailScan()
    scan.feed(html)

    if scan.tags & {"form", "input", "textarea", "select"}:
        raise ValueError("No forms or input fields in email")

    body = f"{subject}\n{html}".lower()

    for p in _CRED_ASK:
        if p in body:
            raise ValueError(
                f"Email asks the recipient for credentials: {p!r}"
            )

    for url in scan.urls:
        low = url.strip().lower()

        if low.startswith(("mailto:", "tel:", "cid:", "#")):
            continue

        # HTTP est autorisé uniquement pour localhost en développement.
        local_http = low.startswith(
            ("http://localhost/", "http://localhost:")
        )

        if not low.startswith("https://") and not local_http:
            raise ValueError(
                f"Email links/assets must be absolute https: {url!r}"
            )

        host = urlparse(low).hostname or ""

        if (
            not _host_ok(host)
            or urlparse(low).username is not None
        ):
            raise ValueError(
                f"Shortened, numeric-host or credential-bearing URL: {url!r}"
            )

    for href, text in scan.anchors:
        real = urlparse(href.strip().lower()).hostname or ""

        if not real:
            continue

        for m in _HOSTISH.finditer(text):
            if not _same_site(m.group(1).lower(), real):
                raise ValueError(
                    f"Anchor text {m.group(1)!r} != real link host {real!r}"
                )


class _HtmlToText(HTMLParser):
    def __init__(self):
        super().__init__()
        self.parts, self._href = [], None

    def handle_starttag(self, tag, attrs):
        if tag in ("p", "h1", "h2", "tr", "br", "li"):
            self.parts.append("\n")
        if tag == "a":
            self._href = dict(attrs).get("href")

    def handle_endtag(self, tag):
        if tag == "a" and self._href:
            self.parts.append(f" : {self._href}")
            self._href = None
        if tag in ("p", "h1", "h2"):
            self.parts.append("\n")

    def handle_data(self, data):
        self.parts.append(data)


def html_to_text(html: str) -> str:
    # Une vraie version texte (au lieu d'un message générique) limite le classement en spam.
    p = _HtmlToText()
    p.feed(html)
    lines = [ln.strip() for ln in "".join(p.parts).splitlines()]
    return re.sub(r"\n{3,}", "\n\n", "\n".join(lines)).strip()


def _send_smtp_sync(to: str, subject: str, html: str):
    import smtplib
    from email.message import EmailMessage
    from email.utils import formatdate, make_msgid

    msg = EmailMessage()
    msg["From"] = f"{EMAIL_FROM_NAME} <{EMAIL_FROM}>"
    msg["To"] = to
    msg["Subject"] = subject
    msg["Date"] = formatdate(localtime=True)
    msg["Message-ID"] = make_msgid(domain=EMAIL_FROM.split("@")[-1])

    if EMAIL_REPLY_TO:
        msg["Reply-To"] = EMAIL_REPLY_TO

    msg.set_content(html_to_text(html))
    msg.add_alternative(html, subtype="html")

    host = os.environ["SMTP_HOST"]
    port = int(os.environ.get("SMTP_PORT", "587"))

    with smtplib.SMTP(host, port, timeout=30) as smtp:
        smtp.starttls()

        if os.environ.get("SMTP_USER"):
            smtp.login(
                os.environ["SMTP_USER"],
                os.environ.get("SMTP_PASSWORD", ""),
            )

        smtp.send_message(msg)


async def send_email(*, to: str, subject: str, html: str):
    _assert_safe_email(subject, html)

    if EMAIL_PROVIDER == "resend":
        payload = {
            "from": f"{EMAIL_FROM_NAME} <{EMAIL_FROM}>",
            "to": [to],
            "subject": subject,
            "html": html,
        }

        if EMAIL_REPLY_TO:
            payload["reply_to"] = EMAIL_REPLY_TO

        async with httpx.AsyncClient(timeout=30) as c:
            resp = await c.post(
                "https://api.resend.com/emails",
                headers={
                    "Authorization": (
                        f"Bearer {os.environ['RESEND_API_KEY']}"
                    )
                },
                json=payload,
            )

        if resp.is_error:
            raise RuntimeError(
                f"Resend {resp.status_code}: {resp.text[:250]}"
            )
        return resp.json().get("id")

    if EMAIL_PROVIDER == "brevo":
        # API HTTPS : fonctionne chez les hébergeurs qui bloquent le SMTP (ex. Render gratuit)
        payload = {
            "sender": {"name": EMAIL_FROM_NAME, "email": EMAIL_FROM},
            "to": [{"email": to}],
            "subject": subject,
            "htmlContent": html,
            "textContent": html_to_text(html),
        }

        if EMAIL_REPLY_TO:
            payload["replyTo"] = {"email": EMAIL_REPLY_TO}

        async with httpx.AsyncClient(timeout=30) as c:
            resp = await c.post(
                "https://api.brevo.com/v3/smtp/email",
                headers={"api-key": os.environ["BREVO_API_KEY"].strip(), "accept": "application/json"},
                json=payload,
            )

        if resp.is_error:
            raise RuntimeError(
                f"Brevo {resp.status_code}: {resp.text[:250]}"
            )
        return resp.json().get("messageId")

    if EMAIL_PROVIDER == "smtp":
        await asyncio.to_thread(
            _send_smtp_sync,
            to,
            subject,
            html,
        )
        return None

    logger.info(
        f"[EMAIL non envoyé : mode console] À : {to} "
        f"| Objet : {subject}\n{html}"
    )
    return None


async def send_email_safe(to: str, subject: str, html: str):
    try:
        await send_email(
            to=to,
            subject=subject,
            html=html,
        )

        await db.email_logs.insert_one(
            {
                "to": to,
                "subject": subject,
                "status": "sent",
                "at": now_iso(),
            }
        )

    except Exception as e:
        logger.warning(
            f"Email non envoyé à {to}: {e}"
        )

        await db.email_logs.insert_one(
            {
                "to": to,
                "subject": subject,
                "status": "failed",
                "error": str(e)[:300],
                "at": now_iso(),
            }
        )


def email_layout(
    title: str,
    body: str,
    link: str = None,
    link_label: str = None,
) -> str:
    btn = ""

    if link and link.startswith(
        ("https://", "http://localhost")
    ):
        btn = (
            f'<p style="margin:24px 0">'
            f'<a href="{escape(link)}" '
            f'style="background:#0A0A0A;color:#D4FF00;'
            f'padding:12px 22px;text-decoration:none;'
            f'font-weight:bold;text-transform:uppercase">'
            f'{escape(link_label or "Ouvrir")}</a></p>'
        )

    return (
        f'<table role="presentation" width="100%" '
        f'style="background:#f4f4f4"><tr><td align="center" '
        f'style="padding:24px">'
        f'<table role="presentation" width="600" '
        f'style="background:#ffffff;font-family:Arial,sans-serif;'
        f'color:#0A0A0A">'
        f'<tr><td style="background:#0A0A0A;padding:20px 28px;'
        f'color:#D4FF00;font-size:26px;font-weight:bold;'
        f'letter-spacing:1px">{escape(EMAIL_FROM_NAME)}</td></tr>'
        f'<tr><td style="padding:28px">'
        f'<h1 style="font-size:22px;margin:0 0 16px;'
        f'text-transform:uppercase">{escape(title)}</h1>'
        f'{body}{btn}'
        f'<p style="font-size:12px;color:#888;margin-top:32px">'
        f'Envoyé par {escape(EMAIL_FROM_NAME)}. '
        f'Nous ne vous demanderons jamais votre mot de passe '
        f'ou vos coordonnées bancaires par email.</p>'
        f'</td></tr></table></td></tr></table>'
    )