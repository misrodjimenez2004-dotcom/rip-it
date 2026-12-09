# RIP IT

A pixel-art trading card collecting game set on a collector’s desk.

## Phaser 3 development

Use the `development` branch and Node.js 22.12 or newer.

```sh
npm ci
npm run dev
```

The dev server listens on port 3000. Play in landscape with touch or a mouse.
Buy a pack and drag from the left end of the dashed line to the right.
Follow the line closely to improve card condition. Tap a card to inspect it,
swipe left to collect the best copy in the binder, or swipe right to queue it
for checkout. The binder keeps the best normal and foil copy in the same
slot. Inferior copies move to the sale tray.

Each card independently has a 1% chance of foil. Checkout multiplies the base
price by the condition and foil rates and rounds to the nearest cent. Your
wallet, unfinished pack, card conditions, collection, and tray survive a
refresh. Older known cards and queued sales migrate to Near Mint, non-foil
copies. Saves that predate individual discoveries cannot recover card names.

Run `npm test` for the rip scoring and card data checks.

Run `npm run build` for a production build and `npm run preview` to serve it
on port 3000. Stop the dev server before starting the production preview.

## Cloudflare Workers deployment

Cloudflare Workers Builds uses `development` as the production branch. From the
repository root, it runs `npm run build` and then `npx wrangler deploy`.
Wrangler serves the static assets generated in `dist/`.

The recorded foley is [credited here](public/audio/CREDITS.md).
