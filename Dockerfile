FROM golang:1.22-alpine AS game-build
WORKDIR /src
COPY apps/game-server/go.mod apps/game-server/go.sum ./
RUN go mod download
COPY apps/game-server/ ./
RUN CGO_ENABLED=0 go build -trimpath -o /out/game-server .

FROM alpine:3.22 AS game-server
WORKDIR /app
COPY --from=game-build /out/game-server /app/game-server
ENV PORT=8080 DATA_DIR=/app/data
EXPOSE 8080
ENTRYPOINT ["/app/game-server"]

FROM python:3.12-slim AS ai-service
WORKDIR /app/ai-service
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
COPY apps/ai-service/requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt
COPY apps/ai-service/main.py ./
EXPOSE 8000
CMD ["python", "-m", "uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000"]

FROM node:22-bookworm-slim AS web
WORKDIR /app/web
COPY apps/web/package.json apps/web/package-lock.json ./
RUN npm ci
COPY apps/web/ ./
EXPOSE 5173
CMD ["npm", "run", "dev", "--", "--host", "0.0.0.0", "--strictPort"]

FROM web AS web-build
RUN VITE_SAME_ORIGIN=true npm run build

FROM ai-service AS render
WORKDIR /app
COPY --from=game-build /out/game-server /app/game-server
COPY --from=web-build /app/web/dist /app/web
COPY --chmod=755 entrypoint.sh /app/entrypoint.sh
ENV PORT=10000 DATA_DIR=/app/data WEB_DIR=/app/web
EXPOSE 10000
ENTRYPOINT ["/app/entrypoint.sh"]
CMD []
