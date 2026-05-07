FROM node:20-alpine AS builder
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages/shared-types ./packages/shared-types
COPY packages/shared-auth   ./packages/shared-auth
COPY apps/agronegocio-api          ./apps/agronegocio-api
RUN npm ci --workspace=packages/shared-types --workspace=packages/shared-auth --workspace=apps/agronegocio-api
RUN npm run build --workspace=packages/shared-types
RUN npm run build --workspace=packages/shared-auth
RUN npm run build --workspace=apps/agronegocio-api

FROM node:20-alpine
WORKDIR /app
COPY --from=builder /app/apps/agronegocio-api/dist ./dist
COPY --from=builder /app/apps/agronegocio-api/package.json ./
COPY --from=builder /app/packages ./packages
COPY --from=builder /app/node_modules ./node_modules
EXPOSE 3003
CMD ["node", "dist/server.js"]
