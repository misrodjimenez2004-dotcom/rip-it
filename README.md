# rip-it
## Phaser 3 development

Use the `development` branch and Node.js 22.12 or newer.

```sh
npm ci
npm run dev
```

The dev server listens on port 3000. The test scene supports arrow keys,
on-screen controls, and tapping tiles. Collect the three markers and use
Restart to reset the scene.

Run `npm run build` for a production build and `npm run preview` to serve it
on port 3000. Stop the dev server before starting the production preview.

## Cloudflare Workers deployment

Cloudflare Workers Builds uses `development` as the production branch. From the
repository root, it runs `npm run build` and then `npx wrangler deploy`.
Wrangler serves the static assets generated in `dist/`.
