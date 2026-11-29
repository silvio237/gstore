# Image de production : site React compilé + API FastAPI dans un seul service (utilisée par render.yaml).
# Pour le développement local, voir docker-compose.yml (API seule, backend/Dockerfile).

FROM node:20-slim AS frontend
WORKDIR /frontend
COPY frontend/package.json frontend/yarn.lock ./
RUN yarn install --frozen-lockfile --network-timeout 600000
COPY frontend/ .
# API sur le même domaine que le site : appels vers /api
ARG REACT_APP_GOOGLE_CLIENT_ID=""
ENV REACT_APP_BACKEND_URL="" REACT_APP_GOOGLE_CLIENT_ID=$REACT_APP_GOOGLE_CLIENT_ID GENERATE_SOURCEMAP=false INLINE_RUNTIME_CHUNK=false
RUN yarn build

FROM python:3.12-slim
WORKDIR /app
COPY backend/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY backend/ .
COPY --from=frontend /frontend/build ./static
ENV PORT=8001
CMD ["sh", "-c", "uvicorn server:app --host 0.0.0.0 --port ${PORT} --proxy-headers --forwarded-allow-ips='*'"]
