# Receipt Box

Snap receipts and log mileage, then get a ready-to-hand-over expense sheet at tax time.
Made for 1099 contractors, gig workers and small crews. Free, no account, no server.

## What it does

- **Receipts by photo.** Take a picture (or pick one). With your own free Google Gemini key, it reads the
  store, date, total and tax, and suggests a Schedule C-style category (Supplies, Car and truck, Meals,
  Office, Tools/equipment, Phone/internet, Insurance, Advertising and more). You can change every field.
  No key? Type the details in yourself.
- **Mileage log.** Date, from/to, business purpose and miles. Deduction = miles x rate per mile.
  Rates start as the IRS standard business rates (2025: $0.70; 2026: $0.725 through June 30 and $0.76 from
  July 1, per irs.gov). You can change them in Settings, and you should add each new year's rate.
- **Totals.** By category and by tax year, plus total business miles and the mileage deduction.
- **Hand it over.** Download receipts and mileage as CSV files, or print a clean summary page (or save it as PDF).
- **Backup and restore** as a single JSON file, and a clear **Delete all my data** button.

## How to use

1. Open the app and tap **Snap a receipt** (or **Type one in**). Check the details and save.
2. On the **Mileage** tab, tap **Add a trip** each time you drive for work.
3. At tax time, open **Totals**, pick the year, and download the CSVs or print the summary for your tax pro.

Optional: in **Settings**, paste a free Gemini key from <https://aistudio.google.com/apikey> so photos fill
themselves in.

## Privacy

- Your receipts, photos and trips are stored **only in your browser** (IndexedDB). Photos are shrunk to
  about 1280 pixels before saving.
- When you ask it to read a receipt, the photo goes **only to Google**, using **your own key**. Nothing is
  sent anywhere else. There is no server, no account, and no tracking.
- Your key is saved only in your browser (localStorage) and is not included in backups.
- On Google's free tier, Google may use what you send to improve its products, so don't send anything
  you're not okay with.
- Clearing your browser data, or using **Delete all my data**, erases everything. Download a backup now and then.

## Run it locally

There is no build step. Serve the folder with any static file server and open it in a browser
(ES modules do not load from `file://`). For example:

```sh
python3 -m http.server 8000
# then open http://localhost:8000
```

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
- `test/logic.test.js`: tests

Not tax advice. Check with a tax professional.

## License

MIT. See [LICENSE](LICENSE).
