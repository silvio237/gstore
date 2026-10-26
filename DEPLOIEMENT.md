# Déploiement

## 0. Avant tout : informations légales
Remplissez `frontend/src/lib/company.js` (raison sociale, SIRET, adresse, hébergeur, médiateur…). Ces données alimentent les mentions légales, CGV et la politique de confidentialité ; un bandeau d'avertissement reste affiché tant qu'il reste des champs entre crochets.

Architecture : **front React** (site statique) + **API FastAPI** + **MongoDB** + **stockage des photos**.
Exemple gratuit / pas cher : MongoDB Atlas + Render (API) + Vercel (front). Tout autre hébergeur convient.

## 1. Base de données — MongoDB Atlas
1. Créez un cluster gratuit sur https://www.mongodb.com/atlas, un utilisateur et autorisez l'accès réseau (0.0.0.0/0 pour commencer).
2. Récupérez l'URL de connexion `mongodb+srv://...` → ce sera `MONGO_URL`.

## 2. Photos produits
Le disque d'un hébergeur comme Render est **effacé à chaque redéploiement** : en production, utilisez un stockage S3 compatible
(Cloudflare R2, Backblaze B2, AWS S3, Supabase Storage…) :
`STORAGE_BACKEND=s3`, `S3_BUCKET`, `S3_ENDPOINT_URL`, `S3_REGION`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`.
(Sur un VPS avec disque persistant, `STORAGE_BACKEND=local` + `UPLOAD_DIR` suffit.)

## 3. API (ex. Render, Railway, Fly.io, VPS)
- Dossier racine : `backend`
- Build : `pip install -r requirements.txt`
- Start : `uvicorn server:app --host 0.0.0.0 --port $PORT` (ou utilisez le `Dockerfile`)
- Variables d'environnement (voir `backend/.env.example`) :
  `MONGO_URL`, `DB_NAME`, `JWT_SECRET` (long et aléatoire), `ADMIN_EMAIL`, `ADMIN_PASSWORD`,
  `CORS_ORIGINS=https://votre-site.com`, `FRONTEND_URL=https://votre-site.com`, `COOKIE_SECURE=true`, `COOKIE_SAMESITE=none`,
  `SEED_DEMO_ACCOUNTS=false`, `PUBLIC_BASE_URL=https://votre-api.com`, + stockage, e-mails, Stripe.

## 4. Front (ex. Vercel, Netlify, Cloudflare Pages)
- Dossier racine : `frontend` — Build : `yarn build` — Sortie : `build`
- Variable : `REACT_APP_BACKEND_URL=https://votre-api.com` (à définir **avant** le build)
- Les fichiers `vercel.json` et `public/_redirects` gèrent le routage de l'application.

## 5. E-mails
Créez un compte Resend (ou un SMTP), vérifiez votre domaine, puis définissez `RESEND_API_KEY` (ou `SMTP_*`),
`EMAIL_FROM` et `ADMIN_NOTIFY_EMAIL`.

## 6. Paiement Stripe
Définissez `STRIPE_SECRET_KEY`. Créez un webhook Stripe vers `https://votre-api.com/api/stripe/webhook`
(événements `checkout.session.*`) et copiez son secret dans `STRIPE_WEBHOOK_SECRET`.

## 7. Connexion Google (optionnel)
Console Google Cloud → Identifiants → ID client OAuth « Application Web », origine autorisée = l'adresse de votre site.
`GOOGLE_CLIENT_ID` côté API et `REACT_APP_GOOGLE_CLIENT_ID` côté front.

## Remarque cookies
Si le site et l'API sont sur des domaines différents, certains navigateurs bloquent les cookies tiers ; l'application garde
alors la session grâce à un jeton envoyé en en-tête. Le plus propre : utiliser deux sous-domaines du même domaine
(`www.exemple.com` et `api.exemple.com`).
