// Turns an uploaded PDF, Word or text file into plain text, in the browser.
// The PDF and Word readers are large, so they load only when someone needs them.
/* global pdfjsLib, mammoth */
const loadScript = (u) =>
  new Promise((ok, no) => {
    const s = document.createElement('script');
    s.src = 'vendor/' + u;
    s.onload = ok;
    s.onerror = () => {
      s.remove();
      no(Error('net'));
    };
    document.head.append(s);
  });
/**
 * A table cell that wraps in a PDF arrives as several separate lines.
 * This puts each table row back together, using the x position of each cell.
 * Rows are {y, h, c: [{x, s}]}: vertical position, height, and cells.
 */
export function joinRows(rows) {
  const DT = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+\d|\d\/\d|\d-\d+-\d/i,
    txt = (r) => r.c.map((c) => c.s).join(' '),
    out = [],
    blocks = [];
  for (const r of rows) {
    const b = blocks.at(-1),
      p = b?.at(-1);
    p && p.y - r.y <= 1.35 * Math.max(p.h, r.h) ? b.push(r) : blocks.push([r]);
  }
  const mix = (l) => {
    const c = [];
    for (const r of l)
      for (const q of r.c) {
        const k = c.find((z) => Math.abs(z.x - q.x) < 8);
        k ? (k.s += ' ' + q.s) : c.push({ ...q });
      }
    return { c: c.sort((a, b) => a.x - b.x) };
  };
  for (const b of blocks) {
    if (
      b.length < 2 ||
      (!b.some((r) => r.c.length > 1) && b.every((r) => Math.abs(r.c[0].x - b[0].c[0].x) < 8))
    ) {
      out.push(...b);
      continue;
    }
    if (
      b.filter((r) => DT.test(txt(r))).length < 2 &&
      b.filter((r) => /\d\s*%|\d\s*(pts|points)|\|?\s\d+$/i.test(txt(r))).length < 2
    ) {
      out.push(mix(b));
      continue;
    }
    const left = Math.min(...b.map((r) => r.c[0].x));
    let cur = [];
    const done = () => {
      if (cur.length) out.push(mix(cur));
      cur = [];
    };
    for (const r of b) {
      if (
        r.c[0].x - left < 8 ||
        (DT.test(txt(r)) && cur.some((q) => DT.test(txt(q)))) ||
        /\d\s*%/.test(txt(r))
      )
        done();
      cur.push(r);
    }
    done();
  }
  return out;
}

export async function readDocument(f) {
  if (/\.pdf$/i.test(f.name)) {
    if (!window.pdfjsLib) await loadScript('pdf.min.js');
    if (!window.pdfjsWorker) await loadScript('pdf.worker.min.js');
    const d = await pdfjsLib.getDocument({ data: await f.arrayBuffer(), isEvalSupported: false })
      .promise;
    let out = '';
    for (let n = 1; n <= d.numPages; n++) {
      const rows = [];
      for (const i of (await (await d.getPage(n)).getTextContent()).items) {
        if (!i.str.trim()) continue;
        const x = i.transform[4],
          y = i.transform[5];
        let row = rows.find((r) => Math.abs(r.y - y) < 3);
        if (!row) rows.push((row = { y, h: 0, t: [] }));
        row.h = Math.max(row.h, Math.abs(i.transform[3]) || 10);
        row.t.push({ x, s: i.str, e: x + i.width });
      }
      rows.sort((a, b) => b.y - a.y);
      for (const r of rows) {
        r.t.sort((a, b) => a.x - b.x);
        r.c = [];
        let e = null;
        for (const t of r.t) {
          if (e === null || t.x - e > 14) r.c.push({ x: t.x, s: t.s });
          else r.c.at(-1).s += (t.x - e > 1 ? ' ' : '') + t.s;
          e = t.e;
        }
      }
      out +=
        joinRows(rows)
          .map((r) => r.c.map((c) => c.s).join(' | '))
          .join('\n') + '\n';
    }
    return out;
  }
  if (/\.docx$/i.test(f.name)) {
    if (!window.mammoth) await loadScript('mammoth.browser.min.js');
    const doc = new DOMParser().parseFromString(
      (await mammoth.convertToHtml({ arrayBuffer: await f.arrayBuffer() })).value.replace(
        /<br ?\/?>/g,
        ' ',
      ),
      'text/html',
    );
    return [...doc.querySelectorAll('tr,p,li,h1,h2,h3,h4')]
      .filter((e) => e.matches('tr') || !e.closest('tr'))
      .map((e) =>
        e.matches('tr')
          ? [...e.cells]
              .map((c) => [...c.childNodes].map((n) => n.textContent).join(' '))
              .join(' | ')
          : e.textContent,
      )
      .join('\n');
  }
  if (/\.(txt|md)$/i.test(f.name)) return f.text();
  throw Error('type');
}
