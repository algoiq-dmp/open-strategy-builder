# ---- Stage 1: Development (keeps devDependencies for ts-node-dev) ----
FROM node:18-alpine AS development

RUN apk add --no-cache openssl

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts

COPY tsconfig.json ./
COPY prisma ./prisma
COPY src ./src
COPY scripts ./scripts

RUN npx prisma generate

ENV NODE_ENV=development
ENV PORT=4000

EXPOSE 4000

CMD ["npm", "run", "dev"]

# ---- Stage 2: Build ----
FROM development AS build

RUN npm run build

RUN npm prune --omit=dev

# ---- Stage 3: Production ----
FROM node:18-alpine AS production

RUN apk add --no-cache tini curl openssl && \
    addgroup -g 1001 -S nodejs && \
    adduser -S nestjs -u 1001 -G nodejs

WORKDIR /app

COPY --chown=nestjs:nodejs --from=build /app/node_modules ./node_modules
COPY --chown=nestjs:nodejs --from=build /app/dist ./dist
COPY --chown=nestjs:nodejs --from=build /app/package.json ./
COPY --chown=nestjs:nodejs --from=build /app/prisma ./prisma
COPY --chown=nestjs:nodejs --from=build /app/scripts ./scripts

USER nestjs

ENV NODE_ENV=production
ENV PORT=4000

EXPOSE 4000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD curl -f http://localhost:4000/api/health || exit 1

ENTRYPOINT ["/sbin/tini", "--"]
CMD ["node", "dist/main.js"]
