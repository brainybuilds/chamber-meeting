import {
  PAGE_BREAK,
  PAGE_FIELD,
  SINGLE_LINE_RATIO,
  TOTAL_PAGES_FIELD,
  type Border,
  type DocxCell,
  type DocxDocument,
  type DocxHeaderFooter,
  type DocxPage,
  type DocxParagraph,
  type DocxRow,
  type DocxTable,
} from "./docx-layout";

/**
 * 把 docx 的渲染模型画成 PDF：服务端自己算排版，不依赖本机的 Word / LibreOffice。
 *
 * 字体沿用 PDF 规范自带的 CJK 标准字体 STSong-Light（Adobe-GB1 / UniGB-UCS2-H）与
 * Helvetica：不嵌字体，中文交给阅读器自带字体渲染（全角按 1 em 计宽），可打印
 * ASCII 与 Latin-1 走 Helvetica，数字和英文才不会被拉成整角宽。加粗用「填充 + 描边」、
 * 斜体用带斜切的文字矩阵模拟——中文标准字体没有单独的粗体/斜体字面。
 *
 * 版式按 docx 里的设置来：页面尺寸与页边距、段落对齐/缩进/段间距/行距（含文档网格
 * 行高）、表格列宽/缩进/边框/内边距/垂直对齐/行高，页眉页脚里的页码域换成真实页号。
 * 跨页规则：正文按行分页；表格能整行放到下一页就整行挪过去，行比一页还高就从行内
 * 拆开接着排——与 Word 的行为一致。
 */

/* ---------------- 字体与字宽 ---------------- */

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

/** 这个字符能不能用 Helvetica + WinAnsiEncoding 写，其余（中文、全角标点）交给 CJK 字体。 */
const usesHelvetica = (code: number): boolean => (code >= 0x20 && code <= 0x7e) || (code >= 0xa0 && code <= 0xff);

/** 单个字符的宽度（pt）：全角按 1 em。 */
function charWidth(code: number, size: number): number {
  if (!usesHelvetica(code)) return size;
  if (code >= 48 && code <= 57) return (556 / 1000) * size;
  if (code >= 65 && code <= 90) return ((UPPER_WIDTH[code - 65] ?? 667) / 1000) * size;
  if (code >= 97 && code <= 122) return ((LOWER_WIDTH[code - 97] ?? 556) / 1000) * size;
  return ((OTHER_WIDTH[code] ?? 556) / 1000) * size;
}

const textWidth = (text: string, size: number): number =>
  Array.from(text).reduce((sum, char) => sum + charWidth(char.codePointAt(0) ?? 0, size), 0);

/** 基线距行顶的比例：剩下的留给下伸部与行距。 */
const BASELINE_RATIO = 0.8;

/* ---------------- 内容流：文字与线条 ---------------- */

const escapeLiteral = (text: string): string => text.replace(/[\\()]/g, (char) => `\\${char}`);

/** UTF-16BE 十六进制串：UniGB-UCS2-H 按 UCS-2 取字，中文都落在 BMP 里。 */
function hexOf(text: string): string {
  let hex = "";
  for (let index = 0; index < text.length; index += 1) hex += text.charCodeAt(index).toString(16).padStart(4, "0");
  return hex;
}

const rgbOf = (color: string | null): [number, number, number] => {
  if (!color || color.length < 6) return [0, 0, 0];
  const value = Number.parseInt(color.slice(0, 6), 16);
  if (!Number.isFinite(value)) return [0, 0, 0];
  return [((value >> 16) & 0xff) / 255, ((value >> 8) & 0xff) / 255, (value & 0xff) / 255];
};

const colorOp = (color: string | null, stroke: boolean): string => {
  const [red, green, blue] = rgbOf(color);
  return `${red.toFixed(3)} ${green.toFixed(3)} ${blue.toFixed(3)} ${stroke ? "RG" : "rg"}`;
};

/** 一段文字的样式。 */
type TextStyle = { bold: boolean; italic: boolean; underline: boolean; color: string | null };

/**
 * 画一段同一格式的文字：从 (x, y) 起逐字体片段切过去。
 *
 * 加粗用「填充 + 描边」（`2 Tr`）：CJK 标准字体没有粗体字面，中文加一点描边就是
 * 常规的伪粗体做法；斜体用带斜切的文字矩阵，同样是标准做法。
 */
function drawText(text: string, size: number, x: number, y: number, style: TextStyle): string {
  if (!text) return "";
  const parts: string[] = [colorOp(style.color, false)];
  parts.push(`${style.italic ? "1 0 0.25 1" : "1 0 0 1"} ${x.toFixed(2)} ${y.toFixed(2)} Tm`);
  if (style.bold) parts.push(`2 Tr ${(size * 0.03).toFixed(2)} w`);
  let font = "";
  let buffer = "";
  const flush = (): void => {
    if (!buffer) return;
    parts.push(`/${font} ${size} Tf`);
    parts.push(font === "F1" ? `(${escapeLiteral(buffer)}) Tj` : `<${hexOf(buffer)}> Tj`);
    buffer = "";
  };
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0;
    // BMP 之外的字（emoji 等）没有对应字形，按问号给出而不是画成空白
    const next = code > 0xffff || !usesHelvetica(code) ? "F2" : "F1";
    if (font && next !== font) flush();
    font = next;
    buffer += code > 0xffff ? "?" : char;
  }
  flush();
  if (style.bold) parts.push("0 Tr");
  if (style.underline) {
    const y2 = y - size * 0.1;
    parts.push(colorOp(style.color, true), `${(size * 0.05).toFixed(2)} w`);
    parts.push(`${x.toFixed(2)} ${y2.toFixed(2)} m ${(x + textWidth(text, size)).toFixed(2)} ${y2.toFixed(2)} l S`);
  }
  return `BT ${parts.join(" ")} ET`;
}

/** 一条线：表格边框与下划线都用它。 */
const lineOp = (x1: number, y1: number, x2: number, y2: number, width: number, color: string | null): string =>
  `${colorOp(color, true)} ${width.toFixed(2)} w ${x1.toFixed(2)} ${y1.toFixed(2)} m ${x2.toFixed(2)} ${y2.toFixed(2)} l S`;

/* ---------------- 画布：逐页写内容流 ---------------- */

/** 能接收内容流的表面：正文用页面画布，单元格里的嵌套表格用一次性缓冲。 */
type Sink = {
  page: DocxPage;
  push(op: string): void;
  readonly y: number;
  moveTo(y: number): void;
  newPage(): void;
};

class PageCanvas implements Sink {
  private readonly pages: string[] = [];
  private ops: string[] = [];
  private cursor: number;

  constructor(readonly page: DocxPage) {
    this.cursor = page.height - page.marginTop;
  }

  get left(): number {
    return this.page.marginLeft;
  }

  get right(): number {
    return this.page.width - this.page.marginRight;
  }

  get width(): number {
    return this.right - this.left;
  }

  get bottom(): number {
    return this.page.marginBottom;
  }

  get y(): number {
    return this.cursor;
  }

  push(op: string): void {
    if (op) this.ops.push(op);
  }

  moveTo(y: number): void {
    this.cursor = y;
  }

  advance(height: number): void {
    this.cursor -= height;
  }

  newPage(): void {
    this.pages.push(this.ops.join("\n"));
    this.ops = [];
    this.cursor = this.page.height - this.page.marginTop;
  }

  /** 这一块放不下就换页；返回是否换了页。 */
  ensure(height: number): boolean {
    if (this.cursor - height >= this.bottom) return false;
    this.newPage();
    return true;
  }

  /**
   * 收尾：给每一页补上页眉页脚。
   *
   * 页码要等总页数确定，所以页眉页脚在最后一页排完之后才画（`PAGE` / `NUMPAGES`
   * 在这里换成真实页号）。
   */
  finish(render: { header: (pageNumber: number, total: number) => string; footer: (pageNumber: number, total: number) => string }): string[] {
    this.pages.push(this.ops.join("\n"));
    const total = this.pages.length;
    return this.pages.map((content, index) => {
      return [render.header(index + 1, total), content, render.footer(index + 1, total)].filter((part) => part !== "").join("\n");
    });
  }
}

/* ---------------- 折行：段落切成一行行 ---------------- */

/** 排版用的最小片段：空格、单个汉字、一个西文词各成一段。 */
type Atom = {
  text: string;
  width: number;
  size: number;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  color: string | null;
  kind: "text" | "space" | "tab" | "break" | "page";
};

/** 默认制表位宽度（pt）：Word 中文版默认 21pt。 */
const TAB_STOP = 21;

/** 段落里的文字 → 片段序列。`resolve` 用来替换页码域的占位符。 */
function atomize(paragraph: DocxParagraph, resolve: (text: string) => string): Atom[] {
  const atoms: Atom[] = [];
  for (const run of paragraph.runs) {
    const base = { size: run.size, bold: run.bold, italic: run.italic, underline: run.underline, color: run.color };
    let word = "";
    const flushWord = (): void => {
      if (!word) return;
      atoms.push({ text: word, width: textWidth(word, run.size), kind: "text", ...base });
      word = "";
    };
    for (const char of resolve(run.text)) {
      const code = char.codePointAt(0) ?? 0;
      if (char === "\n") {
        flushWord();
        atoms.push({ text: "", width: 0, kind: "break", ...base });
      } else if (char === PAGE_BREAK) {
        flushWord();
        atoms.push({ text: "", width: 0, kind: "page", ...base });
      } else if (char === "\t") {
        flushWord();
        atoms.push({ text: "", width: 0, kind: "tab", ...base });
      } else if (char === " ") {
        flushWord();
        atoms.push({ text: char, width: charWidth(32, run.size), kind: "space", ...base });
      } else if (usesHelvetica(code)) {
        // 西文按词攒起来，避免从词中间断开
        word += char;
      } else {
        // 全角字符（含中文标点）逐字断行
        flushWord();
        atoms.push({ text: char, width: charWidth(code, run.size), kind: "text", ...base });
      }
    }
    flushWord();
  }
  return atoms;
}

type LaidLine = {
  atoms: Atom[];
  /** 这一行的起排缩进（首行缩进只作用在第一行）。 */
  indent: number;
  height: number;
  /** 这一行文字实际占的宽度，用于对齐与两端分散。 */
  width: number;
  /** 行尾是强制断行（不做两端对齐）。 */
  forced: boolean;
  /** 这一行之后要换页。 */
  pageBreak: boolean;
};

/** 一行的行高：固定值、最小值或单倍（贴合文档网格时向上取整到整格）。 */
function lineHeightOf(paragraph: DocxParagraph, maxSize: number, page: DocxPage): number {
  const natural = maxSize * SINGLE_LINE_RATIO * paragraph.lineMultiple;
  if (paragraph.lineRule === "exact") return paragraph.lineHeight ?? natural;
  if (paragraph.lineRule === "atLeast") return Math.max(paragraph.lineHeight ?? 0, natural);
  if (paragraph.snapToGrid && page.gridPitch) {
    // 向上取整到整格；减一个极小量，免得 15.6 这类整除的结果被浮点误差顶到下一格
    const pitch = page.gridPitch;
    return Math.max(pitch, Math.ceil(natural / pitch - 1e-6) * pitch);
  }
  return natural;
}

/** 把段落排成一行行：先按缩进与宽度折行，再算每行的行高。 */
function layoutParagraph(paragraph: DocxParagraph, width: number, page: DocxPage, resolve: (text: string) => string): LaidLine[] {
  const atoms = atomize(paragraph, resolve);
  const available = Math.max(width - paragraph.indentLeft - paragraph.indentRight, 8);
  const availableFirst = Math.max(available - paragraph.indentFirst, 8);
  const lines: LaidLine[] = [];
  let current: Atom[] = [];
  let currentWidth = 0;
  let first = true;
  let pageBreak = false;

  const flush = (forced: boolean): void => {
    while (current.length && current[current.length - 1]!.kind === "space") {
      currentWidth -= current[current.length - 1]!.width;
      current.pop();
    }
    const maxSize = Math.max(paragraph.size, ...current.map((atom) => atom.size));
    lines.push({
      atoms: current,
      indent: paragraph.indentLeft + (first ? paragraph.indentFirst : 0),
      height: lineHeightOf(paragraph, maxSize, page),
      width: currentWidth,
      forced,
      pageBreak,
    });
    pageBreak = false;
    current = [];
    currentWidth = 0;
    first = false;
  };

  for (const atom of atoms) {
    if (atom.kind === "break") {
      flush(true);
      continue;
    }
    if (atom.kind === "page") {
      flush(true);
      pageBreak = true;
      continue;
    }
    if (atom.kind === "tab") {
      const stop = Math.ceil((currentWidth + 0.01) / TAB_STOP) * TAB_STOP;
      const filler = Math.max(stop - currentWidth, 0);
      current.push({ ...atom, width: filler });
      currentWidth += filler;
      continue;
    }
    if (currentWidth + atom.width > (first ? availableFirst : available) && current.length) {
      flush(false);
      if (atom.kind === "space") continue; // 行首不留空白
    }
    current.push(atom);
    currentWidth += atom.width;
  }
  flush(false);
  return lines;
}

/** 画一行：按对齐方式定位，两端对齐时把余量摊到字间。 */
function drawLine(line: LaidLine, left: number, width: number, baseline: number, align: DocxParagraph["align"], isLast: boolean): string {
  const start = left + line.indent;
  const avail = Math.max(width - line.indent, 8);
  let x = start;
  if (align === "center") x = start + Math.max(0, (avail - line.width) / 2);
  else if (align === "right") x = start + Math.max(0, avail - line.width);

  const justify = align === "both" && !isLast && !line.forced && line.width < avail;
  const gaps = justify ? Math.max(line.atoms.length - 1, 1) : 0;
  const extra = justify ? (avail - line.width) / gaps : 0;

  const parts: string[] = [];
  let drawn = 0;
  for (const atom of line.atoms) {
    if (atom.kind === "tab") {
      x += atom.width;
      continue;
    }
    if (atom.text) {
      parts.push(
        drawText(atom.text, atom.size, x, baseline, {
          bold: atom.bold,
          italic: atom.italic,
          underline: atom.underline,
          color: atom.color,
        }),
      );
    }
    x += atom.width;
    drawn += 1;
    if (justify && drawn < line.atoms.length) x += extra;
  }
  return parts.filter((part) => part !== "").join("\n");
}

/* ---------------- 流式内容：正文、单元格、页眉页脚共用 ---------------- */

/** 排版好的一块内容：知道多高多宽，也能把自己画在给定位置上。 */
type FlowItem = {
  height: number;
  /** 文字实际占的宽度（文本框对齐用）。 */
  width: number;
  /** 画完之后要不要换页（分页符）。 */
  pageBreak?: boolean;
  draw: (left: number, top: number) => string;
};

/** 段落 → 每行一块。 */
function paragraphItems(paragraph: DocxParagraph, width: number, page: DocxPage, resolve: (text: string) => string): FlowItem[] {
  const lines = layoutParagraph(paragraph, width, page, resolve);
  return lines.map((line, index) => {
    const isLast = index === lines.length - 1;
    const spaceAfter = isLast ? paragraph.spaceAfter : 0;
    return {
      height: line.height + spaceAfter,
      width: Math.min(line.indent + line.width, width),
      pageBreak: line.pageBreak,
      draw: (left, top) => drawLine(line, left, width, top - line.height * BASELINE_RATIO, paragraph.align, isLast),
    };
  });
}

/** 单元格里能放下的内容：段落逐行，嵌套表格整体一块。 */
function cellItems(cell: DocxCell, width: number, page: DocxPage, resolve: (text: string) => string): FlowItem[] {
  const items: FlowItem[] = [];
  for (const block of cell.blocks) {
    if (block.kind === "paragraph") {
      items.push(...paragraphItems(block, width, page, resolve));
      continue;
    }
    // 嵌套表格：先量好高度，画的时候用一个只收内容流的小表面（不再分页）
    const height = block.rows.reduce((sum, row) => sum + layoutRow(row, block, width, page, resolve).height, 0);
    items.push({
      height,
      width,
      draw: (left, top) => {
        const ops: string[] = [];
        let cursor = top;
        const sink: Sink = {
          page,
          push: (op) => {
            if (op) ops.push(op);
          },
          get y() {
            return cursor;
          },
          moveTo: (value) => {
            cursor = value;
          },
          newPage: () => undefined,
        };
        drawTable(sink, block, left, width, resolve, false);
        return ops.join("\n");
      },
    });
  }
  return items;
}

/* ---------------- 表格 ---------------- */

const paddingOf = (cell: DocxCell, table: DocxTable): Record<"top" | "left" | "bottom" | "right", number> => ({
  top: cell.padding.top ?? table.padding.top,
  left: cell.padding.left ?? table.padding.left,
  bottom: cell.padding.bottom ?? table.padding.bottom,
  right: cell.padding.right ?? table.padding.right,
});

/** 一行里排版好的单元格。 */
type LaidCell = {
  cell: DocxCell;
  /** 相对表格左边缘的偏移与宽度（pt）。 */
  offset: number;
  width: number;
  padding: Record<"top" | "left" | "bottom" | "right", number>;
  items: FlowItem[];
  /** 内容高度（含内边距）。 */
  contentHeight: number;
};

type LaidTableRow = { cells: LaidCell[]; height: number };

/** 空行也要占一行的高度。 */
const emptyLineHeight = (page: DocxPage): number => page.gridPitch ?? 12 * SINGLE_LINE_RATIO;

/** 单元格宽度：优先表格网格（跨列要累加），网格缺失时按表格可用宽度等分。 */
function cellWidthOf(cell: DocxCell, table: DocxTable, column: number, available: number, columns: number): number {
  if (table.widths.length) {
    let sum = 0;
    for (let step = 0; step < cell.span; step += 1) {
      sum += table.widths[Math.min(column + step, table.widths.length - 1)] ?? 0;
    }
    if (sum > 0) return sum;
  }
  return cell.width || (Math.max(available, 40) / Math.max(columns, 1)) * cell.span;
}

function layoutRow(row: DocxRow, table: DocxTable, available: number, page: DocxPage, resolve: (text: string) => string): LaidTableRow {
  const columns = Math.max(...row.cells.map((cell) => cell.span), 1);
  const cells: LaidCell[] = [];
  let offset = 0;
  let contentHeight = 0;
  let column = 0;

  for (const cell of row.cells) {
    const width = cellWidthOf(cell, table, column, available, columns);
    const padding = paddingOf(cell, table);
    const inner = Math.max(width - padding.left - padding.right, 4);
    // 竖向合并的续格由起始格负责内容与边框
    const items = cell.merged ? [] : cellItems(cell, inner, page, resolve);
    const height = padding.top + items.reduce((sum, item) => sum + item.height, 0) + padding.bottom;
    cells.push({ cell, offset, width, padding, items, contentHeight: height });
    contentHeight = Math.max(contentHeight, height);
    offset += width;
    column += cell.span;
  }

  const minimum = row.exactHeight ? 0 : (row.height ?? 0);
  const height = Math.max(contentHeight, minimum, contentHeight === 0 && minimum === 0 ? emptyLineHeight(page) : 0);
  return { cells, height };
}

/** 单元格某一边的边框：单元格自己写的优先，其次表格级（外框与内线分开）。 */
function borderFor(cell: DocxCell, table: DocxTable, side: "top" | "left" | "bottom" | "right", outer: boolean): Border {
  if (side in cell.borders) return cell.borders[side] ?? null;
  const key = outer ? side : side === "top" || side === "bottom" ? "insideH" : "insideV";
  return table.borders[key] ?? null;
}

/** 取内容的头几条：至少取一条，避免放不下时卡住。 */
function takeItems(items: readonly FlowItem[], from: number, limit: number): { count: number; height: number } {
  let height = 0;
  let count = 0;
  for (let index = from; index < items.length; index += 1) {
    const item = items[index]!;
    if (count > 0 && height + item.height > limit) break;
    height += item.height;
    count += 1;
    if (height >= limit) break;
  }
  return { count, height };
}

/**
 * 画一张表：从 `left` 往下排。
 *
 * `paginate` 为真时按页拆分（正文）：能整行放到下一页就整行挪过去，行比一页还高就
 * 从行内拆开；为假时（单元格里的嵌套表格）整块画在当前页。
 */
function drawTable(sink: Sink, table: DocxTable, left: number, width: number, resolve: (text: string) => string, paginate: boolean): void {
  const page = sink.page;
  const tableLeft = left + table.indent;
  const fullPage = page.height - page.marginTop - page.marginBottom;
  const rows = table.rows.map((row) => layoutRow(row, table, width, page, resolve));

  rows.forEach((row, rowIndex) => {
    const firstRow = rowIndex === 0;
    const lastRow = rowIndex === rows.length - 1;
    const cursors = row.cells.map(() => 0);
    const allDrawn = (): boolean => row.cells.every((cell, index) => cursors[index]! >= cell.items.length);
    let drawnHeight = 0;
    let firstChunk = true;

    while (drawnHeight < row.height - 0.01 || !allDrawn()) {
      const remaining = Math.max(row.height - drawnHeight, 0);
      let available = sink.y - page.marginBottom;
      if (paginate && available < 8) {
        sink.newPage();
        available = sink.y - page.marginBottom;
      }
      if (!paginate) {
        // 嵌套表格已经量好高度：整块画完，不再拆
        available = Math.max(remaining, 0.1);
      } else {
        const atPageTop = sink.y >= page.height - page.marginTop - 0.01;
        // 这一行能整行放到新页上就先挪过去，避免只剩半截挂在页尾
        if (remaining > available && remaining <= fullPage && !atPageTop) {
          sink.newPage();
          continue;
        }
      }

      // 还有行高要占（trHeight）就按剩余行高画；行高占完了只剩内容，就画到内容结束
      const top = sink.y;
      const takes = row.cells.map((cell, index) =>
        takeItems(cell.items, cursors[index]!, remaining > 0.01 ? Math.min(remaining, available) : available),
      );
      const contentHeight = Math.max(0, ...takes.map((take) => take.height));
      const blockHeight = Math.max(remaining > 0.01 ? Math.min(remaining, available) : 0.1, contentHeight, 0.1);
      const isLastChunk = remaining <= blockHeight + 0.01;
      const single = firstChunk && isLastChunk;

      // 边框：左右每块都画，上下只在表格/行的首尾画
      row.cells.forEach((cell, index) => {
        const bottom = top - blockHeight;
        const lastCell = index === row.cells.length - 1;
        const leftBorder = borderFor(cell.cell, table, "left", index === 0);
        if (leftBorder) {
          sink.push(lineOp(tableLeft + cell.offset, top, tableLeft + cell.offset, bottom, leftBorder.width, leftBorder.color));
        }
        const rightBorder = borderFor(cell.cell, table, "right", lastCell);
        if (rightBorder) {
          const x = tableLeft + cell.offset + cell.width;
          sink.push(lineOp(x, top, x, bottom, rightBorder.width, rightBorder.color));
        }
        if (firstChunk) {
          const topBorder = borderFor(cell.cell, table, "top", firstRow);
          if (topBorder) {
            sink.push(
              lineOp(tableLeft + cell.offset, top, tableLeft + cell.offset + cell.width, top, topBorder.width, topBorder.color),
            );
          }
        }
        if (isLastChunk) {
          const bottomBorder = borderFor(cell.cell, table, "bottom", lastRow);
          if (bottomBorder) {
            sink.push(
              lineOp(
                tableLeft + cell.offset,
                bottom,
                tableLeft + cell.offset + cell.width,
                bottom,
                bottomBorder.width,
                bottomBorder.color,
              ),
            );
          }
        }
      });

      // 内容：整行一次画完时按垂直对齐留白，拆成多块时从顶上接着排
      row.cells.forEach((cell, index) => {
        const take = takes[index]!;
        if (take.count === 0) return;
        const extra = single ? Math.max(row.height - cell.contentHeight, 0) : 0;
        const ratio = cell.cell.vAlign === "center" ? 0.5 : cell.cell.vAlign === "bottom" ? 1 : 0;
        let y = top - extra * ratio - cell.padding.top;
        const cellLeft = tableLeft + cell.offset + cell.padding.left;
        for (let step = cursors[index]!; step < cursors[index]! + take.count; step += 1) {
          const item = cell.items[step]!;
          sink.push(item.draw(cellLeft, y));
          y -= item.height;
        }
        cursors[index] = cursors[index]! + take.count;
      });

      drawnHeight += blockHeight;
      sink.moveTo(top - blockHeight);
      firstChunk = false;
    }
  });
}

/* ---------------- 页眉页脚 ---------------- */

/** 把一组内容条目按绝对位置画出来（页眉页脚不参与正文分页）。 */
function flowOps(items: readonly FlowItem[], left: number, top: number): string {
  const ops: string[] = [];
  let y = top;
  for (const item of items) {
    ops.push(item.draw(left, y));
    y -= item.height;
  }
  return ops.filter((op) => op !== "").join("\n");
}

/** 页眉（版心上方）或页脚（版心下方）的内容流。 */
function headerFooterOps(canvas: PageCanvas, part: DocxHeaderFooter | null, atTop: boolean, pageNumber: number, total: number): string {
  if (!part) return "";
  const page = canvas.page;
  const resolve = (text: string): string => text.split(PAGE_FIELD).join(String(pageNumber)).split(TOTAL_PAGES_FIELD).join(String(total));
  const itemsOf = (blocks: DocxHeaderFooter["blocks"]): FlowItem[] =>
    blocks.flatMap((block) => (block.kind === "paragraph" ? paragraphItems(block, canvas.width, page, resolve) : []));

  const items = itemsOf(part.blocks);
  const height = items.reduce((sum, item) => sum + item.height, 0);
  // 页眉从页眉线往下排；页脚以页脚线为底往上排
  const top = atTop ? page.height - page.header : page.footer + height;
  const ops = [flowOps(items, canvas.left, top)];

  // 文本框（页脚里的页码）：按自己的水平对齐画在页眉页脚同一行上
  for (const box of part.boxes) {
    const boxItems = itemsOf(box.blocks);
    const boxWidth = Math.max(...boxItems.map((item) => item.width), 0);
    const left =
      box.align === "center"
        ? canvas.left + (canvas.width - boxWidth) / 2
        : box.align === "right"
          ? canvas.left + canvas.width - boxWidth
          : canvas.left;
    ops.push(flowOps(boxItems, left, top));
  }
  return ops.filter((op) => op !== "").join("\n");
}

/* ---------------- 文件组装 ---------------- */

/** 各页的内容流拼成 PDF：1 目录、2 页树、3-4 字体，之后每页「页对象 + 内容流」。 */
function assemble(pages: readonly string[], page: DocxPage): Buffer {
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
  put(4, "<< /Type /Font /Subtype /Type0 /BaseFont /STSong-Light /Encoding /UniGB-UCS2-H /DescendantFonts [3 0 R] >>");

  pages.forEach((content, index) => {
    put(
      pageId(index),
      `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${page.width.toFixed(2)} ${page.height.toFixed(2)}] ` +
        `/Resources << /Font << /F1 1 0 R /F2 4 0 R >> >> /Contents ${contentId(index)} 0 R >>`,
    );
    put(contentId(index), `<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
  });

  put(catalogId, `<< /Type /Catalog /Pages ${pagesId} 0 R >>`);
  put(pagesId, `<< /Type /Pages /Kids [${pages.map((_, index) => `${pageId(index)} 0 R`).join(" ")}] /Count ${pages.length} >>`);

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

  const bytes = Buffer.alloc(out.length);
  for (let index = 0; index < out.length; index += 1) bytes[index] = out.charCodeAt(index) & 0xff;
  return bytes;
}

/* ---------------- 对外入口 ---------------- */

/** 按模板的排版把纪要画成 PDF，返回文件字节。 */
export function renderDocxPdf(doc: DocxDocument): Buffer {
  const canvas = new PageCanvas(doc.page);
  // 正文里出现页码域时无从得知当前页号（页面还没分完），按第 1 页兜底
  const resolveBody = (text: string): string => text.split(PAGE_FIELD).join("1").split(TOTAL_PAGES_FIELD).join("1");

  doc.blocks.forEach((block, index) => {
    if (block.kind !== "paragraph") {
      drawTable(canvas, block, canvas.left, canvas.width, resolveBody, true);
      return;
    }
    if (block.pageBreakBefore && index > 0) canvas.newPage();
    paragraphItems(block, canvas.width, doc.page, resolveBody).forEach((item, lineIndex) => {
      // 段前间距只在还留在本页时保留（换页后丢掉，与 Word 一致）
      const leading = lineIndex === 0 ? block.spaceBefore : 0;
      const paginated = canvas.ensure(item.height + leading);
      if (!paginated && leading) canvas.moveTo(canvas.y - leading);
      canvas.push(item.draw(canvas.left, canvas.y));
      canvas.advance(item.height);
      if (item.pageBreak) canvas.newPage();
    });
  });

  const pages = canvas.finish({
    header: (pageNumber, total) => headerFooterOps(canvas, doc.header, true, pageNumber, total),
    footer: (pageNumber, total) => headerFooterOps(canvas, doc.footer, false, pageNumber, total),
  });
  return assemble(pages, doc.page);
}
