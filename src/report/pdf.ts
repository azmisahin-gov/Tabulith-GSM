import fontkit from "@pdf-lib/fontkit";
import { PDFDocument, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import type { AnnexGroup, ReportModel, ReportSection, ReportTable, TableColumn, TocEntry } from "./types";

export interface PdfFonts {
  regular: Uint8Array;
  bold: Uint8Array;
}

const A4_PORTRAIT: [number, number] = [595.28, 841.89];
const A4_LANDSCAPE: [number, number] = [841.89, 595.28];
const MARGIN_X = 46;
const MARGIN_TOP = 64;
const MARGIN_BOTTOM = 52;

const COLORS = {
  ink: rgb(0.07, 0.1, 0.16),
  muted: rgb(0.38, 0.42, 0.49),
  line: rgb(0.78, 0.81, 0.85),
  headerFill: rgb(0.9, 0.92, 0.95),
  bandFill: rgb(0.965, 0.972, 0.985),
  accent: rgb(0.07, 0.13, 0.29),
  warning: rgb(0.55, 0.16, 0.11),
  warningFill: rgb(0.995, 0.945, 0.93),
  infoFill: rgb(0.94, 0.96, 0.99),
  bar: rgb(0.15, 0.28, 0.5),
  barAlt: rgb(0.35, 0.45, 0.62),
};

/**
 * Metin ölçümü ve satır sarma sonuçları önbelleğe alınır: ek dökümlerinde aynı
 * tarih, süre ve numara metinleri binlerce kez ölçülür.
 */
const WIDTH_CACHE = new Map<string, number>();
const WRAP_CACHE = new Map<string, string[]>();
const CACHE_LIMIT = 120_000;

function cachedWidth(font: PDFFont, fontKey: string, text: string, size: number): number {
  const key = `${fontKey}|${size}|${text}`;
  const cached = WIDTH_CACHE.get(key);
  if (cached !== undefined) return cached;
  const width = font.widthOfTextAtSize(text, size);
  if (WIDTH_CACHE.size > CACHE_LIMIT) WIDTH_CACHE.clear();
  WIDTH_CACHE.set(key, width);
  return width;
}

// eslint-disable-next-line no-control-regex -- PDF metnine yazılamayan kontrol karakterleri temizlenir.
const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

function sanitize(text: string): string {
  return text.replace(CONTROL_CHARS, " ").replace(/\u00A0/g, " ");
}

interface PageRecord {
  page: PDFPage;
  landscape: boolean;
  isCover: boolean;
}

interface TocReservation {
  pages: PageRecord[];
  perPage: number;
  startY: number;
}

class Layout {
  readonly doc: PDFDocument;
  readonly regular: PDFFont;
  readonly bold: PDFFont;
  readonly model: ReportModel;
  readonly pages: PageRecord[] = [];
  private current: PageRecord | null = null;
  y = 0;

  private constructor(doc: PDFDocument, regular: PDFFont, bold: PDFFont, model: ReportModel) {
    this.doc = doc;
    this.regular = regular;
    this.bold = bold;
    this.model = model;
  }

  static async create(model: ReportModel, fonts: PdfFonts): Promise<Layout> {
    const doc = await PDFDocument.create();
    doc.registerFontkit(fontkit);
    const regular = await doc.embedFont(fonts.regular, { subset: true });
    const bold = await doc.embedFont(fonts.bold, { subset: true });
    doc.setTitle(model.meta.fullTitle);
    doc.setSubject(model.meta.subtitle);
    doc.setCreator("Tabulith GSM");
    doc.setProducer("Tabulith GSM");
    if (model.meta.authorName !== null) doc.setAuthor(model.meta.authorName);
    return new Layout(doc, regular, bold, model);
  }

  get width(): number {
    return this.current?.page.getWidth() ?? A4_PORTRAIT[0];
  }

  get contentWidth(): number {
    return this.width - MARGIN_X * 2;
  }

  get bottom(): number {
    return MARGIN_BOTTOM;
  }

  get page(): PDFPage {
    if (!this.current) throw new Error("Sayfa oluşturulmadı.");
    return this.current.page;
  }

  get pageNumber(): number {
    return this.pages.length;
  }

  newPage(options: { landscape?: boolean; cover?: boolean } = {}): void {
    const landscape = options.landscape === true;
    const page = this.doc.addPage(landscape ? A4_LANDSCAPE : A4_PORTRAIT);
    this.current = { page, landscape, isCover: options.cover === true };
    this.pages.push(this.current);
    this.y = page.getHeight() - MARGIN_TOP;
  }

  ensureSpace(height: number): void {
    if (this.y - height < this.bottom) {
      this.newPage({ landscape: this.current?.landscape ?? false });
    }
  }

  text(
    value: string,
    options: {
      x?: number;
      y?: number;
      size?: number;
      bold?: boolean;
      color?: ReturnType<typeof rgb>;
      maxWidth?: number;
    } = {},
  ): void {
    const size = options.size ?? 9.5;
    const font = options.bold === true ? this.bold : this.regular;
    const x = options.x ?? MARGIN_X;
    const y = options.y ?? this.y;
    const text = sanitize(value);
    const color = options.color ?? COLORS.ink;
    if (options.maxWidth === undefined) {
      this.page.drawText(text, { x, y, size, font, color });
      return;
    }
    let cursor = y;
    for (const line of wrapText(text, font, size, options.maxWidth, options.bold === true ? "b" : "r")) {
      this.page.drawText(line, { x, y: cursor, size, font, color });
      cursor -= size * 1.35;
    }
  }

  paragraph(
    value: string,
    options: {
      size?: number;
      bold?: boolean;
      spacingAfter?: number;
      color?: ReturnType<typeof rgb>;
    } = {},
  ): void {
    const size = options.size ?? 9.5;
    const lineHeight = size * 1.45;
    const lines = wrapText(
      sanitize(value),
      options.bold === true ? this.bold : this.regular,
      size,
      this.contentWidth,
      options.bold === true ? "b" : "r",
    );
    for (const line of lines) {
      this.ensureSpace(lineHeight + 2);
      this.page.drawText(line, {
        x: MARGIN_X,
        y: this.y,
        size,
        font: options.bold === true ? this.bold : this.regular,
        color: options.color ?? COLORS.ink,
      });
      this.y -= lineHeight;
    }
    this.y -= options.spacingAfter ?? 6;
  }

  rule(color = COLORS.line, thickness = 0.6): void {
    this.page.drawLine({
      start: { x: MARGIN_X, y: this.y },
      end: { x: this.width - MARGIN_X, y: this.y },
      thickness,
      color,
    });
  }

  note(title: string, body: string, tone: "info" | "warning"): void {
    const size = 9;
    const lineHeight = size * 1.45;
    const padding = 8;
    const innerWidth = this.contentWidth - padding * 2;
    const bodyLines = wrapText(sanitize(body), this.regular, size, innerWidth, "r");
    const titleLines = title === "" ? [] : wrapText(sanitize(title), this.bold, size + 0.5, innerWidth, "b");
    const height = padding * 2 + titleLines.length * (size * 1.5) + bodyLines.length * lineHeight;
    this.ensureSpace(height + 8);
    const top = this.y;
    this.page.drawRectangle({
      x: MARGIN_X,
      y: top - height,
      width: this.contentWidth,
      height,
      color: tone === "warning" ? COLORS.warningFill : COLORS.infoFill,
      borderColor: tone === "warning" ? COLORS.warning : COLORS.line,
      borderWidth: 0.6,
    });
    let cursor = top - padding - size;
    for (const line of titleLines) {
      this.page.drawText(line, {
        x: MARGIN_X + padding,
        y: cursor,
        size: size + 0.5,
        font: this.bold,
        color: tone === "warning" ? COLORS.warning : COLORS.accent,
      });
      cursor -= size * 1.5;
    }
    for (const line of bodyLines) {
      this.page.drawText(line, {
        x: MARGIN_X + padding,
        y: cursor,
        size,
        font: this.regular,
        color: COLORS.ink,
      });
      cursor -= lineHeight;
    }
    this.y = top - height - 10;
  }

  table(table: ReportTable): void {
    const size = table.fontSize ?? (table.compact === true ? 7.2 : 7.8);
    const padding = 3.5;
    const lineHeight = size * 1.32;
    const widths = resolveWidths(table.columns, this.contentWidth);

    const headerLines = table.columns.map((column, index) =>
      wrapText(sanitize(column.header), this.bold, size, widths[index]! - padding * 2, "b"),
    );
    const headerHeight = Math.max(...headerLines.map((lines) => lines.length)) * lineHeight + padding * 2;

    if (table.caption !== undefined) {
      this.ensureSpace(headerHeight + 30);
      this.text(table.caption, { size: 8.5, bold: true, color: COLORS.muted });
      this.y -= 10;
    }

    const drawHeader = (): void => {
      const top = this.y;
      this.page.drawRectangle({
        x: MARGIN_X,
        y: top - headerHeight,
        width: this.contentWidth,
        height: headerHeight,
        color: COLORS.headerFill,
      });
      headerLines.forEach((lines, index) => {
        const column = table.columns[index]!;
        const x = columnX(widths, index) + padding;
        let cursor = top - padding - size;
        for (const line of lines) {
          const width = cachedWidth(this.bold, "b", line, size);
          const drawX =
            column.align === "right"
              ? x + (widths[index]! - padding * 2) - width
              : column.align === "center"
                ? x + (widths[index]! - padding * 2 - width) / 2
                : x;
          this.page.drawText(line, { x: drawX, y: cursor, size, font: this.bold, color: COLORS.accent });
          cursor -= lineHeight;
        }
      });
      this.y = top - headerHeight;
      this.page.drawLine({
        start: { x: MARGIN_X, y: this.y },
        end: { x: this.width - MARGIN_X, y: this.y },
        thickness: 0.7,
        color: COLORS.line,
      });
    };

    this.ensureSpace(headerHeight + lineHeight * 2 + 4);
    drawHeader();

    table.rows.forEach((row, rowIndex) => {
      const cells = table.columns.map((_, index) =>
        wrapText(sanitize(row[index] ?? ""), this.regular, size, widths[index]! - padding * 2, "r"),
      );
      const rowHeight = Math.max(...cells.map((lines) => lines.length)) * lineHeight + padding * 2;
      if (this.y - rowHeight < this.bottom) {
        this.newPage({ landscape: this.current?.landscape ?? false });
        drawHeader();
      }
      const emphasize = table.emphasizeRows?.includes(rowIndex) === true;
      const top = this.y;
      if (emphasize || rowIndex % 2 === 1) {
        this.page.drawRectangle({
          x: MARGIN_X,
          y: top - rowHeight,
          width: this.contentWidth,
          height: rowHeight,
          color: COLORS.bandFill,
        });
      }
      cells.forEach((lines, index) => {
        const column = table.columns[index]!;
        const cellWidth = widths[index]! - padding * 2;
        let cursor = top - padding - size;
        for (const line of lines) {
          const width = cachedWidth(this.regular, "r", line, size);
          const x = columnX(widths, index) + padding;
          const drawX =
            column.align === "right"
              ? x + cellWidth - width
              : column.align === "center"
                ? x + (cellWidth - width) / 2
                : x;
          this.page.drawText(line, { x: drawX, y: cursor, size, font: this.regular, color: COLORS.ink });
          cursor -= lineHeight;
        }
      });
      this.y = top - rowHeight;
      this.page.drawLine({
        start: { x: MARGIN_X, y: this.y },
        end: { x: this.width - MARGIN_X, y: this.y },
        thickness: 0.3,
        color: COLORS.line,
      });
    });
    this.y -= 12;
  }

  chart(chart: { title: string; items: { label: string; value: number }[]; unit: string; note?: string }): void {
    const rowHeight = 13;
    const titleHeight = 18;
    const height = titleHeight + chart.items.length * rowHeight + (chart.note === undefined ? 6 : 20);
    this.ensureSpace(height + 10);
    this.text(chart.title, { size: 9, bold: true, color: COLORS.accent });
    this.y -= 14;
    const labelWidth = 150;
    const valueWidth = 62;
    const barArea = this.contentWidth - labelWidth - valueWidth;
    const max = Math.max(1, ...chart.items.map((item) => item.value));
    chart.items.forEach((item, index) => {
      const label = truncate(sanitize(item.label), this.regular, 7.8, labelWidth - 6);
      this.page.drawText(label, { x: MARGIN_X, y: this.y - 8, size: 7.8, font: this.regular, color: COLORS.ink });
      const barWidth = Math.max(1, (item.value / max) * barArea);
      this.page.drawRectangle({
        x: MARGIN_X + labelWidth,
        y: this.y - 10,
        width: barWidth,
        height: 8,
        color: index % 2 === 0 ? COLORS.bar : COLORS.barAlt,
      });
      this.page.drawText(`${formatChartValue(item.value)} ${chart.unit}`, {
        x: MARGIN_X + labelWidth + barWidth + 5,
        y: this.y - 8,
        size: 7.5,
        font: this.regular,
        color: COLORS.muted,
      });
      this.y -= rowHeight;
    });
    if (chart.note !== undefined) {
      this.paragraph(chart.note, { size: 7.5, color: COLORS.muted, spacingAfter: 2 });
    }
    this.y -= 8;
  }

  async finish(): Promise<Uint8Array> {
    const total = this.pages.length;
    this.pages.forEach((record, index) => {
      const { page } = record;
      const width = page.getWidth();
      const headerStatus = this.model.meta.isFinal ? this.model.meta.title : "TEKNİK İNCELEME TASLAĞI — NİHAİ DEĞİL";
      if (!record.isCover) {
        const headerY = page.getHeight() - 34;
        const left = truncate(sanitize(this.model.meta.fullTitle), this.regular, 7.5, width - MARGIN_X * 2 - 170, "r");
        page.drawText(left, { x: MARGIN_X, y: headerY, size: 7.5, font: this.regular, color: COLORS.muted });
        const right = truncate(sanitize(headerStatus), this.bold, 7.5, 165, "b");
        page.drawText(right, {
          x: width - MARGIN_X - cachedWidth(this.bold, "b", right, 7.5),
          y: headerY,
          size: 7.5,
          font: this.bold,
          color: this.model.meta.isFinal ? COLORS.accent : COLORS.warning,
        });
        page.drawLine({
          start: { x: MARGIN_X, y: headerY - 6 },
          end: { x: width - MARGIN_X, y: headerY - 6 },
          thickness: 0.5,
          color: COLORS.line,
        });
      }
      const footerY = 30;
      page.drawLine({
        start: { x: MARGIN_X, y: footerY + 10 },
        end: { x: width - MARGIN_X, y: footerY + 10 },
        thickness: 0.4,
        color: COLORS.line,
      });
      const left = truncate(
        sanitize(`Dosya: ${this.model.meta.caseNumberLabel}`),
        this.regular,
        7.2,
        width / 2 - MARGIN_X - 60,
      );
      page.drawText(left, { x: MARGIN_X, y: footerY, size: 7.2, font: this.regular, color: COLORS.muted });
      const pageLabel = `Sayfa ${index + 1} / ${total}`;
      page.drawText(pageLabel, {
        x: (width - cachedWidth(this.regular, "r", pageLabel, 7.5)) / 2,
        y: footerY,
        size: 7.5,
        font: this.regular,
        color: COLORS.muted,
      });
      if (!this.model.meta.isFinal) {
        const draft = "TASLAK — NİHAİ DEĞİL";
        page.drawText(draft, {
          x: width - MARGIN_X - cachedWidth(this.regular, "r", draft, 7.2),
          y: footerY,
          size: 7.2,
          font: this.regular,
          color: COLORS.warning,
        });
      }
    });
    return this.doc.save();
  }
}

function formatChartValue(value: number): string {
  return value.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

function columnX(widths: readonly number[], index: number): number {
  let x = MARGIN_X;
  for (let cursor = 0; cursor < index; cursor += 1) x += widths[cursor] ?? 0;
  return x;
}

function resolveWidths(columns: readonly TableColumn[], total: number): number[] {
  const weightSum = columns.reduce((sum, column) => sum + column.width, 0);
  return columns.map((column) => (column.width / weightSum) * total);
}

function truncate(text: string, font: PDFFont, size: number, maxWidth: number, fontKey = "r"): string {
  if (cachedWidth(font, fontKey, text, size) <= maxWidth) return text;
  let result = text;
  while (result.length > 1 && cachedWidth(font, fontKey, `${result}…`, size) > maxWidth) {
    result = result.slice(0, -1);
  }
  return `${result}…`;
}

function breakLongWord(
  word: string,
  font: PDFFont,
  fontKey: string,
  size: number,
  maxWidth: number,
): string[] {
  const parts: string[] = [];
  let current = "";
  for (const char of word) {
    const candidate = current + char;
    if (cachedWidth(font, fontKey, candidate, size) > maxWidth && current !== "") {
      parts.push(current);
      current = char;
    } else {
      current = candidate;
    }
  }
  if (current !== "") parts.push(current);
  return parts;
}

export function wrapText(
  text: string,
  font: PDFFont,
  size: number,
  maxWidth: number,
  fontKey = "r",
): string[] {
  const clean = sanitize(text);
  const cacheKey = `${fontKey}|${size}|${Math.round(maxWidth)}|${clean}`;
  const cached = WRAP_CACHE.get(cacheKey);
  if (cached !== undefined) return cached;
  if (clean.trim() === "") return [""];
  const lines: string[] = [];
  for (const rawLine of clean.split(/\n/)) {
    const words = rawLine.split(/\s+/).filter((word) => word !== "");
    if (words.length === 0) {
      lines.push("");
      continue;
    }
    let current = "";
    for (const word of words) {
      const candidate = current === "" ? word : `${current} ${word}`;
      if (cachedWidth(font, fontKey, candidate, size) <= maxWidth) {
        current = candidate;
        continue;
      }
      if (current !== "") lines.push(current);
      if (cachedWidth(font, fontKey, word, size) > maxWidth) {
        const parts = breakLongWord(word, font, fontKey, size, maxWidth);
        const last = parts.pop() ?? "";
        lines.push(...parts);
        current = last;
      } else {
        current = word;
      }
    }
    if (current !== "") lines.push(current);
  }
  const result = lines.length === 0 ? [""] : lines;
  if (WRAP_CACHE.size > CACHE_LIMIT) WRAP_CACHE.clear();
  WRAP_CACHE.set(cacheKey, result);
  return result;
}

function drawCover(layout: Layout, model: ReportModel): void {
  const width = layout.width;
  const height = layout.page.getHeight();
  layout.page.drawRectangle({ x: 0, y: height - 8, width, height: 8, color: COLORS.accent });

  let y = height - 96;
  const center = (text: string, size: number, bold: boolean, color = COLORS.ink): void => {
    const font = bold ? layout.bold : layout.regular;
    const clean = sanitize(text);
    layout.page.drawText(clean, {
      x: (width - cachedWidth(font, bold ? "b" : "r", clean, size)) / 2,
      y,
      size,
      font,
      color,
    });
  };

  const authority = model.cover.fields.find((field) => field.label === "Görevlendiren merci");
  center("T.C.", 10, true, COLORS.muted);
  y -= 22;
  center(authority?.value ?? "", 13, true, authority?.missing === true ? COLORS.warning : COLORS.ink);
  y -= 54;

  for (const line of wrapText(model.meta.title, layout.bold, 20, width - MARGIN_X * 2 - 40, "b")) {
    center(line, 20, true, COLORS.accent);
    y -= 26;
  }
  y -= 4;
  for (const line of wrapText(model.meta.subtitle, layout.bold, 11, width - MARGIN_X * 2 - 60, "b")) {
    center(line, 11, true, COLORS.muted);
    y -= 16;
  }
  if (model.meta.anonymized) {
    const note = "Anonim değerlendirme nüshası — künye bilgileri, dosya adları ve iletişim numaraları kaldırılmıştır.";
    center(note, 8.2, false, COLORS.muted);
    y -= 14;
  }
  y -= 10;

  if (model.draft.isDraft) {
    const boxWidth = width - MARGIN_X * 2;
    const noticeLines = wrapText(
      "Bu belge teknik inceleme taslağıdır; bilirkişi son kontrolü tamamlanmadan nihai rapor olarak sunulamaz.",
      layout.regular,
      8.6,
      boxWidth - 20,
      "r",
    );
    const boxHeight = noticeLines.length * 12 + 16;
    layout.page.drawRectangle({
      x: MARGIN_X,
      y: y - boxHeight,
      width: boxWidth,
      height: boxHeight,
      color: COLORS.warningFill,
      borderColor: COLORS.warning,
      borderWidth: 0.8,
    });
    let cursor = y - 14;
    for (const line of noticeLines) {
      layout.page.drawText(line, { x: MARGIN_X + 10, y: cursor, size: 8.6, font: layout.regular, color: COLORS.warning });
      cursor -= 12;
    }
    y -= boxHeight + 20;
  }

  const labelWidth = 150;
  const fields = model.cover.fields.filter((field) => field.label !== "Görevlendiren merci");

  const drawField = (field: (typeof fields)[number]): void => {
    const valueFont = field.missing ? layout.bold : layout.regular;
    const valueLines = wrapText(
      field.value,
      valueFont,
      9,
      width - MARGIN_X * 2 - labelWidth - 40,
      field.missing ? "b" : "r",
    );
    const blockHeight = Math.max(valueLines.length, 1) * 12 + 6;
    layout.page.drawText(sanitize(field.label), {
      x: MARGIN_X + 20,
      y,
      size: 8.6,
      font: layout.bold,
      color: COLORS.muted,
    });
    let cursor = y;
    for (const line of valueLines) {
      layout.page.drawText(line, {
        x: MARGIN_X + 20 + labelWidth,
        y: cursor,
        size: 9,
        font: valueFont,
        color: field.missing ? COLORS.warning : COLORS.ink,
      });
      cursor -= 12;
    }
    layout.page.drawLine({
      start: { x: MARGIN_X + 20, y: y - blockHeight + 4 },
      end: { x: width - MARGIN_X - 20, y: y - blockHeight + 4 },
      thickness: 0.3,
      color: COLORS.line,
    });
    y -= blockHeight;
  };

  // Kapak bilgileri tek sayfaya sığmazsa hiçbir alan atlanmaz; devam sayfası
  // açılır ve dikey konum yeni sayfaya göre sıfırlanır.
  for (const field of fields) {
    const valueLines = wrapText(
      field.value,
      field.missing ? layout.bold : layout.regular,
      9,
      width - MARGIN_X * 2 - labelWidth - 40,
      field.missing ? "b" : "r",
    );
    const needed = Math.max(valueLines.length, 1) * 12 + 6;
    if (y - needed < 110) {
      layout.newPage();
      y = layout.y;
      layout.page.drawText("Kapak bilgileri (devam)", {
        x: MARGIN_X,
        y,
        size: 10,
        font: layout.bold,
        color: COLORS.accent,
      });
      layout.page.drawLine({
        start: { x: MARGIN_X, y: y - 6 },
        end: { x: width - MARGIN_X, y: y - 6 },
        thickness: 0.6,
        color: COLORS.line,
      });
      y -= 26;
    }
    drawField(field);
  }
}

/** İçindekiler sayfalarını ayırır; girdiler sonradan sayfa numaralarıyla yazılır. */
function reserveToc(layout: Layout, model: ReportModel): TocReservation {
  const lineHeight = 13;
  layout.newPage();
  layout.text("İÇİNDEKİLER", { size: 12.5, bold: true, color: COLORS.accent });
  layout.y -= 8;
  layout.rule(COLORS.accent, 0.9);
  const startY = layout.y - 14;
  const perPage = Math.max(1, Math.floor((startY - layout.bottom) / lineHeight));

  const pages: PageRecord[] = [layout.pages[layout.pages.length - 1]!];
  const needed = Math.max(1, Math.ceil(model.toc.length / perPage));
  for (let index = 1; index < needed; index += 1) {
    layout.newPage();
    pages.push(layout.pages[layout.pages.length - 1]!);
  }
  return { pages, perPage, startY };
}

function drawTocEntries(
  layout: Layout,
  model: ReportModel,
  reservation: TocReservation,
  pageOf: ReadonlyMap<string, number>,
): void {
  const { pages, perPage, startY } = reservation;
  const tocWidth = pages[0]?.page.getWidth() ?? layout.width;
  const lineHeight = 13;
  model.toc.forEach((entry: TocEntry, index: number) => {
    const pageIndex = Math.floor(index / perPage);
    const page = pages[pageIndex];
    if (!page) return;
    const row = index % perPage;
    const y = startY - row * lineHeight;
    const size = entry.level === 1 ? 9.5 : 8.6;
    const font = entry.level === 1 ? layout.bold : layout.regular;
    const indent = entry.level === 1 ? 0 : 16;
    const pageNumber = pageOf.get(entry.id);
    const numberText = pageNumber === undefined ? "—" : String(pageNumber);
    const numberWidth = cachedWidth(font, entry.level === 1 ? "b" : "r", numberText, size);
    const title = truncate(
      sanitize(entry.title),
      font,
      size,
      tocWidth - MARGIN_X * 2 - indent - numberWidth - 24,
      entry.level === 1 ? "b" : "r",
    );
    page.page.drawText(title, {
      x: MARGIN_X + indent,
      y,
      size,
      font,
      color: entry.level === 1 ? COLORS.accent : COLORS.ink,
    });
    page.page.drawText(numberText, {
      x: tocWidth - MARGIN_X - numberWidth,
      y,
      size,
      font,
      color: COLORS.muted,
    });
    const leaderStart = MARGIN_X + indent + cachedWidth(font, entry.level === 1 ? "b" : "r", title, size) + 6;
    const leaderEnd = tocWidth - MARGIN_X - numberWidth - 6;
    if (leaderEnd > leaderStart) {
      page.page.drawLine({
        start: { x: leaderStart, y: y + 1 },
        end: { x: leaderEnd, y: y + 1 },
        thickness: 0.3,
        color: COLORS.line,
      });
    }
  });
}

function drawSection(layout: Layout, section: ReportSection, pageOf: Map<string, number>): void {
  layout.newPage();
  pageOf.set(section.id, layout.pageNumber);
  layout.text(section.title, { size: 12.5, bold: true, color: COLORS.accent });
  layout.y -= 9;
  layout.rule(COLORS.accent, 0.9);
  layout.y -= 16;

  for (const block of section.blocks) {
    switch (block.kind) {
      case "paragraph":
        layout.paragraph(block.text, { bold: block.strong === true });
        break;
      case "subheading":
        layout.ensureSpace(40);
        layout.y -= 4;
        layout.text(block.text, { size: 10.5, bold: true, color: COLORS.accent });
        layout.y -= 14;
        break;
      case "list":
        block.items.forEach((item, index) => {
          const marker = block.ordered === true ? `${index + 1}.` : "•";
          const size = 9.5;
          const indent = 16;
          const lines = wrapText(item, layout.regular, size, layout.contentWidth - indent, "r");
          layout.ensureSpace(lines.length * size * 1.45 + 4);
          layout.page.drawText(marker, { x: MARGIN_X, y: layout.y, size, font: layout.regular, color: COLORS.muted });
          for (const line of lines) {
            layout.page.drawText(line, {
              x: MARGIN_X + indent,
              y: layout.y,
              size,
              font: layout.regular,
              color: COLORS.ink,
            });
            layout.y -= size * 1.45;
          }
          layout.y -= 3;
        });
        layout.y -= 4;
        break;
      case "table":
        layout.table(block.table);
        break;
      case "note":
        layout.note(block.title, block.text, block.tone);
        break;
      case "chart":
        layout.chart(block.chart);
        break;
      case "pagebreak":
        layout.newPage();
        break;
    }
  }
}

function drawSignature(layout: Layout, model: ReportModel): void {
  layout.ensureSpace(190);
  layout.y -= 18;
  layout.rule(COLORS.line, 0.5);
  layout.y -= 22;
  layout.text("Bilirkişi", { size: 10, bold: true, color: COLORS.accent });
  layout.y -= 16;
  const rows: [string, string][] = [
    ["Adı ve soyadı", model.signature.expertName],
    ["Unvan / uzmanlık alanı", model.signature.expertTitle],
    ["Sicil numarası", model.signature.registryNumber],
    ["Rapor tarihi", model.signature.reportDate],
  ];
  for (const [label, value] of rows) {
    layout.page.drawText(label, { x: MARGIN_X, y: layout.y, size: 8.6, font: layout.bold, color: COLORS.muted });
    layout.page.drawText(value, { x: MARGIN_X + 130, y: layout.y, size: 9, font: layout.regular, color: COLORS.ink });
    layout.y -= 14;
  }
  layout.y -= 12;
  const boxHeight = 62;
  layout.page.drawRectangle({
    x: MARGIN_X + 300,
    y: layout.y - boxHeight,
    width: 190,
    height: boxHeight,
    borderColor: COLORS.line,
    borderWidth: 0.6,
  });
  const label = "Islak imza / elektronik imza alanı";
  layout.page.drawText(label, {
    x: MARGIN_X + 300 + (190 - cachedWidth(layout.regular, "r", label, 7.4)) / 2,
    y: layout.y - boxHeight / 2 - 3,
    size: 7.4,
    font: layout.regular,
    color: COLORS.muted,
  });
  layout.y -= boxHeight + 12;
}

function drawAnnexGroup(layout: Layout, group: AnnexGroup, pageOf: Map<string, number>): void {
  layout.newPage({ landscape: true });
  pageOf.set(group.id, layout.pageNumber);
  layout.text(group.title, { size: 11, bold: true, color: COLORS.accent });
  layout.y -= 17;
  layout.paragraph(group.intro, { size: 8.6, color: COLORS.muted, spacingAfter: 4 });
  layout.table({ columns: group.columns, rows: group.rows, repeatHeader: true, compact: true });
  if (group.legend.length > 0) {
    layout.paragraph("Uyarı kodları:", { size: 7.6, bold: true, color: COLORS.muted, spacingAfter: 2 });
    layout.paragraph(group.legend.map((item) => `${item.code}: ${item.text}`).join("  •  "), {
      size: 7.2,
      color: COLORS.muted,
      spacingAfter: 4,
    });
  }
}

function drawAnnexes(layout: Layout, model: ReportModel, pageOf: Map<string, number>): void {
  layout.newPage({ landscape: true });
  pageOf.set("ekler", layout.pageNumber);
  layout.text("EKLER — AYRINTILI GSM KAYIT DÖKÜMLERİ", { size: 13, bold: true, color: COLORS.accent });
  layout.y -= 18;
  layout.rule(COLORS.accent, 0.9);
  layout.y -= 16;
  layout.paragraph(
    "Bu bölümde incelenen bütün kayıtlar, kaynak dosya ve kaynak konumu bilgisiyle birlikte gösterilmiştir. " +
      "Kayıt referansları rapor içinde tektir. Kayıtlar silinmemiş, birleştirilmemiş veya düzeltilmemiştir.",
    { size: 9 },
  );
  layout.y -= 6;

  for (const group of model.annexes) {
    drawAnnexGroup(layout, group, pageOf);
  }
}

export async function generatePdf(model: ReportModel, fonts: PdfFonts): Promise<Uint8Array> {
  const layout = await Layout.create(model, fonts);
  layout.newPage({ cover: true });
  drawCover(layout, model);

  const tocReservation = reserveToc(layout, model);
  const pageOf = new Map<string, number>();

  for (const section of model.sections) {
    drawSection(layout, section, pageOf);
  }
  drawSignature(layout, model);
  drawAnnexes(layout, model, pageOf);
  drawTocEntries(layout, model, tocReservation, pageOf);

  return layout.finish();
}
