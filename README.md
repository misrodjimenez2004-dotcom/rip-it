# RIP IT

A pixel-art trading card collecting game set on a collector’s desk.

## Phaser 3 development

Use the `development` branch and Node.js 22.12 or newer.

```sh
npm ci
npm run dev
```

The dev server listens on port 3000. Play in landscape with touch or a mouse.
Buy a pack from the in-game storefront, drag across its top seam from either
end, then swipe cards left to collect them or right to queue them in the sale
tray. Tap Checkout to sell the whole tray. Tap the binder to turn pages or lift
a collected card out of its sleeve for inspection.

Wallet balance, discovered cards, pending sales, and the sound preference are
saved in the current browser. Older saves only recorded a total for kept
cards, so their individual identities are unavailable to the binder.

Run `npm run build` for a production build and `npm run preview` to serve it
on port 3000. Stop the dev server before starting the production preview.

## Cloudflare Workers deployment

Cloudflare Workers Builds uses `development` as the production branch. From the
repository root, it runs `npm run build` and then `npx wrangler deploy`.
Wrangler serves the static assets generated in `dist/`.

The recorded foley is [credited here](public/audio/CREDITS.md).
