# Web UI

A single static page, built with Next.js and embedded into the gateway binary.

## Development

The dev server passes API calls on to a running gateway. The gateway's demo mode
(`use_mock: true`) works without Bluetooth:

```bash
# In the repository root
mkdir -p web/out && touch web/out/index.html   # go:embed needs the directory
cp config.sample.yml config.dev.yml
go run ./cmd/ruuvigateway -config config.dev.yml

# In web/
npm install
npm run dev
```

Open http://localhost:3000. To use another gateway, set `GATEWAY_URL`, for example
`GATEWAY_URL=http://192.168.1.10:8080 npm run dev`.

`npm run build` writes the static export to `web/out`. `npm run lint` checks the code.

## Where things are

- `src/lib/gateway.tsx` polls the gateway and carries out changes
- `src/lib/metrics.ts` lists the readings with their units
- `src/lib/outputs.ts` describes the data sinks; their forms are generated from it
- `src/components/` has one `…View` for each page
