FROM node:20-alpine AS builder
WORKDIR /app
ARG VITE_API_URL
ARG VITE_CORE_API_URL
ARG VITE_BU=agronegocio
COPY package.json ./
RUN npm install
COPY . .
ENV VITE_API_URL=$VITE_API_URL
ENV VITE_CORE_API_URL=$VITE_CORE_API_URL
ENV VITE_BU=$VITE_BU
RUN npm run build

FROM nginx:alpine
COPY --from=builder /app/dist /usr/share/nginx/html
RUN printf 'server {\n  listen 8080;\n  root /usr/share/nginx/html;\n  index index.html;\n  location / { try_files $uri $uri/ /index.html; }\n}\n' \
    > /etc/nginx/conf.d/default.conf
EXPOSE 8080
CMD ["nginx", "-g", "daemon off;"]
