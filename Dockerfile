# Build the React app
FROM node:22-alpine AS web
WORKDIR /web
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
RUN npm run build

# Python API, serving the built app from the same port
FROM python:3.12-slim

# Stamped by scripts/publish.ps1 so a pulled image can be traced to a commit.
ARG VERSION=dev
ARG REVISION=unknown
ARG CREATED=unknown
# Repo has no remote yet; pass --build-arg SOURCE_URL=... once it does.
ARG SOURCE_URL=""
LABEL org.opencontainers.image.title="rxv-remote" \
      org.opencontainers.image.description="Web remote for a Yamaha RX-V1500 over a Broadlink RM IR blaster" \
      org.opencontainers.image.source="${SOURCE_URL}" \
      org.opencontainers.image.licenses="MIT" \
      org.opencontainers.image.version="${VERSION}" \
      org.opencontainers.image.revision="${REVISION}" \
      org.opencontainers.image.created="${CREATED}"

WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    STATIC_DIR=/app/static \
    APP_VERSION=${VERSION}

COPY backend/requirements.lock.txt .
RUN pip install --no-cache-dir --root-user-action=ignore -r requirements.lock.txt

COPY backend/app ./app
COPY --from=web /web/dist ./static

# Run unprivileged. Nothing in /app is written at runtime.
RUN useradd --create-home --uid 10001 --shell /usr/sbin/nologin rxv
USER rxv

EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD ["python", "-c", "import urllib.request,sys; sys.exit(0) if urllib.request.urlopen('http://127.0.0.1:8000/api/health', timeout=4).status == 200 else sys.exit(1)"]
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
