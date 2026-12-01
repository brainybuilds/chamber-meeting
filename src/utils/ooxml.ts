/**
 * 最小 OOXML 导出：把会议资料写成能直接被 Office 打开的 Word（.docx）与 Excel（.xlsx）。
 *
 * docx 与 xlsx 本质都是 ZIP 包（内含若干 XML），打包复用 utils/zip（仅 store、
 * 不压缩）；内容用 inlineStr / 直接段落表达，够生成结构简单、但格式正确的文档。
 */
import { zipBytes, zipTextBytes as bytesOf } from "./zip";

const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

const escapeXml = (text: string): string =>
  text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

/* ---------------- Word（.docx） ---------------- */

/** 一行一段落的 Word 文档。 */
export function buildDocx(paragraphs: readonly string[]): Blob {
  const body = (paragraphs.length ? paragraphs : [""])
    .map((line) => `<w:p><w:r><w:t xml:space="preserve">${escapeXml(line)}</w:t></w:r></w:p>`)
    .join("");
  const documentXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
    `<w:body>${body}<w:sectPr/></w:body></w:document>`;
  const contentTypes =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
    "</Types>";
  const rels =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
    "</Relationships>";
  const bytes = zipBytes([
    { name: "[Content_Types].xml", bytes: bytesOf(contentTypes) },
    { name: "_rels/.rels", bytes: bytesOf(rels) },
    { name: "word/document.xml", bytes: bytesOf(documentXml) },
  ]);
  return new Blob([bytes], { type: DOCX_MIME });
}

/* ---------------- Excel（.xlsx） ---------------- */

const columnName = (index: number): string => {
  let value = index;
  let name = "";
  do {
    name = String.fromCharCode(65 + (value % 26)) + name;
    value = Math.floor(value / 26) - 1;
  } while (value >= 0);
  return name;
};

/** 一个工作表；首行是表头，其余每行一条数据。 */
export function buildXlsx(rows: readonly (readonly string[])[], sheetName = "Sheet1"): Blob {
  const sheetRows = rows
    .map((cells, rowIndex) => {
      const values = cells
        .map(
          (value, columnIndex) =>
            `<c r="${columnName(columnIndex)}${rowIndex + 1}" t="inlineStr"><is><t xml:space="preserve">${escapeXml(
              value,
            )}</t></is></c>`,
        )
        .join("");
      return `<row r="${rowIndex + 1}">${values}</row>`;
    })
    .join("");
  const sheetXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    `<sheetData>${sheetRows}</sheetData></worksheet>`;
  const workbookXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" ' +
    'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
    `<sheets><sheet name="${escapeXml(sheetName)}" sheetId="1" r:id="rId1"/></sheets></workbook>`;
  const workbookRels =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>' +
    "</Relationships>";
  const contentTypes =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
    '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
    "</Types>";
  const rels =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
    "</Relationships>";
  const bytes = zipBytes([
    { name: "[Content_Types].xml", bytes: bytesOf(contentTypes) },
    { name: "_rels/.rels", bytes: bytesOf(rels) },
    { name: "xl/workbook.xml", bytes: bytesOf(workbookXml) },
    { name: "xl/_rels/workbook.xml.rels", bytes: bytesOf(workbookRels) },
    { name: "xl/worksheets/sheet1.xml", bytes: bytesOf(sheetXml) },
  ]);
  return new Blob([bytes], { type: XLSX_MIME });
}
