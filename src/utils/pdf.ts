/**
 * 内置排版的 PDF 导出：没有会议纪要模板时，把纪要正文排成能直接打开、打印的 PDF。
 *
 * 有模板时 PDF 由服务端按模板自己的版式画（service/pdf.ts），与 docx 同版式；
 * 这里只兜底「没有模板 / 模板渲染失败」的情况，所以刻意做得极简：
 * 一行一行文字 + 自动折行 + 分页 + 页脚页码。
 *
 * 中文没法用标准 14 字体，这里用 PDF 规范自带的 CJK 标准字体 STSong-Light
 * （Adobe-GB1 字符集、UniGB-UCS2-H 编码）：不嵌字体，交给阅读器用它自带的中文
 * 字体渲染，中文字形一律按 1000/1000 em 计宽；可打印 ASCII 与 Latin-1 走
 * Helvetica，数字和英文才不会被拉成整角宽。
 */

/** A4 纸张与页边距（单位 pt，1pt = 1/72 英寸）。 */
const PAGE_WIDTH = 595.28;
const PAGE_HEIGHT = 841.89;
const MARGIN_X = 56;
const MARGIN_TOP = 64;
const MARGIN_BOTTOM = 64;
/** 正文与标题的字号、行距。 */
const BODY_SIZE = 11;
const TITLE_SIZE = 16;
const LINE_HEIGHT = 18;
const TITLE_GAP = 6;
/** 页脚字号与基线位置。 */
const FOOTER_SIZE = 9;
const FOOTER_Y = 40;
const FOOTER_GRAY = 0.45;

/** 正文可用宽度。 */
const TEXT_WIDTH = PAGE_WIDTH - MARGIN_X * 2;

/* ---------------- 字符宽度 ---------------- */

/** Helvetica 大写字母宽度（A-Z，单位 1000/1000 em）。 */
const UPPER_WIDTH = [667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611];
/** Helvetica 小写字母宽度（a-z）。 */
const LOWER_WIDTH = [556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500];
/** Helvetica 其余字符宽度；没列出的按 556 算。 */
const OTHER_WIDTH: Record<number, number> = {
  32: 278, 33: 278, 34: 355, 35: 556, 36: 556, 37: 889, 38: 667, 39: 191,
  40: 333, 41: 333, 42: 389, 43: 584, 44: 278, 45: 333, 46: 278, 47: 278,
  58: 278, 59: 278, 60: 584, 61: 584, 62: 584, 63: 556, 64: 1015,
  91: 278, 92: 278, 93: 278, 94: 469, 95: 556, 96: 333,
  123: 334, 124: 260, 125: 334, 126: 584,
};

/**
 * 这个字符能不能用 Helvetica + WinAnsiEncoding 写。
 *
 * 可打印 ASCII 与 Latin-1 字母区（含 `·`、`°` 这类中文排版里常混用的符号）
 * 都在这两个编码的交集里，其余（中文、全角标点）一律交给 CJK 字体。
 */
const usesHelvetica = (code: number): boolean => (code >= 0x20 && code <= 0x7e) || (code >= 0xa0 && code <= 0xff);

/** 单个字符的宽度（pt）。 */
function charWidth(code: number, size: number): number {
  if (!usesHelvetica(code)) return size; // 全角：1 em
  if (code >= 48 && code <= 57) return (556 / 1000) * size;
  if (code >= 65 && code <= 90) return ((UPPER_WIDTH[code - 65] ?? 667) / 1000) * size;
  if (code >= 97 && code <= 122) return ((LOWER_WIDTH[code - 97] ?? 556) / 1000) * size;
  return ((OTHER_WIDTH[code] ?? 556) / 1000) * size;
}

/** 一段文本的宽度（pt）。 */
const textWidth = (text: string, size: number): number =>
  Array.from(text).reduce((sum, char) => sum + charWidth(char.codePointAt(0) ?? 0, size), 0);

/* ---------------- 折行 ---------------- */

/**
 * 断行用的最小片段：空白与字符逐个成段（中文可以逐字断），
 * 连续的西文按「词」攒成一段，避免把英文单词从中间切开。
 */
function tokenize(text: string): string[] {
  const tokens: string[] = [];
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0;
    const wordish = usesHelvetica(code) && char.trim() !== "";
    const last = tokens[tokens.length - 1];
    if (wordish && last !== undefined && usesHelvetica(last.codePointAt(0) ?? 0) && last.trim() !== "") {
      tokens[tokens.length - 1] = last + char;
      continue;
    }
    tokens.push(char);
  }
  return tokens;
}

/** 按可用宽度折行；返回的每一段都是最终要画的一行。 */
function wrapLine(text: string, size: number, maxWidth: number): string[] {
  const lines: string[] = [];
  let line = "";
  let width = 0;
  for (const token of tokenize(text)) {
    const tokenWidth = textWidth(token, size);
    if (line && width + tokenWidth > maxWidth) {
      lines.push(line.replace(/\s+$/, ""));
      // 行首不保留空白
      const head = token.trim() === "" ? "" : token;
      line = head;
      width = head ? tokenWidth : 0;
      continue;
    }
    line += token;
    width += tokenWidth;
  }
  lines.push(line.replace(/\s+$/, ""));
  return lines;
}

/* ---------------- 内容流 ---------------- */

const escapeLiteral = (text: string): string => text.replace(/[\\()]/g, (char) => `\\${char}`);

/** UTF-16BE 十六进制串：UniGB-UCS2-H 按 UCS-2 取字，中文都落在 BMP 里。 */
function hexOf(text: string): string {
  let hex = "";
  for (let index = 0; index < text.length; index += 1) hex += text.charCodeAt(index).toString(16).padStart(4, "0");
  return hex;
}

/** 把一行切成若干「同一套字体」的片段。 */
function runsOf(text: string): Array<{ font: "F1" | "F2"; text: string }> {
  const runs: Array<{ font: "F1" | "F2"; text: string }> = [];
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0;
    // BMP 之外的字（emoji 等）没有对应字形，按问号给出而不是画成空白
    const font = code > 0xffff || !usesHelvetica(code) ? "F2" : "F1";
    const safe = code > 0xffff ? "?" : char;
    const last = runs[runs.length - 1];
    if (last && last.font === font) last.text += safe;
    else runs.push({ font, text: safe });
  }
  return runs;
}

/**
 * 画一行文字：定位到 (x, y)，逐片段切字体后写出。
 *
 * 粗体用「填充 + 描边」模拟（`2 Tr`）：STSong-Light 没有粗体字面，
 * 中文字形加一点描边宽度就是常规的伪粗体做法。
 */
function drawLine(text: string, size: number, x: number, y: number, gray?: number, bold = false): string {
  const runs = runsOf(text);
  if (!runs.length) return ""; // 没有内容：连颜色与粗细都不必写
  const parts: string[] = [];
  if (gray !== undefined) parts.push(`${gray} g`);
  if (bold) parts.push(`2 Tr ${(size * 0.03).toFixed(2)} w`);
  for (const run of runs) {
    parts.push(`/${run.font} ${size} Tf`);
    parts.push(run.font === "F1" ? `(${escapeLiteral(run.text)}) Tj` : `<${hexOf(run.text)}> Tj`);
  }
  if (bold) parts.push("0 Tr");
  return `BT 1 0 0 1 ${x} ${y.toFixed(2)} Tm ${parts.join(" ")} ET`;
}

/* ---------------- 画布：逐页写内容流 ---------------- */

/** 线条（表格边框）：灰色细线，与正文样式统一。 */
const borderLine = (x1: number, y1: number, x2: number, y2: number): string =>
  `0.55 G 0.5 w ${x1.toFixed(2)} ${y1.toFixed(2)} m ${x2.toFixed(2)} ${y2.toFixed(2)} l S`;

class PageCanvas {
  private readonly pages: string[] = [];
  private ops: string[] = [];
  private cursor = PAGE_HEIGHT - MARGIN_TOP;

  /** 当前基线（下一行文字写在这里）。 */
  get y(): number {
    return this.cursor;
  }

  /** 直接跳到某个高度：表格按行排版时用它定位。 */
  moveTo(y: number): void {
    this.cursor = y;
  }

  push(op: string): void {
    if (op) this.ops.push(op);
  }

  /** 下移一行（或一段）。 */
  advance(height: number): void {
    this.cursor -= height;
  }

  /** 这一段放不下就换页；返回是否换了页。 */
  ensure(height: number): boolean {
    if (this.cursor - height >= MARGIN_BOTTOM) return false;
    this.pages.push(this.ops.join("\n"));
    this.ops = [];
    this.cursor = PAGE_HEIGHT - MARGIN_TOP;
    return true;
  }

  /** 收尾：补上页脚并交出每一页的内容流。 */
  finish(): { pages: string[]; total: number } {
    this.pages.push(this.ops.join("\n"));
    const total = this.pages.length;
    const pages = this.pages.map((content, index) => {
      const footer = drawLine(`第 ${index + 1} 页 / 共 ${total} 页`, FOOTER_SIZE, MARGIN_X, FOOTER_Y, FOOTER_GRAY);
      return footer ? `${content}\n${footer}` : content;
    });
    return { pages, total };
  }
}

/* ---------------- 文件组装 ---------------- */

/** 各页的内容流拼成 PDF：1 目录、2 页树、3-4 字体，之后每页「页对象 + 内容流」。 */
function assemble(pages: readonly string[]): Uint8Array<ArrayBuffer> {
  const firstPage = 5;
  const pageId = (index: number): number => firstPage + index * 2;
  const contentId = (index: number): number => firstPage + index * 2 + 1;
  const catalogId = firstPage + pages.length * 2;
  const pagesId = catalogId + 1;

  const objects: string[] = [];
  const put = (id: number, body: string): void => {
    objects[id - 1] = body;
  };

  put(1, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
  put(
    2,
    "<< /Type /FontDescriptor /FontName /STSong-Light /Flags 4 /FontBBox [0 -250 1000 900] " +
      "/ItalicAngle 0 /Ascent 880 /Descent -120 /CapHeight 700 /StemV 93 >>",
  );
  put(
    3,
    "<< /Type /Font /Subtype /CIDFontType0 /BaseFont /STSong-Light " +
      "/CIDSystemInfo << /Registry (Adobe) /Ordering (GB1) /Supplement 2 >> " +
      "/FontDescriptor 2 0 R /DW 1000 >>",
  );
  put(
    4,
    "<< /Type /Font /Subtype /Type0 /BaseFont /STSong-Light /Encoding /UniGB-UCS2-H /DescendantFonts [3 0 R] >>",
  );

  pages.forEach((content, index) => {
    put(
      pageId(index),
      `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${PAGE_WIDTH} ${PAGE_HEIGHT}] ` +
        `/Resources << /Font << /F1 1 0 R /F2 4 0 R >> >> /Contents ${contentId(index)} 0 R >>`,
    );
    put(contentId(index), `<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
  });

  put(catalogId, `<< /Type /Catalog /Pages ${pagesId} 0 R >>`);
  put(
    pagesId,
    `<< /Type /Pages /Kids [${pages.map((_, index) => `${pageId(index)} 0 R`).join(" ")}] /Count ${pages.length} >>`,
  );

  // 交叉引用表要的是字节偏移；内容全是 ASCII，字符数即字节数
  let out = "%PDF-1.4\n";
  const offsets: number[] = [];
  for (let index = 0; index < objects.length; index += 1) {
    offsets.push(out.length);
    out += `${index + 1} 0 obj\n${objects[index]}\nendobj\n`;
  }
  const startxref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) out += `${String(offset).padStart(10, "0")} 00000 n \n`;
  out += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${startxref}\n%%EOF`;

  // 全文都是 ASCII：一个字符一个字节，直接写出来即可
  const bytes = new Uint8Array(out.length);
  for (let index = 0; index < out.length; index += 1) bytes[index] = out.charCodeAt(index) & 0xff;
  return bytes;
}

export type PdfResult = {
  blob: Blob;
  /** 排出来的页数：界面上按它写「共 N 页」。 */
  pages: number;
};

/**
 * 把一段多行文本排成 PDF。
 *
 * 第一行（非空时）当标题，字号更大，其余按正文排；空行照原样留出空隙。
 */
export function buildTextPdf(text: string): PdfResult {
  const canvas = new PageCanvas();

  text.split("\n").forEach((raw, index) => {
    const title = index === 0 && raw.trim() !== "";
    const size = title ? TITLE_SIZE : BODY_SIZE;
    const wrapped = raw.trim() === "" ? [""] : wrapLine(raw, size, TEXT_WIDTH);
    for (const line of wrapped) {
      canvas.ensure(LINE_HEIGHT);
      if (line) canvas.push(drawLine(line, size, MARGIN_X, canvas.y));
      canvas.advance(LINE_HEIGHT);
    }
    if (title) canvas.advance(TITLE_GAP);
  });

  const { pages, total } = canvas.finish();
  return { blob: new Blob([assemble(pages)], { type: "application/pdf" }), pages: total };
}
