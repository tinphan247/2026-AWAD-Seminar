FROM golang:1.24.6-bookworm AS build
WORKDIR /src
COPY server/go.mod server/go.sum ./
RUN go mod download
COPY server/*.go ./
RUN go test ./... && CGO_ENABLED=0 go build -trimpath -o /d3-server .

FROM mcr.microsoft.com/playwright:v1.54.2-noble
RUN apt-get update && apt-get install -y --no-install-recommends iproute2 openssl \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /opt/d3
RUN npm install --no-audit --no-fund --ignore-scripts --no-save playwright-core@1.54.2
COPY --from=build /d3-server /usr/local/bin/
COPY infra/entrypoint infra/netem /tmp/d3-tools/
RUN install -m 755 /tmp/d3-tools/entrypoint /usr/local/bin/d3-init \
    && install -m 755 /tmp/d3-tools/netem /usr/local/bin/d3-netem
COPY checks/ ./checks/
ENTRYPOINT ["d3-init"]
CMD ["node", "checks/server-smoke.cjs"]
