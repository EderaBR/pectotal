#!/bin/bash
set -e

PROJECT=soentrar-beta
REGION=us-central1
API_IMAGE="us-central1-docker.pkg.dev/$PROJECT/edera-agronegocio/api:latest"
WEB_IMAGE="us-central1-docker.pkg.dev/$PROJECT/edera-agronegocio/web:latest"

# URL do core-api no Cloud Run (preencha após o deploy do core-api)
CORE_API_URL="${CORE_API_URL:-https://PLACEHOLDER_CORE_API_URL}"

# Uso: ./deploy-agronegocio.sh [api|web|all]
TARGET=${1:-all}

build_api() {
  echo "==> Building API image..."
  gcloud builds submit \
    --config=cloudbuild-agro-api.yaml \
    --substitutions="_IMAGE=$API_IMAGE" \
    --project="$PROJECT" \
    .
}

deploy_api() {
  echo "==> Deploying agronegocio-api to Cloud Run..."
  gcloud run deploy agronegocio-api \
    --image="$API_IMAGE" \
    --region="$REGION" \
    --port=8080 \
    --allow-unauthenticated \
    --min-instances=0 \
    --max-instances=2 \
    --memory=512Mi \
    --env-vars-file=cloudrun-agro-api.env.yaml \
    --project="$PROJECT"
}

build_web() {
  echo "==> Resolvendo URL da API no Cloud Run..."
  AGRO_API_URL=$(gcloud run services describe agronegocio-api \
    --region="$REGION" --project="$PROJECT" \
    --format="value(status.url)")/api

  echo "==> Building Web image (VITE_API_URL=$AGRO_API_URL)..."
  gcloud builds submit \
    --config=cloudbuild-agro-web.yaml \
    --substitutions="_VITE_API_URL=$AGRO_API_URL,_VITE_CORE_API_URL=$CORE_API_URL/api,_IMAGE=$WEB_IMAGE" \
    --project="$PROJECT" \
    .
}

deploy_web() {
  echo "==> Deploying agronegocio-web to Cloud Run..."
  gcloud run deploy agronegocio-web \
    --image="$WEB_IMAGE" \
    --region="$REGION" \
    --port=8080 \
    --allow-unauthenticated \
    --min-instances=0 \
    --max-instances=2 \
    --memory=256Mi \
    --project="$PROJECT"
}

case "$TARGET" in
  api) build_api && deploy_api ;;
  web) build_web && deploy_web ;;
  all) build_api && deploy_api && build_web && deploy_web ;;
  *)   echo "Uso: $0 [api|web|all]"; exit 1 ;;
esac

echo "==> Done!"
