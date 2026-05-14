# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

### From the monorepo root
```bash
npm run dev:agronegocio   # start API (ts-node-dev, port 3003)
npm run dev:agro-web      # start web SPA (Vite, port 5174)
npm run types:build       # rebuild packages/shared-types
npm run auth:build        # rebuild packages/shared-auth
```

### API workspace (`apps/agronegocio-api`)
```bash
npm run dev               # ts-node-dev with hot reload
npm run build             # tsc compile to dist/
npm run start             # run compiled dist/server.js
npm run seed:admin        # create initial admin user
npm run seed:remove-pesagem  # remove duplicate pesagem records
```

### Web workspace (`apps/agronegocio-web`)
```bash
npm run dev               # Vite dev server on port 5174
npm run build             # vue-tsc type check + Vite build
```

### Docker (full stack)
```bash
docker-compose up         # MongoDB + API + Web + nginx reverse proxy
```

### campo-app (Flutter)
Standard `flutter run` / `flutter build` — not part of the npm workspace.

> **Important:** After changing anything in `packages/shared-types` or `packages/shared-auth`, run the corresponding build command before starting the API — they are consumed as pre-built `dist/` files.

## Architecture

### Monorepo layout
```
apps/agronegocio-api   Express + TypeScript + Mongoose REST API
apps/agronegocio-web   Vue 3 + Vite + Pinia + Tailwind SPA
apps/campo-app         Flutter mobile app for field workers
packages/shared-auth   Express middleware: auth, error classes, app factory
packages/shared-types  Shared TypeScript types (AuthUser, PerfilBU, etc.)
```

### Domain hierarchy
```
GrupoAgro → Fazenda → LoteGado → Animal
                    → AreaAgro
                    → Piquete
                    → ManejoAgro
                    → EstoqueItemAgro
```

### Auth
`@ederamgmt/shared-auth` provides the middleware layer:
- `authenticate('agronegocio')` — validates `Authorization: Bearer <token>`, populates `req.user`
- `requirePerfil('proprietario', 'gestor', 'operacional', 'tecnico')` — role guard
- `requireAdmin` — admin-only guard
- Refresh token stored as `rtk` httpOnly cookie; access token is short-lived JWT

Every route file applies `authenticate('agronegocio')` on reads, and `requirePerfil(...)` on writes/deletes.

### API route pattern
All routes follow the same structure: Zod validation → service function → throw `NotFoundError` or `ValidationError` (from `@ederamgmt/shared-auth`). `attachErrorHandlers(app)` in `app.ts` converts these to HTTP responses. Input validation lives in the route file; business logic lives in the service file.

### ManejoAgro ↔ Animal.pesagens bidirectional sync
There are two entry points for recording a weighing, and they keep each other in sync:

1. **Via `animalAgroService.addPesagem()`** — adds to `Animal.pesagens[]` and auto-creates a `ManejoAgro` record of type `pesagem`.
2. **Via `manejoAgroService.createManejoAgro({ tipoManejo: 'pesagem', dadosPesagem: { pesagens: [...] } })`** — creates the manejo record and back-propagates individual weights into each `Animal.pesagens[]`.

Both paths calculate GMD (ganho médio diário) from the previous weighing. The deduplication guard in path 2 checks `toDateString()` equality to avoid double-writing on the same calendar day.

### Estoque dosagem resolution
`EstoqueItemAgro.modoDosagem` determines how a user-entered dose value expands to the actual quantity deducted from stock:
- `total` — use the entered value as-is
- `por_animal` — multiply by the number of target animals
- `por_kg` — multiply by total animal weight

This resolution happens inside `manejoAgroService` before any stock movement is written.

### PlanoNutricional state machine
Valid transitions: `rascunho → simulado → aprovado → ativo → concluido` (or any `→ cancelado`).
`VALID_PLANO_TRANSITIONS` in `PlanoNutricional.ts` is the source of truth. A scheduler job (`node-cron`) calls `processarPlanosAtivos()` every day at 00:05 Brasília time.

### Web SPA
- All API calls go through `apiFetch()` in `src/lib/api.ts`, which handles 401 responses by attempting a token refresh (serialized via a shared promise) before retrying.
- `FazendaDetailView.vue` is the central hub — it renders every sub-section (lotes, manejo, animais, áreas, piquetes, estoque, KPIs) driven by the `:secao` URL param. This file is large; check the relevant `computed`/`watch` blocks and the section template before editing.
- No component library — UI is built with Tailwind utility classes directly in `.vue` files.

### Required environment variables
| Variable | Where | Notes |
|---|---|---|
| `MONGO_URI` | API | Required. Database `edera_agronegocio` |
| `JWT_ACCESS_SECRET` | API | Required |
| `JWT_SERVICE_SECRET` | API | Required for inter-service calls |
| `PORT` | API | Default `3003` |
| `CORS_ORIGIN` | API | Default `http://localhost:5174` |
| `SCHEDULER_USER_ID` | API | ObjectId used for cron-originated records |
| `VITE_API_URL` | Web | Default `http://localhost:3003/api` |
