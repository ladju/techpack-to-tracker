# Tech pack to tracker

A single-page, offline-capable tool that turns a footwear tech pack bill of materials (BOM) into rows for a material tracking spreadsheet—with no Claude or Anthropic API key required.

1. Drop a PDF or screenshot of the tech pack's component boxes (or paste BOM text directly).
2. The built-in parser reads each component: number, name, supplier, material, material code, color and color code.
   - **Digital PDFs** extract text and box positions directly in the browser using a vendored copy of `pdf.js` 3.11.174.
   - **Screenshots & scanned PDFs** run offline OCR locally in the browser using a vendored copy of `tesseract.js` 5.1.1 (`eng`).
3. Parts with the same material, color and supplier are joined into one tracker row, such as `"TIP, SADDLE, FOXING"`.
4. Supplier names and PICs come from the **Suppliers and PIC** list (saved in `localStorage`).
5. Materials that match the **Localization list** are flagged, and can be written as `OLD >> NEW`.
6. Pick and order the columns, then **Copy rows** and paste into Excel or Google Sheets.

## Running it offline

No build step or API key is needed. All libraries (`vendor/pdfjs/` and `vendor/tesseract/`) are bundled locally in this repository.

### Local server (recommended — supports PDFs, image OCR, and PWA offline caching)

```bash
python3 -m http.server 8000
```

Then open `http://localhost:8000` in your browser. A Service Worker (`sw.js`) caches all app and OCR/PDF assets so it continues to work even without network access.

### Direct file (`file://`)

You can open `index.html` directly in a browser for digital PDFs, pasting BOM text, and editing/copying tracker rows. (Note: browsers block Web Workers on `file://` URLs, so image OCR requires serving over `http://localhost` or GitHub Pages.)

### GitHub Pages

Turn it on in **Settings → Pages**: Source **Deploy from a branch**, branch **main**, folder **/ (root)**. Once visited, the Service Worker caches everything for offline use.
