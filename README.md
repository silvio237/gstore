# g_store

Boutique en ligne d'articles de sport (B2C / B2B) — React + FastAPI + MongoDB.

## Lancer en local

Prérequis : Python 3.11+, Node 18+ avec Yarn, MongoDB (ou Docker).

```bash
# 1. MongoDB
docker run -d --name gstore-mongo -p 27017:27017 mongo:7

# 2. Backend (http://localhost:8001)
cd backend
python3 -m venv .venv && source .venv/bin/activate      # Windows : .venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env                                     # puis éditez JWT_SECRET, ADMIN_PASSWORD...
uvicorn server:app --reload --port 8001

# 3. Frontend (http://localhost:3000) — dans un autre terminal
cd frontend
cp .env.example .env
yarn install
yarn start
```

Compte admin : `ADMIN_EMAIL` / `ADMIN_PASSWORD` du fichier `backend/.env`.
Comptes de démo (si `SEED_DEMO_ACCOUNTS=true`) : `client@gstore.fr` / `Client123!` et `pro@gstore.fr` / `Pro123!`.

Avant la mise en ligne : renseignez vos informations légales dans `frontend/src/lib/company.js`.

## Structure

- `backend/` : API FastAPI (`server.py`), accès base et e-mails (`core.py`), photos (`storage.py`), catalogue de départ (`seed_data.py`)
- `frontend/` : application React (Create React App + craco + Tailwind)

## Déploiement

Voir `DEPLOIEMENT.md`.
