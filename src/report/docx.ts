import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  Header,
  HeadingLevel,
  PageNumber,
  PageOrientation,
  Packer,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  VerticalAlign,
  WidthType,
  type ISectionOptions,
} from "docx";
import type { ChartSpec, ReportModel, ReportTable, TableColumn } from "./types";

const BODY_SIZE = 19; // yarım punto: 9,5 pt
const SMALL_SIZE = 16;
const ANNEX_SIZE = 13;

const ACCENT = "12224A";
const MUTED = "5A6473";
const WARNING = "8C2A1C";
const HEADER_FILL = "E6EBF2";
const BAND_FILL = "F6F8FB";
const WARNING_FILL = "FDF1EE";

function textRun(text: string, options: { bold?: boolean; size?: number; color?: string; italics?: boolean } = {}): TextRun {
  return new TextRun({
    text,
    bold: options.bold ?? false,
    italics: options.italics ?? false,
    size: options.size ?? BODY_SIZE,
    font: "Arial",
    ...(options.color === undefined ? {} : { color: options.color }),
  });
}

function paragraph(text: string, options: { bold?: boolean; size?: number; color?: string; spacingAfter?: number; alignment?: (typeof AlignmentType)[keyof typeof AlignmentType] } = {}): Paragraph {
  return new Paragraph({
    children: [textRun(text, options)],
    spacing: { after: options.spacingAfter ?? 120 },
    ...(options.alignment === undefined ? {} : { alignment: options.alignment }),
  });
}

function cellParagraphs(text: string, options: { bold?: boolean; size?: number; align?: TableColumn["align"]; color?: string } = {}): Paragraph[] {
  const lines = text.split(/\n/);
  return lines.map(
    (line) =>
      new Paragraph({
        children: [textRun(line, { bold: options.bold, size: options.size, color: options.color })],
        spacing: { before: 20, after: 20 },
        alignment:
          options.align === "right"
            ? AlignmentType.RIGHT
            : options.align === "center"
              ? AlignmentType.CENTER
              : AlignmentType.LEFT,
      }),
  );
}

function normalizedWidths(columns: readonly TableColumn[]): number[] {
  const sum = columns.reduce((total, column) => total + column.width, 0);
  return columns.map((column) => Math.round((column.width / sum) * 1000) / 10);
}

function buildTable(table: ReportTable, options: { fontSize?: number } = {}): Table {
  const fontSize = options.fontSize ?? (table.compact === true ? ANNEX_SIZE : SMALL_SIZE);
  const widths = normalizedWidths(table.columns);
  const headerRow = new TableRow({
    tableHeader: true,
    children: table.columns.map(
      (column, index) =>
        new TableCell({
          width: { size: widths[index] ?? 10, type: WidthType.PERCENTAGE },
          shading: { type: ShadingType.CLEAR, color: "auto", fill: HEADER_FILL },
          verticalAlign: VerticalAlign.CENTER,
          children: cellParagraphs(column.header, { bold: true, size: fontSize, align: column.align, color: ACCENT }),
        }),
    ),
  });

  const rows = table.rows.map(
    (row, rowIndex) =>
      new TableRow({
        children: table.columns.map(
          (column, index) =>
            new TableCell({
              width: { size: widths[index] ?? 10, type: WidthType.PERCENTAGE },
              verticalAlign: VerticalAlign.TOP,
              shading:
                rowIndex % 2 === 1
                  ? { type: ShadingType.CLEAR, color: "auto", fill: BAND_FILL }
                  : undefined,
              children: cellParagraphs(row[index] ?? "", {
                size: fontSize,
                align: column.align,
              }),
            }),
        ),
      }),
  );

  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [headerRow, ...rows],
    borders: {
      top: { style: BorderStyle.SINGLE, size: 2, color: "C8CDD6" },
      bottom: { style: BorderStyle.SINGLE, size: 2, color: "C8CDD6" },
      left: { style: BorderStyle.SINGLE, size: 2, color: "C8CDD6" },
      right: { style: BorderStyle.SINGLE, size: 2, color: "C8CDD6" },
      insideHorizontal: { style: BorderStyle.SINGLE, size: 1, color: "DDE1E8" },
      insideVertical: { style: BorderStyle.SINGLE, size: 1, color: "DDE1E8" },
    },
  });
}

function noteBox(title: string, body: string, tone: "info" | "warning"): Table {
  const fill = tone === "warning" ? WARNING_FILL : "F0F4FA";
  const color = tone === "warning" ? WARNING : ACCENT;
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({
        children: [
          new TableCell({
            shading: { type: ShadingType.CLEAR, color: "auto", fill },
            margins: { top: 120, bottom: 120, left: 160, right: 160 },
            children: [
              ...(title === "" ? [] : [paragraph(title, { bold: true, size: SMALL_SIZE + 1, color })]),
              paragraph(body, { size: SMALL_SIZE }),
            ],
          }),
        ],
      }),
    ],
    borders: {
      top: { style: BorderStyle.SINGLE, size: 2, color: tone === "warning" ? WARNING : "C8CDD6" },
      bottom: { style: BorderStyle.SINGLE, size: 2, color: tone === "warning" ? WARNING : "C8CDD6" },
      left: { style: BorderStyle.SINGLE, size: 2, color: tone === "warning" ? WARNING : "C8CDD6" },
      right: { style: BorderStyle.SINGLE, size: 2, color: tone === "warning" ? WARNING : "C8CDD6" },
    },
  });
}

function caption(text: string): Paragraph {
  return paragraph(text, { bold: true, size: SMALL_SIZE, color: MUTED, spacingAfter: 80 });
}

function sectionHeading(text: string): Paragraph {
  return new Paragraph({
    children: [textRun(text, { bold: true, size: 26, color: ACCENT })],
    heading: HeadingLevel.HEADING_1,
    spacing: { before: 240, after: 120 },
    pageBreakBefore: true,
    border: {
      bottom: { style: BorderStyle.SINGLE, size: 6, color: ACCENT, space: 4 },
    },
  });
}

function subHeading(text: string): Paragraph {
  return new Paragraph({
    children: [textRun(text, { bold: true, size: 22, color: ACCENT })],
    heading: HeadingLevel.HEADING_2,
    spacing: { before: 180, after: 80 },
  });
}

function headerFooter(model: ReportModel): { header: Header; footer: Footer } {
  const statusColor = model.draft.isDraft ? WARNING : ACCENT;
  const header = new Header({
    children: [
      new Paragraph({
        children: [
          textRun(model.meta.title, { size: 14, color: MUTED }),
          new TextRun({ text: "\t", size: 14 }),
          textRun(model.meta.statusLabel, { size: 14, bold: true, color: statusColor }),
        ],
        tabStops: [{ type: "right", position: 9000 }],
        border: { bottom: { style: BorderStyle.SINGLE, size: 4, color: "C8CDD6", space: 2 } },
      }),
    ],
  });
  const footerChildren: Paragraph[] = [
    new Paragraph({
      alignment: AlignmentType.CENTER,
      children: [
        textRun(`Dosya: ${model.meta.caseNumberLabel}   |   Sayfa `, { size: 14, color: MUTED }),
        new TextRun({ children: [PageNumber.CURRENT], size: 14, font: "Arial", color: MUTED }),
        textRun(" / ", { size: 14, color: MUTED }),
        new TextRun({ children: [PageNumber.TOTAL_PAGES], size: 14, font: "Arial", color: MUTED }),
      ],
    }),
  ];
  return { header, footer: new Footer({ children: footerChildren }) };
}

function coverChildren(model: ReportModel): (Paragraph | Table)[] {
  const children: (Paragraph | Table)[] = [
    paragraph("T.C.", { bold: true, size: 18, color: MUTED, alignment: AlignmentType.CENTER, spacingAfter: 60 }),
    paragraph(model.cover.fields[0]?.value ?? "", {
      bold: true,
      size: 24,
      color: model.cover.fields[0]?.missing === true ? WARNING : ACCENT,
      alignment: AlignmentType.CENTER,
      spacingAfter: 360,
    }),
    paragraph(model.meta.title, {
      bold: true,
      size: 32,
      color: ACCENT,
      alignment: AlignmentType.CENTER,
      spacingAfter: 120,
    }),
    paragraph(model.meta.subtitle, {
      size: 20,
      color: MUTED,
      alignment: AlignmentType.CENTER,
      spacingAfter: 240,
    }),
  ];

  if (model.draft.isDraft) {
    children.push(
      noteBox(
        model.meta.statusLabel,
        `Bu belge taslak olarak üretilmiştir. ${model.draft.blockers.join(" ")}`,
        "warning",
      ),
      paragraph("", { spacingAfter: 120 }),
    );
  }

  const rows = model.cover.fields.map(
    (field) =>
      new TableRow({
        children: [
          new TableCell({
            width: { size: 32, type: WidthType.PERCENTAGE },
            shading: { type: ShadingType.CLEAR, color: "auto", fill: HEADER_FILL },
            children: cellParagraphs(field.label, { bold: true, size: SMALL_SIZE, color: MUTED }),
          }),
          new TableCell({
            width: { size: 68, type: WidthType.PERCENTAGE },
            children: cellParagraphs(field.value, {
              size: BODY_SIZE,
              bold: field.missing,
              color: field.missing ? WARNING : undefined,
            }),
          }),
        ],
      }),
  );

  children.push(
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows,
      borders: {
        top: { style: BorderStyle.SINGLE, size: 2, color: "DDE1E8" },
        bottom: { style: BorderStyle.SINGLE, size: 2, color: "DDE1E8" },
        left: { style: BorderStyle.SINGLE, size: 2, color: "DDE1E8" },
        right: { style: BorderStyle.SINGLE, size: 2, color: "DDE1E8" },
        insideHorizontal: { style: BorderStyle.SINGLE, size: 1, color: "E7EAF0" },
        insideVertical: { style: BorderStyle.SINGLE, size: 1, color: "E7EAF0" },
      },
    }),
  );

  children.push(
    paragraph("", { spacingAfter: 240 }),
    paragraph(
      `Bu rapor Tabulith GSM ${model.meta.appVersion} ile, Tabulith SDK ${model.meta.sdkRelease} kullanılarak cihaz üzerinde üretilmiştir. Üretim zamanı: ${model.meta.generatedAtDisplay}.`,
      { size: 14, color: MUTED },
    ),
  );
  return children;
}

function chartTable(chart: ChartSpec): (Paragraph | Table)[] {
  const rows = chart.items.map(
    (item) =>
      new TableRow({
        children: [
          new TableCell({ width: { size: 60, type: WidthType.PERCENTAGE }, children: cellParagraphs(item.label, { size: SMALL_SIZE }) }),
          new TableCell({
            width: { size: 40, type: WidthType.PERCENTAGE },
            children: cellParagraphs(`${item.value.toLocaleString("tr-TR")} ${chart.unit}`, {
              size: SMALL_SIZE,
              align: "right",
            }),
          }),
        ],
      }),
  );
  return [
    caption(chart.title),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({
          tableHeader: true,
          children: [
            new TableCell({
              width: { size: 60, type: WidthType.PERCENTAGE },
              shading: { type: ShadingType.CLEAR, color: "auto", fill: HEADER_FILL },
              children: cellParagraphs("Gösterge", { bold: true, size: SMALL_SIZE, color: ACCENT }),
            }),
            new TableCell({
              width: { size: 40, type: WidthType.PERCENTAGE },
              shading: { type: ShadingType.CLEAR, color: "auto", fill: HEADER_FILL },
              children: cellParagraphs("Değer", { bold: true, size: SMALL_SIZE, color: ACCENT, align: "right" }),
            }),
          ],
        }),
        ...rows,
      ],
    }),
    paragraph(chart.note ?? "Aynı veri PDF raporunda grafik olarak da gösterilmiştir.", {
      size: 14,
      color: MUTED,
    }),
  ];
}

function signatureChildren(model: ReportModel): Paragraph[] {
  const rows: [string, string][] = [
    ["Adı ve soyadı", model.signature.expertName],
    ["Unvan / uzmanlık alanı", model.signature.expertTitle],
    ["Sicil numarası", model.signature.registryNumber],
    ["Rapor tarihi", model.signature.reportDate],
  ];
  const children: Paragraph[] = [
    paragraph("", { spacingAfter: 120 }),
    paragraph("Bilirkişi", { bold: true, size: 22, color: ACCENT, spacingAfter: 80 }),
  ];
  for (const [label, value] of rows) {
    children.push(
      new Paragraph({
        children: [textRun(`${label}: `, { bold: true, size: BODY_SIZE, color: MUTED }), textRun(value, { size: BODY_SIZE })],
        spacing: { after: 60 },
      }),
    );
  }
  children.push(
    paragraph("", { spacingAfter: 480 }),
    paragraph("Islak imza / elektronik imza alanı", { size: 14, color: MUTED, alignment: AlignmentType.RIGHT }),
  );
  return children;
}

export async function generateDocx(model: ReportModel): Promise<Uint8Array> {
  const mainChildren: (Paragraph | Table)[] = [...coverChildren(model)];

  for (const section of model.sections) {
    mainChildren.push(sectionHeading(section.title));
    for (const block of section.blocks) {
      switch (block.kind) {
        case "paragraph":
          mainChildren.push(paragraph(block.text, { bold: block.strong === true }));
          break;
        case "subheading":
          mainChildren.push(subHeading(block.text));
          break;
        case "list":
          block.items.forEach((item, index) => {
            mainChildren.push(
              new Paragraph({
                children: [
                  textRun(block.ordered === true ? `${index + 1}. ` : "• ", { color: MUTED }),
                  textRun(item),
                ],
                spacing: { after: 60 },
                indent: { left: 360, hanging: 180 },
              }),
            );
          });
          break;
        case "table":
          if (block.table.caption !== undefined) mainChildren.push(caption(block.table.caption));
          mainChildren.push(buildTable(block.table));
          mainChildren.push(paragraph("", { spacingAfter: 60 }));
          break;
        case "note":
          mainChildren.push(noteBox(block.title, block.text, block.tone));
          mainChildren.push(paragraph("", { spacingAfter: 60 }));
          break;
        case "chart":
          mainChildren.push(...chartTable(block.chart));
          break;
        case "pagebreak":
          mainChildren.push(new Paragraph({ children: [], pageBreakBefore: true }));
          break;
      }
    }
  }

  mainChildren.push(...signatureChildren(model));

  const { header, footer } = headerFooter(model);

  const annexChildren: (Paragraph | Table)[] = [
    new Paragraph({
      children: [textRun("EKLER — AYRINTILI GSM KAYIT DÖKÜMLERİ", { bold: true, size: 28, color: ACCENT })],
      spacing: { after: 120 },
    }),
    paragraph(
      "Bu bölümde incelenen bütün kayıtlar kaynak dosya ve kaynak konumu bilgisiyle gösterilmiştir. Kayıtlar silinmemiş veya düzeltilmemiştir.",
      { size: SMALL_SIZE },
    ),
  ];

  for (const group of model.annexes) {
    annexChildren.push(
      new Paragraph({
        children: [textRun(group.title, { bold: true, size: 22, color: ACCENT })],
        spacing: { before: 200, after: 60 },
        pageBreakBefore: true,
      }),
      paragraph(group.intro, { size: 14, color: MUTED }),
      buildTable({ columns: group.columns, rows: group.rows, compact: true, repeatHeader: true }),
    );
  }

  const sections: ISectionOptions[] = [
    {
      properties: {
        page: { margin: { top: 1000, bottom: 900, left: 1000, right: 1000 } },
      },
      headers: { default: header },
      footers: { default: footer },
      children: mainChildren,
    },
    {
      properties: {
        page: {
          size: { orientation: PageOrientation.LANDSCAPE },
          margin: { top: 800, bottom: 800, left: 700, right: 700 },
        },
        type: "nextPage",
      },
      headers: { default: header },
      footers: { default: footer },
      children: annexChildren,
    },
  ];

  const document = new Document({
    creator: "Tabulith GSM",
    title: model.meta.title,
    description: model.meta.subtitle,
    styles: {
      default: {
        document: {
          run: { font: "Arial", size: BODY_SIZE },
          paragraph: { spacing: { line: 264, after: 100 } },
        },
      },
    },
    sections,
  });

  const buffer = await Packer.toArrayBuffer(document);
  return new Uint8Array(buffer);
}
