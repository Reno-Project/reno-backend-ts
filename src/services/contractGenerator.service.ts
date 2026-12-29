import fs from "fs";
import path from "path";
import PdfPrinter from "pdfmake";
import type { Content, CustomTableLayout, TDocumentDefinitions } from "pdfmake/interfaces";
import {
  CONTRACT_TEMPLATE,
  type ContractBlock,
  type ContractRun,
} from "../config/contractTemplate";
import type { ContractInput } from "../validation/contractGenerator";

const ASSETS_DIR = path.resolve(__dirname, "../../assets/contract-generator");

let printer: PdfPrinter | null = null;
let logo: string | null = null;

function getPrinter(): PdfPrinter {
  if (!printer) {
    const font = (style: string) => path.join(ASSETS_DIR, `LiberationSerif-${style}.ttf`);
    printer = new PdfPrinter({
      Serif: {
        normal: font("Regular"),
        bold: font("Bold"),
        italics: font("Italic"),
        bolditalics: font("BoldItalic"),
      },
    });
  }
  return printer;
}

function getLogo(): string {
  if (!logo) {
    logo = `data:image/png;base64,${fs.readFileSync(path.join(ASSETS_DIR, "reno-logo.png")).toString("base64")}`;
  }
  return logo;
}

type Values = Record<string, string>;

const money = (amount: number) =>
  `AED ${amount.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const formatDate = (iso: string | null | undefined) => {
  if (!iso) return "";
  const [y, m, d] = iso.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
};

function contractValues(input: ContractInput): Values {
  const f = input.fields;
  return {
    contract_date: formatDate(f.contract_date),
    project_name: f.project_name,
    business_name: f.business_name ?? "",
    trn_number: f.trn_number ?? "",
    primary_owner_name: f.primary_owner_name,
    primary_owner_country: f.primary_owner_country,
    primary_owner_national_id: f.primary_owner_national_id,
    total_amount: money(f.total_amount),
    downpayment_percent: String(f.downpayment_percent),
    months: String(f.months),
  };
}

function textRuns(runs: ContractRun[] | undefined, values: Values): Content[] {
  const out: Content[] = [];
  for (const run of runs ?? []) {
    for (const part of run.t.split(/(\$\{[a-z_]+\})/).filter(Boolean)) {
      const variable = part.match(/^\$\{([a-z_]+)\}$/);
      out.push({
        text: variable ? values[variable[1] as string] ?? "" : part,
        ...(run.b ? { bold: true } : {}),
        ...(run.i ? { italics: true } : {}),
        ...(run.u ? { decoration: "underline" as const } : {}),
      });
    }
  }
  return out;
}

const isDotOnly = (block: ContractBlock) =>
  !!block.runs && block.runs.map((r) => r.t).join("").trim() === ".";

const GRID: CustomTableLayout = {
  hLineWidth: () => 0.8,
  vLineWidth: () => 0.8,
  paddingLeft: () => 6,
  paddingRight: () => 6,
  paddingTop: () => 4,
  paddingBottom: () => 4,
};

const BOLD_LABEL_KINDS = new Set(["head", "clause", "party", "sub"]);

export function contractDocument(input: ContractInput): TDocumentDefinitions {
  const values = contractValues(input);
  const business = input.type === "business";
  const content: Content[] = [];
  let keep: Content[] = [];
  let breakNext = false;

  const push = (node: Content, keepWithNext = false) => {
    let next = node;
    if (breakNext) {
      next = { stack: [node], pageBreak: "before" };
      breakNext = false;
    }
    if (keepWithNext) {
      keep.push(next);
      return;
    }
    if (keep.length) {
      content.push({ unbreakable: true, stack: [...keep, next] });
      keep = [];
    } else {
      content.push(next);
    }
  };

  const hanging = (block: ContractBlock, left: number, width: number): Content => ({
    columns: [
      { width, text: block.label ?? "", bold: BOLD_LABEL_KINDS.has(block.k) },
      {
        width: "*",
        text: textRuns(block.runs, values),
        alignment: block.k === "head" ? "left" : "justify",
      },
    ],
    columnGap: 0,
    margin: [left, 0, 0, 6],
  });

  for (const block of CONTRACT_TEMPLATE[input.type]) {
    if (isDotOnly(block)) continue;
    switch (block.k) {
      case "title":
        push({ text: textRuns(block.runs, values), alignment: "center", margin: [0, 0, 0, 14] });
        break;
      case "intro":
        push({ text: textRuns(block.runs, values), margin: [0, 0, 0, 14] });
        break;
      case "party":
        push(hanging(block, 26, 20));
        break;
      case "heading": {
        const raw = (block.runs ?? []).map((r) => r.t).join("");
        push(
          { text: textRuns(block.runs, values), bold: true, margin: [raw === "PREAMBLE" ? 10 : 44, 8, 0, 8] },
          true
        );
        break;
      }
      case "plain":
        push({ text: textRuns(block.runs, values), margin: [22, 0, 0, 8] });
        break;
      case "head":
        push(hanging(block, 6, 30), true);
        break;
      case "clause":
        push(hanging(block, 24, 30));
        break;
      case "item":
        push({
          columns: [
            { width: 30, text: block.label ?? "", bold: true },
            { width: "*", text: textRuns(block.runs, values) },
          ],
          margin: [6, 4, 0, 6],
        });
        break;
      case "clause5":
        push(hanging(block, 6, 26));
        break;
      case "sub":
        push(hanging(block, block.label === "A." ? 24 : 34, 20));
        break;
      case "def":
        push({
          columns: [
            { width: 150, text: block.term ?? "", bold: true },
            { width: "*", text: textRuns(block.runs, values), alignment: "justify" },
          ],
          margin: [6, 0, 0, 8],
        });
        break;
      case "notebold":
        push({
          unbreakable: true,
          stack: [{ text: textRuns(block.runs, values), bold: true }],
          margin: [13, 10, 13, 10],
        });
        break;
      case "pagebreak":
        breakNext = true;
        break;
      case "center":
        push({ text: textRuns(block.runs, values), alignment: "center", bold: true, margin: [0, 0, 0, 16] });
        break;
      case "summary":
        push({
          table: {
            widths: ["*", 160],
            body: [
              [
                { text: "Renovation Value", bold: true, fontSize: 12 },
                { text: values.total_amount ?? "", bold: true, alignment: "right" },
              ],
              [
                { text: "Installments", bold: true, fontSize: 12 },
                { text: values.months ?? "", bold: true, alignment: "right" },
              ],
            ],
          },
          layout: GRID,
          margin: [8, 0, 8, 12],
        });
        break;
      case "schedule":
        push({
          table: {
            headerRows: 1,
            dontBreakRows: true,
            widths: ["*", 110, 100],
            body: [
              [
                { text: "Payment", bold: true },
                { text: "Due Date", bold: true },
                { text: "Amount", bold: true, alignment: "right" },
              ],
              ...input.payments.map((p) => [
                { text: p.name },
                { text: formatDate(p.due_date) },
                { text: money(p.amount), alignment: "right" as const },
              ]),
            ],
          },
          layout: GRID,
          margin: [8, 0, 8, 16],
        });
        break;
      case "note":
        push(hanging(block, 0, 24));
        break;
      case "signature": {
        const stack: Content[] = [
          { text: "/sign_here_homeowner/", color: "#ffffff", margin: [14, 30, 0, 4] },
          { canvas: [{ type: "line", x1: 0, y1: 0, x2: 170, y2: 0, lineWidth: 0.8 }], margin: [0, 0, 0, 8] },
          {
            columns: [
              { text: "Authorized signatory", bold: true, margin: [13, 0, 0, 0] },
              { text: (business ? "" : "Date: ") + (values.contract_date ?? ""), alignment: "right" },
            ],
          },
          { text: `Name: ${values.primary_owner_name ?? ""}`, bold: true, margin: [13, 12, 0, 0] },
        ];
        if (business) {
          stack.push({ text: `ON BEHALF OF: ${values.business_name ?? ""}`, margin: [13, 2, 0, 0] });
        }
        stack.push(
          { text: "/sign_here_reno/", color: "#ffffff", margin: [14, 36, 0, 4] },
          {
            text: "Authorized Signatory\nNAME: AMR Hosny Reno",
            bold: true,
            fontSize: 9.5,
            lineHeight: 1.2,
            margin: [8, 0, 0, 0],
          }
        );
        push({ unbreakable: true, stack });
        break;
      }
    }
  }
  if (keep.length) content.push({ stack: keep });

  return {
    pageSize: "A4",
    pageMargins: [56.7, 100, 63.7, 48],
    info: { title: `Service Contract - ${values.project_name}` },
    header: () => ({ image: getLogo(), width: 152.6, absolutePosition: { x: 414, y: 43.5 } }),
    defaultStyle: { font: "Serif", fontSize: 10.5 },
    content,
  };
}

export function contractFileName(input: ContractInput): string {
  const base = `Service Contract - ${input.fields.project_name}`
    .replace(/[^\p{L}\p{N} ._-]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  return `${base}.pdf`;
}

export function renderContractPdf(input: ContractInput): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    try {
      const doc = getPrinter().createPdfKitDocument(contractDocument(input));
      const chunks: Buffer[] = [];
      doc.on("data", (chunk: Buffer) => chunks.push(chunk));
      doc.on("end", () => resolve(Buffer.concat(chunks)));
      doc.on("error", reject);
      doc.end();
    } catch (error) {
      reject(error);
    }
  });
}
