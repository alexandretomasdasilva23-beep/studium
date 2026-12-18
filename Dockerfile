# Imagem de produção do Studium (servidor Node persistente; precisa de PostgreSQL e armazenamento S3 externos).
FROM node:22-slim AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production COOKIE_SECURE=true PORT=3000
COPY --from=build /app/package*.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/.next ./.next
COPY --from=build /app/public ./public
COPY --from=build /app/next.config.ts ./next.config.ts
COPY --from=build /app/src ./src
COPY --from=build /app/scripts ./scripts
COPY --from=build /app/tsconfig.json ./tsconfig.json
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s CMD node -e "fetch('http://localhost:'+process.env.PORT+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
# Dados de demonstração (opcional): só com DEMO_SEED=true + SEED_PASSWORD definidos na plataforma; idempotente; se falhar, o site arranca na mesma.
CMD ["sh", "-c", "if [ \"$DEMO_SEED\" = \"true\" ]; then npx tsx scripts/seed.ts && npx tsx scripts/seed-demo.ts || echo 'AVISO: seed de demonstração falhou'; fi; exec npm run start"]
