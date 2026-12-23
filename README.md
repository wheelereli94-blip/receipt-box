# Receipt Box

**Live:** https://receipt-box.eli-4c5.workers.dev/ (Cloudflare Workers static assets, free plan). Cloudflare redeploys on every push to `main` (`wrangler.jsonc`; `.assetsignore` keeps tests and build files off the site).

Snap receipts and log mileage, then get a ready-to-hand-over expense sheet at tax time.
Made for 1099 contractors, gig workers and small crews. Free, no account.

## What it does

- **Receipts by photo.** Take a picture (or pick one). With 5 free AI tries a day (or your own free Google Gemini key), it reads the
  store, date, total and tax, and suggests a Schedule C-style category (Supplies, Car and truck, Meals,
  Office, Tools/equipment, Phone/internet, Insurance, Advertising and more). You can change every field.
  No key? Type the details in yourself.
- **Your own categories.** In **Settings > Your categories**, add categories of your own (up to 30), rename
  them or delete them. The defaults always stay. Your categories appear in the picker, in Totals, in the CSV
  files and in backups, and the AI is offered them as choices. Renaming relabels matching receipts; deleting
  moves them to "Other". Saved in localStorage (`rb.categories`); a missing or unreadable value means none, so
  existing data needs no migration.
- **Mileage log.** Date, from/to, business purpose and miles. Deduction = miles x rate per mile.
  Rates start as the IRS standard business rates (2025: $0.70; 2026: $0.725 through June 30 and $0.76 from
  July 1, per irs.gov). You can change them in Settings, and you should add each new year's rate.
- **Totals.** By category and by tax year, plus total business miles and the mileage deduction.
- **Hand it over.** Download receipts and mileage as CSV files (separately, or both in one file sorted by date
  with a category on every row), or print a clean summary page (or save it as PDF).
- **Backup and restore** as a single JSON file, and a clear **Delete all my data** button.

## New in this version

- **Install it like an app.** Add it to your home screen; it opens full screen and works with no signal
  (reading receipts with AI still needs a connection).
- **One-tap Share.** On **Totals**, send the year's summary and both CSV files to your tax pro by text,
  email or any app. Open a saved receipt to share its photo and details. If your browser can't share,
  it copies the text or downloads the file instead.
- **Share this app** button in the footer, plus nice link previews when someone posts the link.
- **Backup reminder.** Once you have a few items, it reminds you to download a backup if you haven't in 30 days.
- **Better on phones.** Bigger tap targets, room for the notch and home bar, dark mode that follows your
  phone, and a plain message if your browser can't open an iPhone HEIC photo (use a JPG or a screenshot).

## BY5 note wording

The small BY5 note on Totals reads its words from `by5CtaText` in `js/config.js` (applied by `js/cta.js`;
keep `#by5-cta-text` in `index.html` the same). BY5 does not include this tool inside its app yet, so the
wording must not say "Get this free in BY5" until it does; change that one string on the day it ships.

## Install on your phone

- **iPhone or iPad:** open the app in Safari, tap the **Share** button, then **Add to Home Screen**.
- **Android:** open it in Chrome, tap the menu (three dots), then **Install app** or **Add to Home screen**.
  You can also tap **Install Receipt Box** in **Settings** when your browser offers it.

Your data stays in that browser on that phone, so the home-screen app and the browser tab share the same data
on Android. On iPhone the home-screen app may keep its own separate copy: download a backup from one and restore it
in the other if you switch.

## How to use

1. Open the app and tap **Snap a receipt** (or **Type one in**). Check the details and save.
2. On the **Mileage** tab, tap **Add a trip** each time you drive for work.
3. At tax time, open **Totals**, pick the year, and download the CSVs or print the summary for your tax pro.

Optional: in **Settings**, paste a free Gemini key from <https://aistudio.google.com/apikey> so photos fill
themselves in.

## Privacy

- Your receipts, photos and trips are stored **only in your browser** (IndexedDB). Photos are shrunk to
  about 1280 pixels before saving.
- When you ask it to read a receipt, the photo goes to Google: straight there with **your own key**, or through BY5's free-tries server (which keeps no copy) without one. Nothing is
  sent anywhere else. There is no account, and that free-tries server is the only server involved. Anonymous usage stats (no content) can be turned off in Settings.
- Your key is saved only in your browser (localStorage) and is not included in backups.
- On Google's free tier, Google may use what you send to improve its products, so don't send anything
  you're not okay with.
- Clearing your browser data, or using **Delete all my data**, erases everything. Download a backup now and then.

- **BY5 links:** after you have totals, a small note (you can hide it) and a footer line link to BY5's free sign-up. Links carry UTM tags that say only which tool and spot the click came from (built in `js/by5-link.js`).

## Google Play

This app can also ship on Google Play as a Trusted Web Activity (TWA): a small Android app that opens the live site
(<https://receipt-box.eli-4c5.workers.dev/>) full screen in Chrome, with no browser bar.

- `android/twa-manifest.json`: the [Bubblewrap](https://github.com/GoogleChromeLabs/bubblewrap) config. Package name
  `app.by5.receiptbox`, launcher name "Receipt Box", version 1.0.0 (code 1).
- `android/.gitignore`: keeps signing keys and build outputs out of git.
- `play/listing.md`: store listing draft (name, descriptions, content rating, Data safety and App access answers, screenshot list).
- `play/icon-512.png` and `play/feature-graphic.png`: store graphics. Redraw with `python3 tools/make-play-images.py`.
- `privacy.html`: the privacy policy (linked in the footer; use its live address in Play Console).

The build happens **after the site is public**, because Bubblewrap downloads the icons from the live site and the
Android app checks `https://receipt-box.eli-4c5.workers.dev/.well-known/assetlinks.json` (a `.well-known/assetlinks.json` file in this repo) to open without a browser bar. Then, on a computer with Node:

1. `npm i -g @bubblewrap/cli`
2. In `android/`, create your own signing key (keep the file and its passwords safe; they are never committed):
   `keytool -genkeypair -v -keystore android.keystore -alias android -keyalg RSA -keysize 2048 -validity 10000`
3. In `android/`: `bubblewrap update --skipVersionUpgrade` (creates the Android project from `twa-manifest.json`),
   then `bubblewrap build`. Upload `app-release-bundle.aab` in Play Console.
4. In Play Console, open App integrity, copy the app signing key's SHA-256 fingerprint and paste it into
   `.well-known/assetlinks.json` in the user-site repo for `app.by5.receiptbox`.

Bubblewrap's Android template targets API level 36, which Google Play requires for new apps (`twa-manifest.json` has no
target SDK setting; `minSdkVersion` is Bubblewrap's default, 24). For each new release, raise `appVersionCode` and
`appVersionName` (for example with `bubblewrap update`).

## Run it locally

There is no build step. Serve the folder with any static file server and open it in a browser
(ES modules do not load from `file://`). For example:

```sh
python3 -m http.server 8000
# then open http://localhost:8000
```

## Updating the live site

The app keeps a copy of its files on the phone so it can open offline. When you change any file, bump
`CACHE_VERSION` in `sw.js` (for example `v1` to `v2`) so phones fetch the new files. If you add a new file
the page needs, add it to the `APP_SHELL` list in `sw.js` too (the tests check this).

To redraw the icons and the link-preview picture, run `python3 tools/make-images.py` (needs Pillow).

## Tests

The pure logic (parsing the AI's answer, money and date cleanup, totals, CSV building, backup checks) lives in
`js/logic.js`. Run the tests with plain Node, no installs:

```sh
node --test
```

## Files

- `index.html`: the page
- `styles.css`: the look
- `js/app.js`: screens and buttons
- `js/logic.js`: pure logic (tested)
- `js/db.js`: browser storage
- `js/gemini.js`: the call to Google Gemini
- `js/image.js`: photo shrinking
- `js/share.js`: share sheet, copy and fallbacks
- `sw.js`: offline support (service worker)
- `manifest.webmanifest`, `icons/`: install to home screen
- `og-image.png`: link-preview picture
- `tools/make-images.py`: redraws the icons and preview picture
- `test/logic.test.js`, `test/upgrades.test.js`: tests

Not tax advice. Check with a tax professional.

## License

MIT. See [LICENSE](LICENSE).

## Analytics

Anonymous usage stats go to PostHog (the same project BY5 uses) by plain `fetch`/`sendBeacon` calls in
`js/track.js`, with no PostHog script or SDK. Events: `app_opened`, `key_saved`, `first_result`,
`result_created`, `result_shared`, `result_failed`, `install_prompt_shown`, `installed`,
`by5_link_clicked`, `embed_loaded`, `webhook_sent`, `report_clicked` and `$exception` (errors, at most 5 a
session). Each carries a random ID stored on the device (`receipt-box-anon-id`), the app name and version, the page
address without query or hash, the referring domain, first-touch `utm_*` tags, platform (`web`, `installed` or
`twa`), a screen-width group and the browser language. Property values must be short tokens, so free text,
file contents, AI results, amounts and the Gemini key can't be sent. At most 200 events per device per day,
batched and sent when the page is hidden or every 20 events. No cookies, autocapture or session recording.

- **Turn it off for one person:** uncheck **Share anonymous usage stats** in Settings (stored as `receipt-box-analytics` = `off`).
  Browsers that send Global Privacy Control are never tracked, and neither is `localhost` or a `file:` page.
- **Turn it off everywhere or move it:** edit `analytics.host` and `analytics.key` in `js/config.js`. A blank key turns
  stats off. The key is PostHog's public client-side project key, made to be shipped in front-end code.
- **Sponsor slot:** `ads: { enabled: false }` in `js/config.js` and an empty, hidden `<aside id="sponsor-slot">` below
  results. No ad code is loaded. Update `privacy.html` and the Play Data safety form before turning it on.

## Embed

Any site can show the tool in an iframe with `?embed=1`; see `embed.html` for the copy-paste code:

```html
<iframe src="https://receipt-box.eli-4c5.workers.dev/?embed=1" loading="lazy" style="width:100%;border:0;min-height:640px" title="Receipt Box by BY5"></iframe>
```

Embed mode hides the header and footer and shows a small "Powered by BY5" link. The page posts
`{ source: 'by5-tool', app, type: 'ready' | 'resize' | 'result', height, summary }` to the parent window; `summary`
only holds coarse fields (a count range of saved receipts or trips (for example "2-5"), never amounts or store names).

## Webhook

In Settings, people can add their own https webhook address and press **Send test**. After each result the app
POSTs `{ app, version, created_at, result }` as JSON to that address (falling back to a `no-cors` request when the
address doesn't allow browser requests). It sends the receipt or trip you just saved (date, store, category, amounts and notes, or the trip's date, places, purpose and miles). Never the receipt photo. The Gemini key is never sent. Code: `js/webhook.js`.

## SEO and AI visibility

- `index.html` has a plain title and description, a canonical link, Open Graph and Twitter tags, `SoftwareApplication`
  and `FAQPage` JSON-LD, a visible "What this does" section and `<noscript>` text.
- `llms.txt` describes the tool for AI assistants (llmstxt.org format), and `sitemap.xml` lists the app, privacy and
  embed pages. `robots.txt` lives at the site root, not here.
- `test/seo.test.js` checks all of this.
