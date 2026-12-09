# RIP IT

A pixel-art trading card collecting game set on a collector’s desk.

## Phaser 3 development

Use the `development` branch and Node.js 22.12 or newer.

```sh
npm ci
npm run dev
```

The dev server listens on port 3000. Play in landscape with touch or a mouse.
Tap a pack in the shop, drag across its top seam from either end, then swipe
the cards left to keep them or right to sell them. Dollars, the binder count,
and the sound preference are saved in the current browser.

Run `npm run build` for a production build and `npm run preview` to serve it
on port 3000. Stop the dev server before starting the production preview.

## Cloudflare Workers deployment

Cloudflare Workers Builds uses `development` as the production branch. From the
repository root, it runs `npm run build` and then `npx wrangler deploy`.
Wrangler serves the static assets generated in `dist/`.

The recorded foley is [credited here](public/audio/CREDITS.md).
