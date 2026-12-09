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
drag freely to tilt it, or swipe horizontally to sort it. Swipe right to
queue a sale or left to stack it on the binder. Once the pack is sorted, drag
each waiting card into the highlighted sleeve. Normal and foil copies share
a slot. Replaced copies go to the tray, and inferior copies can be sent there
with the filing screen's Send to Tray button.

Starter and Collector packs share the same eight cards, with 1% and 4%
independent foil chances, respectively. Hold a product for about half a second
or tap Pack Info to check its odds. A discovery counts as soon as the top card
is revealed, even if it is sold. Grab an inspected binder card to tilt it.

Open Settings → Reset Progress and confirm to restore this browser's $90
starting wallet and clear its collection, discoveries, packs and trays. The
sound setting is kept.

Checkout multiplies the base
price by the condition and foil rates and rounds to the nearest cent. Your
wallet, unfinished pack, filing stack, card conditions, collection, and tray survive a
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
