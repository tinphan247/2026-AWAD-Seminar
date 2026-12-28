FROM golang:1.24.6-bookworm@sha256:ab1d1823abb55a9504d2e3e003b75b36dbeb1cbcc4c92593d85a84ee46becc6c AS build
WORKDIR /src
COPY server/go.mod server/go.sum ./
RUN go mod download
COPY server/*.go ./
RUN go test ./... && CGO_ENABLED=0 go build -trimpath -o /d3-server . \
    && go version -m /d3-server > /server-versions.txt

FROM mcr.microsoft.com/playwright:v1.54.2-noble@sha256:18b4bcff4f8ba0ac8c44b09f09def6a4f6cb8579e5f26381c21f38b50935d5d8
RUN apt-get update && apt-get install -y --no-install-recommends iproute2 openssl \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /opt/d3
RUN npm install --no-audit --no-fund --ignore-scripts --no-save playwright-core@1.54.2
COPY --from=build /d3-server /usr/local/bin/
COPY infra/entrypoint infra/netem /tmp/d3-tools/
RUN install -m 755 /tmp/d3-tools/entrypoint /usr/local/bin/d3-init \
    && install -m 755 /tmp/d3-tools/netem /usr/local/bin/d3-netem
COPY --from=build /server-versions.txt ./
COPY checks/ ./checks/
COPY analyzer/ ./analyzer/
COPY runner/ ./runner/
ENTRYPOINT ["d3-init"]
CMD ["node", "runner/cli.mjs"]
