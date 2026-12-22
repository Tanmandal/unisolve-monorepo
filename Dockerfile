# Build the dashboard into static files
FROM node:22-slim AS frontend
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

COPY package.json package-lock.json ./
COPY apps/frontend/package.json apps/frontend/
RUN npm ci

COPY apps/frontend apps/frontend

# Baked into the dashboard at build time
ARG NEXT_PUBLIC_DATA_REFRESH_INTERVAL_HOURS=24
ARG NEXT_PUBLIC_CACHE_TTL_MINUTES=30
ARG NEXT_PUBLIC_SYNC_CONCURRENCY=4
ENV NEXT_PUBLIC_DATA_REFRESH_INTERVAL_HOURS=$NEXT_PUBLIC_DATA_REFRESH_INTERVAL_HOURS \
    NEXT_PUBLIC_CACHE_TTL_MINUTES=$NEXT_PUBLIC_CACHE_TTL_MINUTES \
    NEXT_PUBLIC_SYNC_CONCURRENCY=$NEXT_PUBLIC_SYNC_CONCURRENCY
RUN npm run build

# One Python app serves both the API and the dashboard
FROM python:3.12-slim
WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PORT=8000

COPY apps/backend/requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt

COPY apps/backend/app apps/backend/app
COPY profile.json ./
COPY --from=frontend /app/apps/frontend/out apps/frontend/out

USER nobody
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s CMD python -c "import os,urllib.request; urllib.request.urlopen(f'http://127.0.0.1:{os.environ[\"PORT\"]}/api/health')"
CMD ["sh", "-c", "exec uvicorn app.main:app --app-dir apps/backend --host 0.0.0.0 --port ${PORT}"]
