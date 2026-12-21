# Tech pack to tracker

A single-page tool that turns a footwear tech pack bill of materials (BOM) into rows for a material tracking spreadsheet.

1. Drop a screenshot or PDF of the tech pack's component boxes.
2. Claude reads each component: number, name, supplier, material, material code, color and color code.
3. Parts with the same material, color and supplier are joined into one tracker row, such as "TIP, SADDLE, FOXING".
4. Supplier names and PICs come from the **Suppliers and PIC** list.
5. Materials that match the **Localization list** are flagged, and can be written as `OLD >> NEW`.
6. Pick and order the columns, then **Copy rows** and paste into Excel or Google Sheets.

## Running it

`index.html` is the whole app, with no build step. It runs in two places.

### As a Claude artifact

- **Reading tech packs** uses Claude through the artifact's `sample` capability (with images), on the viewer's own Claude account.
- **Suppliers and PIC** and the **Localization list** are kept in the artifact's shared database (`db` capability), so everyone with access sees the same lists.

### As a website (GitHub Pages)

Turn it on in **Settings → Pages**: Source **Deploy from a branch**, branch **main**, folder **/ (root)**. GitHub Pages on a private repository needs a paid GitHub plan; on a free plan, make the repository public first.

- **Reading tech packs** needs each person's own Anthropic API key, entered in the app. The key is kept only in that browser's local storage and sent only to Anthropic (`api.anthropic.com`), and each read is billed to it. The app calls Claude Opus 5.5 through the official Anthropic JavaScript SDK (`@anthropic-ai/sdk` 1.17.0, loaded from jsDelivr), with structured JSON output and server-side refusal fallbacks.
- **Suppliers and PIC** and the **Localization list** are saved only in that browser, separately for each person.

PDFs are opened in the browser with pdf.js 3.11.174 from cdnjs.
