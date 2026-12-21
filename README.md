# Tech pack to tracker

A single-page tool that turns a footwear tech pack bill of materials (BOM) into rows for a material tracking spreadsheet.

1. Drop a screenshot or PDF of the tech pack's component boxes.
2. Claude reads each component: number, name, supplier, material, material code, color and color code.
3. Parts with the same material, color and supplier are joined into one tracker row, such as "TIP, SADDLE, FOXING".
4. Supplier names and PICs come from the **Suppliers and PIC** list.
5. Materials that match the **Localization list** are flagged, and can be written as `OLD >> NEW`.
6. Pick and order the columns, then **Copy rows** and paste into Excel or Google Sheets.

## Running it

`index.html` is the whole app. It is built to run as a Claude artifact:

- **Reading tech packs** uses Claude through the artifact's `sample` capability (with images).
- **Suppliers and PIC** and the **Localization list** are kept in the artifact's shared database (`db` capability), so everyone with access sees the same lists.

Opened as a plain web page outside Claude, editing and copying still work, but reading tech packs is unavailable and the two lists are saved only in that browser.

PDFs are opened in the browser with pdf.js 3.11.174 from cdnjs.
