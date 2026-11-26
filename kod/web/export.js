/* PFU Studio — local DOCX and searchable Unicode PDF export.
 * No remote resources, telemetry, bitmap pages or print-dialog dependency.
 * Public API: PFUExport.exportDocx(model), PFUExport.exportPdf(model).
 */
(function (global) {
  'use strict';

  const scriptURL = typeof document !== 'undefined' && document.currentScript && document.currentScript.src;
  const assetBase = scriptURL ? new URL('.', scriptURL).href :
    (typeof location !== 'undefined' ? new URL('.', location.href).href : '');
  const loadedScripts = new Map();
  let fontPromise;
  const enc = new TextEncoder();

  function text(value) { return value == null ? '' : String(value); }
  function clean(value) { return text(value).replace(/\r\n?/g, '\n').replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, ''); }
  function runs(value) {
    if (typeof value === 'string') return [{ text: clean(value) }];
    const source = Array.isArray(value) ? value : (value && value.runs) || [];
    return source.map(run => ({ text: clean(run.text), bold: !!run.bold, italic: !!run.italic }));
  }
  function runText(value) { return runs(value).map(run => run.text).join(''); }
  function normalizedModel(input) {
    const m = input && typeof input === 'object' ? input : {};
    return {
      title: clean(m.title || 'Program funkcjonalno-użytkowy'),
      subtitle: clean(m.subtitle), projectName: clean(m.projectName),
      client: clean(m.client), location: clean(m.location), date: clean(m.date),
      version: clean(m.version), draft: !!m.draft,
      sections: Array.isArray(m.sections) ? m.sections : []
    };
  }
  function metadata(m) {
    return [['Zamawiający', m.client], ['Lokalizacja', m.location], ['Data', m.date], ['Wersja', m.version]]
      .filter(pair => pair[1]);
  }
  function loadScript(relative) {
    if (loadedScripts.has(relative)) return loadedScripts.get(relative);
    const promise = new Promise((resolve, reject) => {
      if (typeof document === 'undefined') return reject(new Error('Brak środowiska przeglądarki do załadowania pliku ' + relative));
      const element = document.createElement('script');
      element.src = new URL(relative, api.baseUrl || assetBase).href;
      element.onload = resolve;
      element.onerror = () => reject(new Error('Nie można odczytać lokalnego pliku ' + relative));
      document.head.appendChild(element);
    });
    loadedScripts.set(relative, promise);
    return promise;
  }
  function base64Bytes(value) {
    const binary = global.atob(value);
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
    return out;
  }
  async function fontBytes() {
    if (global.PFUEmbeddedFonts) return [base64Bytes(global.PFUEmbeddedFonts.regular), base64Bytes(global.PFUEmbeddedFonts.bold)];
    try {
      const values = await Promise.all(['LiberationSans-Regular.ttf', 'LiberationSans-Bold.ttf'].map(async name => {
        const response = await global.fetch(new URL('fonts/' + name, api.baseUrl || assetBase).href);
        if (!response.ok) throw new Error('Odczyt czcionki: ' + response.status);
        return new Uint8Array(await response.arrayBuffer());
      }));
      return values;
    } catch (_) {
      // Script assets also work when a browser forbids fetch() for file:// URLs.
      await loadScript('export-fonts.js');
      if (!global.PFUEmbeddedFonts) throw new Error('Brak lokalnych czcionek PDF. Sprawdź kompletność folderu aplikacji.');
      return [base64Bytes(global.PFUEmbeddedFonts.regular), base64Bytes(global.PFUEmbeddedFonts.bold)];
    }
  }

  function columnFractions(headers, rows) {
    const count = Math.max(1, headers.length, ...rows.map(row => row.length));
    const weights = Array.from({ length: count }, (_, col) => {
      const lengths = [runText(headers[col] || '').length, ...rows.slice(0, 30).map(row => runText(row[col] || '').length)];
      const mean = lengths.reduce((sum, size) => sum + size, 0) / lengths.length;
      return Math.min(3.5, Math.max(1, Math.sqrt(Math.max(1, mean)) / 3));
    });
    const sum = weights.reduce((a, b) => a + b, 0);
    return weights.map(weight => weight / sum);
  }

  async function exportDocx(input) {
    if (!global.docx) await loadScript('vendor/docx.js');
    const d = global.docx;
    if (!d || !d.Packer) throw new Error('Nie można uruchomić modułu eksportu Word.');
    const m = normalizedModel(input);
    const contentWidth = 10106;
    const makeRuns = (run, size) => clean(run.text).split('\n').map((part, index) => new d.TextRun({
      text: part, ...(index ? { break: 1 } : {}), bold: !!run.bold, italics: !!run.italic,
      font: 'Arial', color: '000000', size: size || 22
    }));
    const paragraph = (rs, opts) => new d.Paragraph({
      children: runs(rs).flatMap(run => makeRuns(run)),
      spacing: { after: 100, line: 276 }, widowControl: true, ...(opts || {})
    });
    const children = [];
    children.push(new d.Paragraph({ children: makeRuns({ text: m.title, bold: true }, 44), style: 'Title', spacing: { after: 200 }, keepNext: true }));
    if (m.subtitle) children.push(paragraph([{ text: m.subtitle }], { keepNext: true, spacing: { after: 120 } }));
    if (m.projectName && m.projectName !== m.title) children.push(paragraph([{ text: m.projectName, bold: true }], { keepNext: true }));
    if (m.draft) children.push(paragraph([{ text: 'WERSJA ROBOCZA', bold: true }], { keepNext: true }));
    for (const [label, value] of metadata(m)) children.push(paragraph([{ text: label + ': ', bold: true }, { text: value }]));

    const grayBorder = { style: d.BorderStyle.SINGLE, size: 4, color: 'D9D9D9' };
    const cellBorders = { top: grayBorder, bottom: grayBorder, left: grayBorder, right: grayBorder };
    for (const section of m.sections) {
      const sectionTitle = clean(section.title || section.id);
      if (sectionTitle) children.push(new d.Paragraph({
        children: makeRuns({ text: sectionTitle, bold: true }, 32), heading: d.HeadingLevel.HEADING_1,
        keepNext: true, spacing: { before: 300, after: 140 }
      }));
      for (const block of Array.isArray(section.blocks) ? section.blocks : []) {
        if (!block || block.type === 'note') continue;
        if (block.type === 'heading') {
          children.push(new d.Paragraph({ children: makeRuns({ text: clean(block.text), bold: true }, 24), heading: d.HeadingLevel.HEADING_2,
            keepNext: true, spacing: { before: 200, after: 100 } }));
        } else if (block.type === 'table') {
          const headers = Array.isArray(block.headers) ? block.headers : [];
          const rows = Array.isArray(block.rows) ? block.rows : [];
          const fractions = columnFractions(headers, rows);
          const widths = fractions.map(f => Math.floor(f * contentWidth));
          widths[widths.length - 1] += contentWidth - widths.reduce((a, b) => a + b, 0);
          const makeCell = (source, col, isHeader) => new d.TableCell({
            width: { size: widths[col], type: d.WidthType.DXA },
            margins: { top: 80, bottom: 80, left: 95, right: 95 },
            verticalAlign: d.VerticalAlign.CENTER, borders: cellBorders,
            ...(isHeader ? { shading: { fill: 'E9EEF2', type: d.ShadingType.CLEAR } } : {}),
            children: [new d.Paragraph({
              children: runs(source).flatMap(run => makeRuns({ ...run, bold: isHeader || run.bold }, 20)),
              spacing: { after: 0, before: 0, line: 240 }, widowControl: true
            })]
          });
          const tableRows = [];
          if (headers.length) tableRows.push(new d.TableRow({
            tableHeader: true, cantSplit: true,
            children: fractions.map((_, col) => makeCell(headers[col] || '', col, true))
          }));
          for (const row of rows) {
            // Keep ordinary rows together; exceptionally tall rows may flow to
            // another page instead of being clipped by Word or LibreOffice.
            const estimatedLines = Math.max(...fractions.map((_, col) => runText(row[col] || '')
              .split('\n').reduce((sum, line) => sum + Math.max(1, Math.ceil(line.length * 5 / Math.max(10, widths[col] / 20 - 10))), 0)));
            tableRows.push(new d.TableRow({
              cantSplit: estimatedLines < 48,
              children: fractions.map((_, col) => makeCell(row[col] || '', col, false))
            }));
          }
          if (tableRows.length) children.push(new d.Table({
            rows: tableRows, columnWidths: widths, layout: d.TableLayoutType.FIXED,
            width: { size: contentWidth, type: d.WidthType.DXA },
            borders: { ...cellBorders, insideHorizontal: grayBorder, insideVertical: grayBorder }
          }));
          children.push(new d.Paragraph({ children: [], spacing: { before: 0, after: 60 },
            run: { size: 2 } }));
        } else if (block.type === 'paragraph' || block.runs) {
          children.push(paragraph(block.runs || []));
        }
      }
    }
    const doc = new d.Document({
      creator: 'PFU Studio', title: m.title, subject: m.projectName,
      description: 'Program funkcjonalno-użytkowy', language: 'pl-PL',
      styles: {
        default: { document: { run: { font: 'Arial', size: 22, color: '000000' },
          paragraph: { spacing: { after: 100, line: 276 } } } },
        paragraphStyles: [
          { id: 'Title', name: 'Title', basedOn: 'Normal', next: 'Normal', quickFormat: true,
            run: { font: 'Arial', size: 44, bold: true, color: '000000' },
            paragraph: { keepNext: true, spacing: { before: 0, after: 200 } } },
          { id: 'Heading1', name: 'heading 1', basedOn: 'Normal', next: 'Normal', quickFormat: true,
            run: { font: 'Arial', size: 32, bold: true, color: '000000' },
            paragraph: { keepNext: true, outlineLevel: 0, spacing: { before: 300, after: 140 } } },
          { id: 'Heading2', name: 'heading 2', basedOn: 'Normal', next: 'Normal', quickFormat: true,
            run: { font: 'Arial', size: 24, bold: true, color: '000000' },
            paragraph: { keepNext: true, outlineLevel: 1, spacing: { before: 200, after: 100 } } }
        ]
      },
      sections: [{
        properties: { page: { size: { width: 11906, height: 16838 },
          margin: { top: 950, bottom: 950, left: 900, right: 900, header: 400, footer: 400 } } },
        footers: { default: new d.Footer({ children: [new d.Paragraph({
          alignment: d.AlignmentType.RIGHT, spacing: { after: 0 },
          children: [new d.TextRun({ text: 'Strona ', font: 'Arial', size: 18 }),
            new d.TextRun({ children: [d.PageNumber.CURRENT], font: 'Arial', size: 18 }),
            new d.TextRun({ text: ' z ', font: 'Arial', size: 18 }),
            new d.TextRun({ children: [d.PageNumber.TOTAL_PAGES], font: 'Arial', size: 18 })]
        })] }) },
        children
      }]
    });
    return new Uint8Array(await d.Packer.toArrayBuffer(doc));
  }

  // Minimal TrueType reader: cmap, head, hhea, hmtx, maxp, OS/2 and post.
  // Full font embedding avoids subset corruption and preserves Polish glyphs.
  class TTFont {
    constructor(bytes, name) {
      this.bytes = bytes; this.name = name;
      this.dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      const v = this.dv; this.tables = {};
      for (let i = 0; i < v.getUint16(4); i++) {
        const at = 12 + 16 * i;
        const tag = String.fromCharCode(...bytes.slice(at, at + 4));
        this.tables[tag] = v.getUint32(at + 8);
      }
      for (const required of ['head', 'hhea', 'hmtx', 'maxp', 'cmap']) {
        if (!this.tables[required]) throw new Error('Nieprawidłowa lokalna czcionka PDF: ' + required);
      }
      const head = this.tables.head, hhea = this.tables.hhea;
      this.units = v.getUint16(head + 18);
      this.scale = 1000 / this.units;
      this.bbox = [36, 38, 40, 42].map(x => Math.round(v.getInt16(head + x) * this.scale));
      this.ascent = Math.round(v.getInt16(hhea + 4) * this.scale);
      this.descent = Math.round(v.getInt16(hhea + 6) * this.scale);
      this.numHMetrics = v.getUint16(hhea + 34);
      this.numGlyphs = v.getUint16(this.tables.maxp + 4);
      this.charMap = this.readCmap();
      this.widthCache = new Map();
    }
    readCmap() {
      const v = this.dv, base = this.tables.cmap;
      let selected = null;
      for (let i = 0; i < v.getUint16(base + 2); i++) {
        const at = base + 4 + i * 8, platform = v.getUint16(at), encoding = v.getUint16(at + 2);
        const off = base + v.getUint32(at + 4), format = v.getUint16(off);
        if (format !== 4 && format !== 12) continue;
        const rank = (format === 12 ? 100 : 0) + (platform === 3 ? 10 : 0) + (encoding === 10 || encoding === 1 ? 1 : 0);
        if (!selected || rank > selected.rank) selected = { off, format, rank };
      }
      if (!selected) throw new Error('Czcionka PDF nie ma obsługiwanej mapy Unicode.');
      if (selected.format === 12) {
        const count = v.getUint32(selected.off + 12), start = selected.off + 16;
        return cp => {
          let lo = 0, hi = count - 1;
          while (lo <= hi) {
            const mid = (lo + hi) >> 1, at = start + mid * 12;
            const a = v.getUint32(at), b = v.getUint32(at + 4);
            if (cp < a) hi = mid - 1;
            else if (cp > b) lo = mid + 1;
            else return v.getUint32(at + 8) + cp - a;
          }
          return 0;
        };
      }
      const off = selected.off, count = v.getUint16(off + 6) / 2;
      const end = off + 14, start = end + 2 * count + 2;
      const delta = start + 2 * count, ranges = delta + 2 * count;
      return cp => {
        if (cp > 65535) return 0;
        for (let i = 0; i < count; i++) {
          if (cp > v.getUint16(end + i * 2)) continue;
          if (cp < v.getUint16(start + i * 2)) return 0;
          const dist = v.getUint16(ranges + i * 2), change = v.getInt16(delta + i * 2);
          if (!dist) return (cp + change) & 65535;
          const ptr = ranges + i * 2 + dist + 2 * (cp - v.getUint16(start + i * 2));
          if (ptr + 2 > v.byteLength) return 0;
          const glyph = v.getUint16(ptr);
          return glyph ? (glyph + change) & 65535 : 0;
        }
        return 0;
      };
    }
    widthOf(cp) {
      if (this.widthCache.has(cp)) return this.widthCache.get(cp);
      const glyph = this.charMap(cp), index = Math.min(glyph, this.numHMetrics - 1);
      const width = this.dv.getUint16(this.tables.hmtx + 4 * index) * this.scale;
      this.widthCache.set(cp, width);
      return width;
    }
    measure(value, size) {
      let total = 0;
      for (const ch of value) total += this.widthOf(ch.codePointAt(0));
      return total * size / 1000;
    }
  }
  async function fonts() {
    if (!fontPromise) fontPromise = fontBytes().then(bytes => [new TTFont(bytes[0], 'LiberationSans'), new TTFont(bytes[1], 'LiberationSans-Bold')]);
    try { return await fontPromise; }
    catch (err) { fontPromise = null; throw err; }
  }

  function wrapRuns(source, width, size, fs) {
    const result = [];
    let line = [], used = 0, pending = null;
    const append = (value, style) => {
      if (!value) return;
      const last = line[line.length - 1];
      if (last && last.bold === style.bold && last.italic === style.italic) last.text += value;
      else line.push({ text: value, bold: style.bold, italic: style.italic });
      used += fs[style.bold ? 1 : 0].measure(value, size);
    };
    const flush = force => {
      if (line.length || force) result.push(line);
      line = []; used = 0; pending = null;
    };
    for (const style of runs(source)) {
      for (const token of style.text.match(/\n|[^\S\n]+|[^\s]+/gu) || []) {
        if (token === '\n') { flush(true); continue; }
        if (/^\s+$/u.test(token)) { if (line.length) pending = style; continue; }
        const font = fs[style.bold ? 1 : 0];
        let prefix = pending ? fs[pending.bold ? 1 : 0].measure(' ', size) : 0;
        const tokenWidth = font.measure(token, size);
        if (line.length && used + prefix + tokenWidth > width + .01) { flush(false); prefix = 0; }
        if (tokenWidth <= width + .01) {
          if (pending && line.length) append(' ', pending);
          pending = null; append(token, style); continue;
        }
        // A long ID or URL must wrap rather than cross the right page margin.
        if (pending && line.length && used + prefix <= width) append(' ', pending);
        pending = null;
        for (const ch of token) {
          const charWidth = font.measure(ch, size);
          if (line.length && used + charWidth > width + .01) flush(false);
          append(ch, style);
        }
      }
    }
    flush(result.length === 0);
    return result;
  }

  class Layout {
    constructor(fs) {
      this.fs = fs; this.pageWidth = 595.276; this.pageHeight = 841.89;
      this.margin = 44.5; this.top = 49; this.bottom = 790;
      this.width = this.pageWidth - 2 * this.margin;
      this.pages = []; this.newPage();
    }
    newPage() { this.page = []; this.pages.push(this.page); this.y = this.top; }
    ensure(height) { if (this.y + height > this.bottom && this.y > this.top + .1) this.newPage(); }
    line(parts, x, y, size) {
      let at = x;
      for (const part of parts) {
        if (part.text) this.page.push({ kind: 'text', x: at, y: y + size, size,
          text: part.text, bold: !!part.bold, italic: !!part.italic });
        at += this.fs[part.bold ? 1 : 0].measure(part.text, size);
      }
    }
    paragraph(source, options) {
      const o = { size: 11, lineHeight: 14.5, before: 0, after: 6, keepNext: false, ...(options || {}) };
      const lines = wrapRuns(source, this.width, o.size, this.fs);
      if (o.keepNext) this.ensure(o.before + lines.length * o.lineHeight + o.after + (typeof o.keepNext === 'number' ? o.keepNext : 29));
      else this.ensure(o.before + Math.min(lines.length, 2) * o.lineHeight);
      if (this.y > this.top) this.y += o.before;
      let at = 0;
      while (at < lines.length) {
        let capacity = Math.floor((this.bottom - this.y + .01) / o.lineHeight);
        if (capacity < 1) { this.newPage(); continue; }
        const remaining = lines.length - at;
        if (remaining > capacity && remaining - capacity === 1 && capacity > 1) capacity--;
        const end = Math.min(lines.length, at + capacity);
        for (; at < end; at++) { this.line(lines[at], this.margin, this.y, o.size); this.y += o.lineHeight; }
        if (at < lines.length) this.newPage();
      }
      this.y += o.after;
    }
    heading(value, level, followingHeight = 29) {
      const large = level === 1;
      this.paragraph([{ text: clean(value), bold: true }], { size: large ? 16 : 12,
        lineHeight: large ? 20 : 16, before: large ? 15 : 10, after: large ? 8 : 5, keepNext: followingHeight || 29 });
    }
    openingHeight(blocks, start = 0) {
      // Keep a heading chain with the opening lines or the table header and first row.
      let height = 0;
      for (let i = start; i < blocks.length; i++) {
        const b = blocks[i];
        if (b.type === 'heading') {
          height += 10 + wrapRuns([{ text: clean(b.text), bold: true }], this.width, 12, this.fs).length * 16 + 5;
        } else if (b.type === 'table') {
          const headers = Array.isArray(b.headers) ? b.headers : [], rows = Array.isArray(b.rows) ? b.rows : [];
          if (!headers.length && !rows.length) continue;
          const fractions = columnFractions(headers, rows), size = fractions.length > 5 ? 9 : 10, lineHeight = size * 1.25, pad = 5;
          const rowHeight = (row, header) => Math.max(...fractions.map((fraction, col) => wrapRuns(runs(row[col] || '').map(r => ({ ...r, bold: header || r.bold })), Math.max(10, fraction * this.width - 2 * pad), size, this.fs).length)) * lineHeight + 2 * pad;
          return height + (headers.length ? rowHeight(headers, true) : 0) + (rows.length ? Math.min(rowHeight(rows[0], false), this.bottom - this.top - height - 80) : 0);
        } else if (b.type === 'paragraph' || b.runs) {
          return height + Math.min(2, wrapRuns(b.runs || [], this.width, 11, this.fs).length) * 14.5;
        }
      }
      return height + 29;
    }
    table(block) {
      const headers = Array.isArray(block.headers) ? block.headers : [];
      const rows = Array.isArray(block.rows) ? block.rows : [];
      if (!headers.length && !rows.length) return;
      const fractions = columnFractions(headers, rows);
      const widths = fractions.map(f => f * this.width), size = fractions.length > 5 ? 9 : 10;
      const lineHeight = size * 1.25, pad = 5;
      const prepare = (row, header) => fractions.map((_, i) => wrapRuns(runs(row[i] || '').map(run => ({ ...run, bold: header || run.bold })), Math.max(10, widths[i] - 2 * pad), size, this.fs));
      const head = headers.length ? prepare(headers, true) : null;
      const headerHeight = head ? Math.max(...head.map(lines => lines.length)) * lineHeight + pad * 2 : 0;
      if (headerHeight > this.bottom - this.top - 2 * lineHeight - pad * 2) throw new Error('Nagłówek tabeli jest zbyt długi, aby zmieścić go na stronie PDF. Skróć nagłówki kolumn.');
      const drawRow = (cells, offset, count, header) => {
        const height = count * lineHeight + pad * 2;
        let x = this.margin;
        for (let col = 0; col < cells.length; col++) {
          this.page.push({ kind: 'rect', x, y: this.y, width: widths[col], height, header });
          const lines = cells[col].slice(offset, offset + count);
          lines.forEach((line, n) => this.line(line, x + pad, this.y + pad + n * lineHeight, size));
          x += widths[col];
        }
        this.y += height;
      };
      const drawHeader = () => { if (head) drawRow(head, 0, Math.max(...head.map(lines => lines.length)), true); };
      this.ensure(headerHeight + (rows.length ? lineHeight + 2 * pad : 0));
      drawHeader();
      for (const row of rows) {
        const cells = prepare(row, false), total = Math.max(...cells.map(lines => lines.length));
        const fullHeight = total * lineHeight + 2 * pad;
        if (this.y + fullHeight > this.bottom && fullHeight <= this.bottom - this.top - headerHeight) {
          this.newPage(); drawHeader();
        }
        let offset = 0;
        while (offset < total) {
          let capacity = Math.floor((this.bottom - this.y - 2 * pad + .01) / lineHeight);
          if (capacity < 1) { this.newPage(); drawHeader(); continue; }
          capacity = Math.min(capacity, total - offset);
          drawRow(cells, offset, capacity, false);
          offset += capacity;
          if (offset < total) { this.newPage(); drawHeader(); }
        }
      }
      this.y += 9;
    }
  }

  function concat(parts) {
    const result = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
    let at = 0;
    for (const part of parts) { result.set(part, at); at += part.length; }
    return result;
  }
  const ascii = value => enc.encode(value);
  const number = value => (Math.round(value * 1000) / 1000).toString();
  function unicodeHex(value) {
    let out = '';
    for (let i = 0; i < value.length; i++) out += value.charCodeAt(i).toString(16).padStart(4, '0');
    return out.toUpperCase();
  }
  class PDFWriter {
    constructor() { this.objects = [null]; }
    reserve() { this.objects.push(null); return this.objects.length - 1; }
    add(value) { const id = this.reserve(); this.set(id, value); return id; }
    set(id, value) { this.objects[id] = typeof value === 'string' ? ascii(value) : value; }
    stream(bytes, entries) {
      return concat([ascii('<< /Length ' + bytes.length + (entries ? ' ' + entries : '') + ' >>\nstream\n'), bytes, ascii('\nendstream')]);
    }
    finish(root, info) {
      const parts = [ascii('%PDF-1.7\n'), new Uint8Array([37, 226, 227, 207, 211, 10])];
      const offsets = [0]; let length = parts[0].length + parts[1].length;
      for (let i = 1; i < this.objects.length; i++) {
        if (!this.objects[i]) throw new Error('Niekompletny obiekt PDF.');
        offsets.push(length);
        const data = concat([ascii(i + ' 0 obj\n'), this.objects[i], ascii('\nendobj\n')]);
        parts.push(data); length += data.length;
      }
      const xrefOffset = length;
      let xref = 'xref\n0 ' + this.objects.length + '\n0000000000 65535 f \n';
      for (let i = 1; i < offsets.length; i++) xref += String(offsets[i]).padStart(10, '0') + ' 00000 n \n';
      xref += 'trailer\n<< /Size ' + this.objects.length + ' /Root ' + root + ' 0 R /Info ' + info + ' 0 R >>\nstartxref\n' + xrefOffset + '\n%%EOF\n';
      parts.push(ascii(xref)); return concat(parts);
    }
  }
  function addFont(writer, font, usage) {
    const entries = [...usage.entries()].sort((a, b) => a[1] - b[1]);
    const map = new Uint8Array((entries.length + 1) * 2), widths = [];
    for (const [cp, cid] of entries) {
      const glyph = font.charMap(cp);
      map[cid * 2] = glyph >> 8; map[cid * 2 + 1] = glyph & 255;
      widths.push(Math.round(font.widthOf(cp)));
    }
    const file = writer.add(writer.stream(font.bytes, '/Length1 ' + font.bytes.length));
    const descriptor = writer.add('<< /Type /FontDescriptor /FontName /' + font.name + ' /Flags 32 /FontBBox [' + font.bbox.join(' ') +
      '] /ItalicAngle 0 /Ascent ' + font.ascent + ' /Descent ' + font.descent + ' /CapHeight ' + Math.round(font.ascent * .8) +
      ' /StemV ' + (font.name.includes('Bold') ? 120 : 80) + ' /FontFile2 ' + file + ' 0 R >>');
    const gid = writer.add(writer.stream(map));
    const descendant = writer.add('<< /Type /Font /Subtype /CIDFontType2 /BaseFont /' + font.name +
      ' /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor ' + descriptor +
      ' 0 R /CIDToGIDMap ' + gid + ' 0 R /DW 1000 /W [1 [' + widths.join(' ') + ']] >>');
    let cmap = '/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n/CMapName /PFUUnicode def\n/CMapType 2 def\n1 begincodespacerange\n<0000> <FFFF>\nendcodespacerange\n';
    for (let start = 0; start < entries.length; start += 100) {
      const group = entries.slice(start, start + 100);
      cmap += group.length + ' beginbfchar\n';
      for (const [cp, cid] of group) cmap += '<' + cid.toString(16).padStart(4, '0') + '> <' + unicodeHex(String.fromCodePoint(cp)) + '>\n';
      cmap += 'endbfchar\n';
    }
    cmap += 'endcmap\nCMapName currentdict /CMap defineresource pop\nend\nend\n';
    const toUnicode = writer.add(writer.stream(ascii(cmap)));
    return writer.add('<< /Type /Font /Subtype /Type0 /BaseFont /' + font.name + ' /Encoding /Identity-H /DescendantFonts [' + descendant + ' 0 R] /ToUnicode ' + toUnicode + ' 0 R >>');
  }

  async function exportPdf(input) {
    const m = normalizedModel(input), fs = await fonts(), layout = new Layout(fs);
    layout.paragraph([{ text: m.title, bold: true }], { size: 22, lineHeight: 27, after: 11, keepNext: true });
    if (m.subtitle) layout.paragraph([{ text: m.subtitle }], { size: 12, lineHeight: 16, after: 8, keepNext: true });
    if (m.projectName && m.projectName !== m.title) layout.paragraph([{ text: m.projectName, bold: true }]);
    if (m.draft) layout.paragraph([{ text: 'WERSJA ROBOCZA', bold: true }], { size: 10, lineHeight: 14 });
    for (const [label, value] of metadata(m)) layout.paragraph([{ text: label + ': ', bold: true }, { text: value }]);
    for (const section of m.sections) {
      const blocks = (Array.isArray(section.blocks) ? section.blocks : []).filter(block => block && block.type !== 'note');
      if (section.title || section.id) layout.heading(section.title || section.id, 1, layout.openingHeight(blocks));
      for (let i = 0; i < blocks.length; i++) {
        const block = blocks[i];
        if (block.type === 'heading') layout.heading(block.text, 2, layout.openingHeight(blocks, i + 1));
        else if (block.type === 'table') layout.table(block);
        else if (block.type === 'paragraph' || block.runs) layout.paragraph(block.runs || []);
      }
    }
    const count = layout.pages.length, usage = [new Map(), new Map()];
    const warnings = new Set();
    for (let i = 0; i < count; i++) {
      const page = layout.pages[i];
      const header = m.draft ? 'PROGRAM FUNKCJONALNO-UŻYTKOWY · WERSJA ROBOCZA' : 'PROGRAM FUNKCJONALNO-UŻYTKOWY';
      page.push({ kind: 'text', text: header, x: layout.margin, y: 26, size: 8, bold: false });
      const footer = 'Strona ' + (i + 1) + ' z ' + count;
      page.push({ kind: 'text', text: footer, x: layout.pageWidth - layout.margin - fs[0].measure(footer, 9), y: 816, size: 9, bold: false });
      for (const item of page) {
        if (item.kind !== 'text') continue;
        const index = item.bold ? 1 : 0, map = usage[index];
        for (const ch of item.text) {
          const cp = ch.codePointAt(0);
          if (!map.has(cp)) map.set(cp, map.size + 1);
          if (fs[index].charMap(cp) === 0) warnings.add('Brak glifu czcionki PDF: ' + ch + ' (U+' + cp.toString(16).toUpperCase() + ')');
        }
      }
    }
    api.lastWarnings = [...warnings];
    // Never silently publish a PDF with missing content.
    if (warnings.size) throw new Error('Eksport PDF wymaga zastąpienia znaków nieobsługiwanych przez czcionkę: ' + [...warnings].slice(0, 8).join('; '));
    if (usage.some(map => map.size > 65534)) throw new Error('Dokument zawiera zbyt wiele różnych znaków dla eksportu PDF.');
    const writer = new PDFWriter(), root = writer.reserve(), pagesId = writer.reserve();
    const fontIds = fs.map((font, i) => addFont(writer, font, usage[i]));
    const pageIds = [];
    for (const page of layout.pages) {
      const operations = [];
      for (const item of page) {
        if (item.kind === 'rect') {
          const coords = [item.x, layout.pageHeight - item.y - item.height, item.width, item.height].map(number).join(' ');
          operations.push('q ' + (item.header ? '0.914 0.933 0.949' : '1 1 1') + ' rg 0.85 0.85 0.85 RG 0.4 w ' + coords + ' re B Q');
        } else {
          const fi = item.bold ? 1 : 0;
          let code = '';
          for (const ch of item.text) code += usage[fi].get(ch.codePointAt(0)).toString(16).padStart(4, '0');
          operations.push('BT 0 g /F' + fi + ' ' + number(item.size) + ' Tf 1 0 ' + (item.italic ? '0.2126' : '0') + ' 1 ' + number(item.x) + ' ' + number(layout.pageHeight - item.y) + ' Tm <' + code + '> Tj ET');
        }
      }
      const stream = writer.add(writer.stream(ascii(operations.join('\n'))));
      pageIds.push(writer.add('<< /Type /Page /Parent ' + pagesId + ' 0 R /MediaBox [0 0 ' + number(layout.pageWidth) + ' ' + number(layout.pageHeight) + '] /Resources << /Font << /F0 ' + fontIds[0] + ' 0 R /F1 ' + fontIds[1] + ' 0 R >> >> /Contents ' + stream + ' 0 R >>'));
    }
    writer.set(pagesId, '<< /Type /Pages /Count ' + pageIds.length + ' /Kids [' + pageIds.map(id => id + ' 0 R').join(' ') + '] >>');
    writer.set(root, '<< /Type /Catalog /Pages ' + pagesId + ' 0 R /Lang (pl-PL) >>');
    const info = writer.add('<< /Title <FEFF' + unicodeHex(m.title) + '> /Subject <FEFF' + unicodeHex(m.projectName) + '> /Creator (PFU Studio) /Producer (PFU Studio Unicode PDF) >>');
    return writer.finish(root, info);
  }

  const api = { exportDocx, exportPdf, lastWarnings: [], baseUrl: assetBase };
  global.PFUExport = api;
})(typeof window !== 'undefined' ? window : globalThis);
