# RIP IT

A pixel-art trading card collecting game set on a collector’s desk.

## Phaser 3 development

Use the `development` branch and Node.js 22.12 or newer.

```sh
npm ci
npm run dev
```

The dev server listens on port 3000. Play in landscape with touch or a mouse.
Buy a pack, tap it on the desk, and drag from the left end of the dashed line to the right.
Follow the line closely to improve card condition. Tap a card to inspect it,
drag freely to tilt it, or swipe horizontally to sort it. Swipe right to
queue a sale or left to stack it on the binder. Once the pack is sorted, drag
each waiting card into the highlighted sleeve. Normal and foil copies share
a slot. Replaced copies go to the tray, and inferior copies can be sent there
with the filing screen's Send to Tray button.

Five themed packs draw from distinct sets in the 48-card binder.
Each pack earns its own XP on reveal. Hold a product for about half a second
to check its odds. A discovery counts as soon as the top card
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

## Themed packs and progression

| Pack | Price | Cards | Cut | Unlock |
| --- | ---: | ---: | --- | --- |
| Starter | $7 | 3 | Straight | Available immediately |
| Collector | $15 | 4 | Wave | Starter level 1 |
| Void | $25 | 4 | Double wave | Collector level 3 |
| Greenery | $40 | 4 | Rounded zigzag | Void level 3 |
| Cinder | $60 | 4 | Curved | Greenery level 3 |

Hold a product thumbnail for pack odds, including active Lucky Pull and
Foil Finder levels. Unopened packs and individual GCC and Ship & Rip boxes
can share the desk. Drag to reposition them, or tap an item to open it.
A full desk blocks new pack purchases and holds deliveries until space frees up.

Tap the Ship & Rip computer to order upgrades or check Official GCC shipments.
Open the desk parcel and unbox the product to apply a purchased upgrade.
Tap Grade under a revealed card to see the $5 fee, estimated grade range, and
current delivery requirement. Completed packs advance every open shipment
once. A delivery still occupies a grading slot until its card is collected.
Open the parcel and tear the strip on each sealed GCC package. Keep the slab
in Graded Storage or send it to the tray. Slabs keep the original condition and foil status.

When the wallet is short of a Starter Pack and the sale tray, filing stack,
and available slabs are empty, the shop offers a Recovery Rip. It restores
only the amount needed for one Starter Pack. Recovery wrappers contain no cards,
award no discoveries, and do not advance grading shipments.

Run `npm test` for the grading, cutting, upgrade, migration, and economy checks.
The deterministic economy simulation includes ordinary sellers, skilled graders,
collectors who keep many cards, and a low-accuracy stress case.

The title opens a guided tutorial for fresh saves. Use Settings → Replay Tutorial
to take it again on a saved desk. The tutorial can be skipped at any step.

The 48 collectible identities retain their save keys. Native 64 × 64 creature sprites
and the four reusable artwork backgrounds live in `art-source/`. The game serves
precomposed card faces and clips the animated foil to each card, including the card
inside a grading slab.
