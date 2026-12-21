/* Offline footwear tech-pack BOM parser (spatial PDF text + OCR bounding boxes + raw text) */
(function (root) {
  'use strict';

  const NON_COMPONENT_WORDS = new Set([
    'MM', 'CM', 'YD', 'YDS', 'M', 'G', 'OZ', 'GSM', 'PSI', 'KG', 'LB',
    'FALL', 'SPRING', 'SUMMER', 'WINTER', 'HOLIDAY', 'FA', 'SP', 'SU', 'HO',
    'PAGE', 'OF', 'DATE', 'REV', 'VERSION', 'SIZE', 'QTY', 'TOTAL'
  ]);

  const MATERIAL_ONLY_START = /^(?:SPLIT\s+SUEDE|FULL\s*GRAIN|NUBUCK|SUEDE|MESH|FOAM|EVA|TPU|RUBBER|CANVAS|JERSEY|TRICOT|SCREENPRINT|EMBROIDERY|HEAT\s*TRANSFER|NO\s*SEW|[A-Z]{2,5}-\d{4}-)|\bNO\s+DYE\b|\b\d+(?:\.\d+)?\s*IN\b/i;
  const MATERIAL_HINTS = /\b(MM|GSM|OZ|YD|SUEDE|LEATHER|MESH|FOAM|EVA|TPU|RUBBER|NYLON|POLY|POLYESTER|CANVAS|JERSEY|TRICOT|SYNTHETIC|TEXTILE|WEBBING|LACE|EYELET|THREAD|ADHESIVE|BACKER|LINING|INNERSOLE|OUTSOLE|MIDSOLE|COUNTER|BOX\s*TOE|MICROFIBER|NUBUCK|SPLIT|FULL\s*GRAIN|KNIT)\b/i;
  const COUNTRY_LIST_RE = /\([A-Z]{2}(?:\/[A-Z]{2})+\)/g;
  const LEGACY_RE = /^(?:LEGACY|OLD\s*CODE|REF)\s*[:#]?\s*[A-Z0-9-]+$/i;
  const MAT_CODE_RE = /(?:FLEX\s*:\s*|MAT(?:ERIAL)?\s*CODE\s*[:#]?\s*)?\b([A-Z]{2,5}-\d{5,10})\b(?![-\w])/i;
  const COLOR_CODE_RE = /\b(\d{2,4}-\d{2,4}-\d{2,4})\b/;
  const PANTONE_RE = /\b((?:PMS|TPX|TCX|PANTONE)\s*[A-Z0-9-]+)\b/i;
  const SHORT_COLOR_CODE_RE = /(?:^|[\s\/])(\d{3,4}[A-Z]?)$/;

  function norm(s) {
    return String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  }

  function cleanText(s) {
    return String(s || '').replace(/\s+/g, ' ').trim();
  }

  function isHeaderCandidate(text) {
    const t = cleanText(text);
    const m = t.match(/^(\d{2,4})\s+([A-Z][A-Za-z0-9\s\/\-\(\)&\.+'"]{1,50})$/);
    if (!m) return null;
    const no = m[1];
    const comp = cleanText(m[2]);
    if (no.length === 4 && Number(no) >= 1990 && Number(no) <= 2099) return null; // year
    const words = comp.split(/\s+/);
    if (words.every(w => NON_COMPONENT_WORDS.has(w.toUpperCase()))) return null;
    if (!/[A-Z]{2,}/.test(comp)) return null;
    if (COLOR_CODE_RE.test(t) && !/[A-Z]{3,}/.test(comp)) return null;
    return { no, component: comp.toUpperCase() };
  }

  /* Group positioned text items into visual line segments without merging across column gaps */
  function buildLines(items) {
    const valid = items
      .map(it => ({
        text: String(it.text || '').replace(/\s+/g, ' ').trim(),
        x: Number(it.x) || 0,
        y: Number(it.y) || 0,
        w: Math.max(1, Number(it.w) || 0),
        h: Math.max(6, Number(it.h) || 10)
      }))
      .filter(it => it.text.length > 0);

    if (!valid.length) return [];

    valid.sort((a, b) => a.y - b.y || a.x - b.x);

    const bands = [];
    for (const it of valid) {
      const cy = it.y + it.h / 2;
      let band = null;
      for (let i = bands.length - 1; i >= 0; i--) {
        const b = bands[i];
        if (Math.abs(cy - b.cy) <= Math.max(4, Math.min(it.h, b.h) * 0.6)) {
          band = b;
          break;
        }
        if (cy - b.cy > 30) break;
      }
      if (!band) {
        bands.push({ cy, h: it.h, items: [it] });
      } else {
        band.items.push(it);
        band.cy = (band.cy * (band.items.length - 1) + cy) / band.items.length;
        band.h = Math.max(band.h, it.h);
      }
    }

    const lines = [];
    for (const band of bands) {
      band.items.sort((a, b) => a.x - b.x);
      let seg = [band.items[0]];
      for (let i = 1; i < band.items.length; i++) {
        const prev = seg[seg.length - 1];
        const curr = band.items[i];
        const avgChar = Math.max(4, prev.w / Math.max(1, prev.text.length));
        const gap = curr.x - (prev.x + prev.w);
        if (gap > Math.max(14, avgChar * 2.8)) {
          lines.push(mergeSeg(seg));
          seg = [curr];
        } else {
          seg.push(curr);
        }
      }
      lines.push(mergeSeg(seg));
    }

    // Merge split "010" + "TIP" headers if they sit on the same row within a short gap
    const merged = [];
    for (let i = 0; i < lines.length; i++) {
      const cur = lines[i];
      const nxt = lines[i + 1];
      if (
        nxt &&
        /^\d{2,4}$/.test(cur.text) &&
        Math.abs((cur.y + cur.h / 2) - (nxt.y + nxt.h / 2)) <= Math.max(6, cur.h * 0.6) &&
        nxt.x - cur.right >= 0 &&
        nxt.x - cur.right <= 60 &&
        isHeaderCandidate(cur.text + ' ' + nxt.text)
      ) {
        merged.push(mergeSeg([cur, nxt]));
        i++;
      } else {
        merged.push(cur);
      }
    }
    return merged;
  }

  function mergeSeg(seg) {
    const x = Math.min(...seg.map(s => s.x));
    const y = Math.min(...seg.map(s => s.y));
    const right = Math.max(...seg.map(s => s.x + s.w));
    const bottom = Math.max(...seg.map(s => s.y + s.h));
    return {
      text: cleanText(seg.map(s => s.text).join(' ')),
      x,
      y,
      w: right - x,
      h: bottom - y,
      right,
      bottom
    };
  }

  function matchKnownSupplier(lineText, knownSuppliers) {
    const nLine = norm(lineText);
    if (!nLine || !knownSuppliers || !knownSuppliers.length) return false;
    return knownSuppliers.some(s => {
      const p = norm(s.pack);
      const t = norm(s.tracker);
      return (p && (nLine === p || nLine.startsWith(p) || p.startsWith(nLine))) ||
             (t && (nLine === t || nLine.startsWith(t) || t.startsWith(nLine)));
    });
  }

  function cleanSupplier(s) {
    return cleanText(
      String(s || '')
        .replace(COUNTRY_LIST_RE, '')
        .replace(/\s*\/\s*$/, '')
        .replace(/\s+\d+(?:\.\d+)?(?:\s*-\s*\d+(?:\.\d+)?)?\s*MM$/i, '')
    ).toUpperCase();
  }

  function parseBoxLines(rawLines, header, knownSuppliers) {
    const lines = rawLines
      .map(l => cleanText(String(l || '').replace(COUNTRY_LIST_RE, '')))
      .filter(Boolean)
      .filter(l => !LEGACY_RE.test(l) && !/^[-_=]+$/.test(l) && !/^\(\s*[A-Z]{1,3}\s*\)$/i.test(l));

    let code = '';
    const afterCode = [];
    for (const l of lines) {
      const m = l.match(MAT_CODE_RE);
      if (m) {
        if (!code) code = m[1].toUpperCase();
        const rem = cleanText(l.replace(m[0], '').replace(/^[:\/\-\s]+|[:\/\-\s]+$/g, ''));
        if (rem && !/^(FLEX|CODE|MAT|MATERIAL)$/i.test(rem)) afterCode.push(rem);
      } else {
        afterCode.push(l);
      }
    }

    // Extract color + colorCode from the bottom 1-2 lines
    let color = '';
    let colorCode = '';
    const body = [...afterCode];

    if (body.length && /^VENDOR\s*COLOR$/i.test(body[body.length - 1])) {
      body.pop();
    }

    if (body.length) {
      const last = body[body.length - 1];
      const ccMatch = last.match(COLOR_CODE_RE) || last.match(PANTONE_RE);
      if (ccMatch) {
        colorCode = ccMatch[1].toUpperCase();
        const remColor = cleanText(
          last
            .replace(ccMatch[0], '')
            .replace(/\b(?:COLORO|COLOR\s*CODE|COLOR)\s*:\s*/gi, '')
            .replace(/\(\s*[A-Z]{1,3}\s*\)/gi, '')
            .replace(/[\/|:]+$/, '')
            .replace(/^[\/|:]+/, '')
        );
        body.pop();
        const looksLikeLabel = !remColor || /^[CO0][A-Z0-9.:]{1,7}$/i.test(remColor) || (remColor.length <= 7 && !/\s/.test(remColor) && /[.:]$/.test(remColor));
        if (!looksLikeLabel) {
          color = remColor.toUpperCase();
        } else if (body.length >= 2) {
          // Color name was on the line right above the color code
          const prev = body[body.length - 1];
          if (!MATERIAL_HINTS.test(prev) && !matchKnownSupplier(prev, knownSuppliers)) {
            color = body.pop().toUpperCase();
          } else if (remColor && !/^[CO0][A-Z0-9.:]{1,7}$/i.test(remColor)) {
            color = remColor.toUpperCase();
          }
        } else if (remColor && !/^[CO0][A-Z0-9.:]{1,7}$/i.test(remColor)) {
          color = remColor.toUpperCase();
        }
      } else if (/^(NO\s*DYE|UNBLEACHED|RAW|NATURAL|CLEAR|TRANSPARENT)(?:\s*\(\s*[A-Z]{1,3}\s*\))?$/i.test(last)) {
        color = cleanText(body.pop().replace(/\(\s*[A-Z]{1,3}\s*\)/gi, '')).toUpperCase();
      } else if (body.length >= 2) {
        const scMatch = last.match(SHORT_COLOR_CODE_RE);
        if (scMatch && !MATERIAL_HINTS.test(last)) {
          colorCode = scMatch[1].toUpperCase();
          color = cleanText(last.slice(0, scMatch.index)).toUpperCase();
          body.pop();
        }
      }
    }

    // Extract supplier (usually first line inside box, or matched from knownSuppliers)
    let supplier = '';
    if (body.length) {
      const knownIdx = body.findIndex(l => matchKnownSupplier(l, knownSuppliers));
      if (knownIdx === 0) {
        supplier = cleanSupplier(body.shift());
      } else if (knownIdx > 0 && knownIdx <= 1) {
        supplier = cleanSupplier(body.splice(knownIdx, 1)[0]);
      } else if (body.length >= 2 && !MATERIAL_ONLY_START.test(body[0])) {
        supplier = cleanSupplier(body.shift());
      }
    }

    const material = body.length ? body[0].toUpperCase() : '';
    const details = body.length > 1 ? body.slice(1).join(' ').toUpperCase() : '';

    return {
      no: header.no,
      component: header.component,
      supplier,
      material,
      details,
      code,
      color,
      colorCode
    };
  }

  function parseGrid(lines, pageWidth, pageHeight, knownSuppliers) {
    const anchors = [];
    for (const l of lines) {
      const h = isHeaderCandidate(l.text);
      if (h) anchors.push({ ...l, ...h });
    }
    if (!anchors.length) return [];

    // Sort top-to-bottom, left-to-right
    anchors.sort((a, b) => a.y - b.y || a.x - b.x);

    const results = [];
    for (let i = 0; i < anchors.length; i++) {
      const a = anchors[i];
      const left = Math.max(0, a.x - 16);

      // Nearest anchor to the right on roughly the same row
      let right = pageWidth;
      for (const b of anchors) {
        if (b !== a && Math.abs(b.y - a.y) < 40 && b.x > a.x + 20) {
          right = Math.min(right, b.x - 8);
        }
      }

      // Nearest anchor below in roughly the same column
      let bottom = pageHeight;
      for (const b of anchors) {
        if (b !== a && b.y > a.y + 20) {
          const bLeft = Math.max(0, b.x - 16);
          const overlapsX = bLeft < right && (b.x + 120) > left;
          if (overlapsX) {
            bottom = Math.min(bottom, b.y - 6);
          }
        }
      }

      const boxLines = lines
        .filter(l => {
          if (l === a) return false;
          const cx = l.x + Math.min(l.w / 2, 30);
          return cx >= left && cx < right && l.y > a.y + 2 && l.y < bottom;
        })
        .sort((l1, l2) => l1.y - l2.y || l1.x - l2.x)
        .map(l => l.text);

      results.push(parseBoxLines(boxLines, a, knownSuppliers));
    }

    return results.sort((a, b) => Number(a.no) - Number(b.no) || a.no.localeCompare(b.no));
  }

  function parseTable(lines) {
    // Group lines by row (y)
    const rows = [];
    for (const l of lines) {
      let row = rows.find(r => Math.abs(r.y - l.y) <= Math.max(6, l.h * 0.6));
      if (!row) {
        row = { y: l.y, segs: [] };
        rows.push(row);
      }
      row.segs.push(l);
    }
    rows.sort((a, b) => a.y - b.y);

    const COL_MAP = [
      { key: 'no', re: /^(NO\.?|ITEM|#)$/i },
      { key: 'component', re: /^(COMPONENT|PART(?:\s*NAME)?)$/i },
      { key: 'supplier', re: /^(SUPPLIER|VENDOR)$/i },
      { key: 'material', re: /^(MATERIAL(?:\s*DESC(?:RIPTION)?)?|DESCRIPTION)$/i },
      { key: 'code', re: /^(MAT(?:ERIAL)?\s*CODE|CODE|ID)$/i },
      { key: 'color', re: /^(COLO?R(?:\s*NAME)?)$/i },
      { key: 'colorCode', re: /^(COLO?R\s*CODE)$/i }
    ];

    let headerIdx = -1;
    let colDefs = [];
    for (let i = 0; i < Math.min(rows.length, 15); i++) {
      const segs = rows[i].segs.sort((a, b) => a.x - b.x);
      const matched = [];
      for (const s of segs) {
        for (const c of COL_MAP) {
          if (c.re.test(s.text)) {
            matched.push({ key: c.key, x: s.x, right: s.right });
            break;
          }
        }
      }
      if (matched.length >= 3 && matched.some(m => m.key === 'component' || m.key === 'material')) {
        headerIdx = i;
        colDefs = matched.sort((a, b) => a.x - b.x);
        break;
      }
    }
    if (headerIdx < 0) return [];

    const out = [];
    for (let i = headerIdx + 1; i < rows.length; i++) {
      const obj = { no: '', component: '', supplier: '', material: '', details: '', code: '', color: '', colorCode: '' };
      for (const s of rows[i].segs) {
        // Find closest column by x
        let best = colDefs[0];
        let bestDist = Infinity;
        for (const cd of colDefs) {
          const d = Math.abs(s.x - cd.x);
          if (d < bestDist) {
            bestDist = d;
            best = cd;
          }
        }
        obj[best.key] = cleanText((obj[best.key] ? obj[best.key] + ' ' : '') + s.text).toUpperCase();
      }
      if (obj.component || obj.material) out.push(obj);
    }
    return out;
  }

  function parsePageItems(items, pageWidth, pageHeight, knownSuppliers) {
    const lines = buildLines(items);
    if (!lines.length) return [];
    const grid = parseGrid(lines, pageWidth || 2000, pageHeight || 2000, knownSuppliers);
    if (grid.length) return grid;
    return parseTable(lines);
  }

  function parseRawText(text, knownSuppliers) {
    const rawLines = String(text || '').split(/\r?\n/).map(cleanText).filter(Boolean);
    const results = [];
    let curHeader = null;
    let curBody = [];
    for (const l of rawLines) {
      const h = isHeaderCandidate(l);
      if (h) {
        if (curHeader) results.push(parseBoxLines(curBody, curHeader, knownSuppliers));
        curHeader = h;
        curBody = [];
      } else if (curHeader) {
        curBody.push(l);
      }
    }
    if (curHeader) results.push(parseBoxLines(curBody, curHeader, knownSuppliers));
    return results;
  }

  const api = {
    buildLines,
    isHeaderCandidate,
    parseBoxLines,
    parseGrid,
    parseTable,
    parsePageItems,
    parseRawText
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    root.BOMParser = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
