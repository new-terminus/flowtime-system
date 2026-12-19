# syntax=docker/dockerfile:1
# Se construye con el contexto en la raíz del repositorio (ver docker-compose.yml)
# para poder copiar db/migrations y db/seed dentro de la imagen.

FROM golang:1.26.7-alpine3.23 AS build
WORKDIR /src
COPY backend/go.mod backend/go.sum ./
RUN --mount=type=cache,target=/go/pkg/mod go mod download
COPY backend/ ./
RUN --mount=type=cache,target=/go/pkg/mod --mount=type=cache,target=/root/.cache/go-build \
    go vet ./... && go test ./... && \
    CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /out/flowtime ./cmd/flowtime

FROM alpine:3.23
RUN apk add --no-cache ca-certificates && adduser -D -u 10001 flowtime
WORKDIR /app
COPY --from=build /out/flowtime /usr/local/bin/flowtime
COPY db/migrations /app/db/migrations
COPY db/seed /app/db/seed
USER flowtime
ENV PORT=8080
EXPOSE 8080
HEALTHCHECK --interval=10s --timeout=3s --start-period=10s --retries=5 \
  CMD wget -qO- http://127.0.0.1:8080/api/health >/dev/null || exit 1
ENTRYPOINT ["flowtime"]
CMD ["serve"]
