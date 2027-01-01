# Dorna Inventory

What we have, where it is, and what to order. It runs in the browser on phones and computers at
https://inventory.developmenttest.online, and stays in sync between them.

- **Scan:** point a phone at a bin's label (or type its code, or use a USB scanner) to see everything in the bin. Change counts with − / + or by typing, request more, add items, or take the bin off the shelf.
- **Inventory:** search with recommendations, and filter by need to order, on order or off shelf. Items show count, shelf and row, bin, buying links, notes and, under "Who changed this", their history.
- **Ordering:** an item is flagged by itself when its count reaches its order point, or when someone taps **Request more**. Then **Mark ordered**, then **Refilled**, which asks for the new count on counted items.
- **Labels:** Inventory → **Bins**. One size, 2⅛ × 1 in, with a big QR code: print it (Ctrl+P on any item or bin works), or save it as a PDF or PNG. Print blank bins in bulk, stick them on, and scan each one to fill it in.
- **Shelves:** a shelf is any name plus a number of rows. Every bin goes on a shelf and a row, picked from a list. The **Shelves** tab in Inventory shows it all laid out the way it is in the room.
- **Names stay consistent:** type any name and the one in our style is suggested below it (`M5 x 8mm SH`; SH socket head, BH button head, FH flat head), along with anything that looks like a duplicate. The rules are in `src/lib/names.ts` and work offline; Claude improves on them when there's a key.
- **Ask AI:** a chat that answers from the inventory and its history. It can change counts, request more or mark things ordered, but only after someone taps Approve.
- **Names, no passwords:** each device asks for a name and the team code once.

**Put it on a phone:** open the site, then Android Chrome **⋮ → Add to Home screen**, or iPhone Safari **Share → Add to Home Screen**.

## Who can get in

Anyone with the team code, which is set in [`firebase/firestore.rules`](firebase/firestore.rules). The database checks it,
and it isn't in the website's code. It's a short word, so treat it as keeping strangers out rather than as strong security.
The Anthropic key is typed in once under **Ask AI** and kept in the database at `teams/<code>/config/ai`, never in this repo or the website's code. Anyone with the team code could read it, so set a monthly spend limit in the Claude Console.
The rules also stop anyone from erasing records or history, so a mistake can be found and put back. Search engines are asked not to list the site.

## Release an update

Every push to `main` is tested, built and published by GitHub. Open copies then show a yellow **Update** button.

```bash
npm run release            # 0.1.0 -> 0.1.1, tests, pushes
npm run release -- minor   # 0.1.1 -> 0.2.0
```

## One-time setup

1. **Database.** In the [Firebase console for jude-notes](https://console.firebase.google.com/project/jude-notes/firestore), choose **Create database**, Standard edition, a US location, production mode. In its **Rules** tab, replace everything with [`firebase/firestore.rules`](firebase/firestore.rules) and **Publish**. This is separate from the calendar's Realtime Database. To use another project later, change `src/config.ts`.
2. **Website.** In this repo, **Settings → Pages → Source: GitHub Actions**. (A private repo needs GitHub Pro or Team for this.) Then **Actions → Publish → Run workflow**.
3. **Address.** At Namecheap, add a CNAME record for `developmenttest.online`: host `inventory`, value `judel12.github.io`. Then enter `inventory.developmenttest.online` under Settings → Pages → Custom domain, and tick **Enforce HTTPS** once it's offered. The camera only works over HTTPS.

## Work on it

Needs [Node.js](https://nodejs.org) 22+.

```bash
npm install
npm run dev          # test mode: saves in your browser only, never touches the real inventory
npm test
npm run test:rules   # checks the database rules in a local emulator (needs Java)
```

```
src/lib/core.ts        ordering rules, search, codes, history wording
src/lib/store.tsx      every change the app can make
src/lib/cloud.ts       Firestore: live sync and offline copy
src/lib/names.ts       item naming style, duplicates, other names in search
src/lib/ai.ts, chat.ts Claude: names, search, chat and its tools
src/lib/scanner.ts     camera barcode reading
src/lib/updates.ts     the Update button (with src/sw.js)
src/components/        Scan, Inventory, Labels
```
