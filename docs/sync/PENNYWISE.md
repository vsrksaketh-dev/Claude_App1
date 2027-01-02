# Bank spends from PennyWise

PennyWise reads bank SMS on your phone and keeps the spends there. Its webhook sync can also post them to your Sheet, and Daily Driver then shows them under Life > Money. Nothing here needs Claude.

1. Deploy `Code.gs` as described at the top of the file (you need the Web app URL and your `SYNC_KEY`).
2. Install PennyWise from F-Droid (the F-Droid build has the sync features unlocked). Allow it to read SMS.
3. In PennyWise open Settings, find Webhook sync, and set the address to  
   `YOUR_WEB_APP_URL?key=YOUR_SYNC_KEY&source=pennywise`  
   Choose Transactions as the data to send and a schedule you like (for example every hour).
4. Send a test. A row should appear on the Spends tab, and the body of every post is kept on the Raw tab.
5. Open Daily Driver. Sync (Settings > Sheet sync) brings the spends in. Ones whose category is unclear show under "What was this?" in Money: tap a category once.

If PennyWise's field names differ from what `normalizeTx_` in `Code.gs` expects, nothing is lost: read the Raw tab, adjust the field lists in `normalizeTx_`, and redeploy. Income, refunds and transfers are skipped. A spend already in the Sheet is never overwritten, so a category you fixed in the app stays fixed.
