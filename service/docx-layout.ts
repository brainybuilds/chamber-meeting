import { HttpError } from "./http";

/**
 * 把 docx 的排版部件解析成「渲染模型」，供服务端自己画 PDF。
 *
 * 与「只取首字号 + 对齐」的朴素做法不同，这里按 Word 的规则把样式继承算完再交给
 * 渲染层，于是模板里的版式能原样落到 PDF 上：
 *
 * ```
 * 段落：docDefaults → 默认段落样式（含 basedOn 链）→ pStyle → 段落直接格式
 * 文字：默认文字格式 → 段落样式 rPr → 段落标记 rPr（w:pPr/w:rPr）→ rStyle → run 直接格式
 * ```
 *
 * 覆盖：页面尺寸/方向/页边距、逐 run 的字号/加粗/斜体/下划线/颜色/字体、段落对齐、
 * 左右与首行（悬挂）缩进、段前段后间距与行距（含文档网格行高）、分页符、表格的
 * 列宽/表格缩进/单元格合并（gridSpan）/边框/内边距/垂直对齐/行高、页眉页脚
 * （含文本框里的 PAGE / NUMPAGES 页码域）。
 *
 * 不进模型的东西：图片、编号列表（numbering）、图表、公式、跨行合并（vMerge）内容、
 * 浮动对象的任意定位、主题字体与嵌入字体——它们在 PDF 里不出现或按缺省字体画，
 * docx 本体不受影响。
 */

/** 模板没写字号时的默认值（Word 的默认字号是 10pt）。 */
const DEFAULT_SIZE = 10;
/** twips（1/20 pt）→ pt。 */
const TWIPS = 20;
/** 半磅 → pt（`w:sz`）。 */
const HALF_POINT = 2;
/** 1/8 磅 → pt（边框 `w:sz`）。 */
const EIGHTH_POINT = 8;
/** Word 单倍行高约为字号的这个倍数（宋体一类中文字体的行距偏大）。 */
export const SINGLE_LINE_RATIO = 1.3;

/* ---------------- XML 文本 ---------------- */

export const unescapeXml = (text: string): string =>
  text
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_match, hex: string) => String.fromCodePoint(Number.parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_match, digits: string) => String.fromCodePoint(Number.parseInt(digits, 10)))
    // & 必须最后替换，否则 &amp;lt; 会被解成 <
    .replace(/&amp;/g, "&");

export const escapeXml = (text: string): string =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/* ---------------- 词法：够用的标签扫描 ---------------- */

type Token =
  | { kind: "open"; name: string; attrs: string; selfClosing: boolean }
  | { kind: "close"; name: string }
  | { kind: "text"; text: string };

/** 标签名允许的字符集与 OOXML 一致；属性值里的 `>` 由引号分支挡掉。 */
const TAG = /<(\/?)([A-Za-z0-9:._-]+)((?:"[^"]*"|[^>"])*?)(\/?)>/g;

/** 取出某个属性的值；不存在时返回 null。 */
function attrOf(attrs: string, name: string): string | null {
  const match = new RegExp(`(?:^|\\s)${name.replace(/[:.]/g, "\\$&")}="([^"]*)"`).exec(attrs);
  return match ? match[1]! : null;
}

const intOf = (value: string | null): number | null => {
  if (!value) return null;
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : null;
};

/** `w:val="0" / "false" / "off"` 都表示关。 */
const isOff = (value: string | null): boolean => value === "0" || value === "false" || value === "off";

function tokenize(xml: string): Token[] {
  const tokens: Token[] = [];
  let cursor = 0;
  for (const match of xml.matchAll(TAG)) {
    const at = match.index ?? 0;
    if (at > cursor) tokens.push({ kind: "text", text: xml.slice(cursor, at) });
    cursor = at + match[0].length;
    const name = match[2]!;
    if (match[1] === "/") {
      tokens.push({ kind: "close", name });
      continue;
    }
    tokens.push({ kind: "open", name, attrs: match[3] ?? "", selfClosing: match[4] === "/" });
  }
  return tokens;
}

type Cursor = { i: number };
type Range = { start: number; end: number };

/** 一个元素占的标记范围：`start` 是开标签，`end` 是闭合标签（自闭合时两者相同）。 */
function elementRange(tokens: readonly Token[], start: number): Range {
  const open = tokens[start];
  if (!open || open.kind !== "open" || open.selfClosing) return { start, end: start };
  let depth = 0;
  for (let index = start; index < tokens.length; index += 1) {
    const token = tokens[index]!;
    if (token.kind === "open" && token.name === open.name && !token.selfClosing) depth += 1;
    else if (token.kind === "close" && token.name === open.name) {
      depth -= 1;
      if (depth === 0) return { start, end: index };
    }
  }
  return { start, end: tokens.length - 1 };
}

/** 找某个元素下的直接子元素，返回它的下标；没有时返回 -1。 */
function findChild(tokens: readonly Token[], range: Range, name: string): number {
  let depth = 0;
  for (let index = range.start + 1; index < range.end; index += 1) {
    const token = tokens[index]!;
    if (token.kind === "text") continue;
    if (token.kind === "close") {
      depth -= 1;
      continue;
    }
    if (depth === 0 && token.name === name) return index;
    if (!token.selfClosing) depth += 1;
  }
  return -1;
}

/* ---------------- 属性：文字 / 段落 / 表格 ---------------- */

type RunProps = {
  size?: number;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  /** `rrggbb`；自动色记为 null。 */
  color?: string | null;
  /** 主字体名（东文优先），渲染层据此归类。 */
  font?: string;
};

export type Align = "left" | "center" | "right" | "both";

type ParaProps = {
  styleId?: string;
  align?: Align;
  indentLeft?: number;
  indentRight?: number;
  /** 首行缩进（pt）；负数表示悬挂缩进。 */
  indentFirst?: number;
  spaceBefore?: number;
  spaceAfter?: number;
  /** 行距：lineRule 为 auto 时是「行数的 240 分之一」，exact/atLeast 时是 twips。 */
  line?: number;
  lineRule?: "auto" | "exact" | "atLeast";
  snapToGrid?: boolean;
  pageBreakBefore?: boolean;
};

/** 边框；`nil` / `none` 记为 null。 */
export type Border = { width: number; color: string | null } | null;

type TableProps = {
  styleId?: string;
  indent?: number;
  borders?: Partial<Record<"top" | "left" | "bottom" | "right" | "insideH" | "insideV", Border>>;
  padding?: Partial<Record<"top" | "left" | "bottom" | "right", number>>;
};

type StyleDef = {
  basedOn?: string;
  /** 段落样式里的 rPr：段内所有 run 的默认格式。 */
  rPr?: RunProps;
  pPr?: ParaProps;
  tblPr?: TableProps;
};

type Styles = {
  /** docDefaults 的默认文字格式。 */
  defaultRun: RunProps;
  /** 默认段落样式（`w:default="1"`）的文字格式。 */
  defaultParagraphRun: RunProps;
  /** 默认段落样式（`w:default="1"`）的段落格式。 */
  defaultParagraph: ParaProps;
  /** 默认表格样式（`w:default="1"`）。 */
  defaultTable: TableProps;
  byId: Map<string, StyleDef>;
};

/** 颜色：`auto` 与空值都表示自动。 */
const colorOf = (value: string | null): string | null => (!value || value === "auto" ? null : value.toLowerCase());

function readBorder(attrs: string): Border {
  const style = attrOf(attrs, "w:val");
  if (!style || style === "nil" || style === "none") return null;
  const eighths = intOf(attrOf(attrs, "w:sz")) ?? 4;
  return { width: Math.max(eighths / EIGHTH_POINT, 0.25), color: colorOf(attrOf(attrs, "w:color")) };
}

/** 文字格式（`w:rPr`）。 */
function readRunProps(tokens: readonly Token[], range: Range): RunProps {
  const props: RunProps = {};
  for (let index = range.start + 1; index < range.end; index += 1) {
    const token = tokens[index]!;
    if (token.kind !== "open") continue;
    switch (token.name) {
      case "w:b":
        props.bold = !isOff(attrOf(token.attrs, "w:val"));
        break;
      case "w:i":
        props.italic = !isOff(attrOf(token.attrs, "w:val"));
        break;
      case "w:u": {
        const value = attrOf(token.attrs, "w:val");
        props.underline = !value || value === "single" || value === "words" || value === "double";
        break;
      }
      case "w:sz": {
        const value = intOf(attrOf(token.attrs, "w:val"));
        if (value) props.size = value / HALF_POINT;
        break;
      }
      case "w:color":
        props.color = colorOf(attrOf(token.attrs, "w:val"));
        break;
      case "w:rFonts": {
        const font = attrOf(token.attrs, "w:eastAsia") || attrOf(token.attrs, "w:ascii");
        if (font) props.font = font;
        break;
      }
      default:
        break;
    }
  }
  return props;
}

/** 段落格式（`w:pPr`）。 */
function readParaProps(tokens: readonly Token[], range: Range): ParaProps {
  const props: ParaProps = {};
  for (let index = range.start + 1; index < range.end; index += 1) {
    const token = tokens[index]!;
    if (token.kind !== "open") continue;
    const value = attrOf(token.attrs, "w:val");
    switch (token.name) {
      case "w:pStyle":
        if (value) props.styleId = value;
        break;
      case "w:jc":
        if (value === "center") props.align = "center";
        else if (value === "right" || value === "end") props.align = "right";
        else if (value === "both" || value === "distribute") props.align = "both";
        else props.align = "left";
        break;
      case "w:ind": {
        const left = intOf(attrOf(token.attrs, "w:left")) ?? intOf(attrOf(token.attrs, "w:start"));
        if (left !== null) props.indentLeft = left / TWIPS;
        const right = intOf(attrOf(token.attrs, "w:right")) ?? intOf(attrOf(token.attrs, "w:end"));
        if (right !== null) props.indentRight = right / TWIPS;
        // 首行看 firstLine，悬挂缩进写成负数；Word 同时会写 *Chars，取 twips 那份更准
        const firstLine = intOf(attrOf(token.attrs, "w:firstLine"));
        const hanging = intOf(attrOf(token.attrs, "w:hanging"));
        if (firstLine !== null) props.indentFirst = firstLine / TWIPS;
        else if (hanging !== null) props.indentFirst = -hanging / TWIPS;
        break;
      }
      case "w:spacing": {
        const before = intOf(attrOf(token.attrs, "w:before"));
        if (before !== null) props.spaceBefore = before / TWIPS;
        const after = intOf(attrOf(token.attrs, "w:after"));
        if (after !== null) props.spaceAfter = after / TWIPS;
        const line = intOf(attrOf(token.attrs, "w:line"));
        if (line !== null) props.line = line;
        const rule = attrOf(token.attrs, "w:lineRule");
        if (rule === "exact") props.lineRule = "exact";
        else if (rule === "atLeast") props.lineRule = "atLeast";
        else if (rule === "auto") props.lineRule = "auto";
        break;
      }
      case "w:snapToGrid":
        props.snapToGrid = !isOff(value);
        break;
      case "w:pageBreakBefore":
        props.pageBreakBefore = !isOff(value);
        break;
      default:
        break;
    }
  }
  return props;
}

/** 表格格式（`w:tblPr`）。 */
function readTableProps(tokens: readonly Token[], range: Range): TableProps {
  const props: TableProps = {};
  for (let index = range.start + 1; index < range.end; index += 1) {
    const token = tokens[index]!;
    if (token.kind !== "open") continue;
    if (token.name === "w:tblStyle") props.styleId = attrOf(token.attrs, "w:val") ?? undefined;
    else if (token.name === "w:tblInd") {
      const value = intOf(attrOf(token.attrs, "w:w"));
      if (value !== null && attrOf(token.attrs, "w:type") !== "pct") props.indent = value / TWIPS;
    } else if (token.name === "w:tblBorders") props.borders = readBorderSet(tokens, elementRange(tokens, index));
    else if (token.name === "w:tblCellMar") props.padding = readCellMar(tokens, elementRange(tokens, index));
  }
  return props;
}

type BorderName = "top" | "left" | "bottom" | "right" | "insideH" | "insideV";
type PaddingName = "top" | "left" | "bottom" | "right";

const borderName = (name: string): BorderName | null => {
  switch (name) {
    case "w:top":
      return "top";
    case "w:left":
    case "w:start":
      return "left";
    case "w:bottom":
      return "bottom";
    case "w:right":
    case "w:end":
      return "right";
    case "w:insideH":
      return "insideH";
    case "w:insideV":
      return "insideV";
    default:
      return null;
  }
};

/** 一组边框（`w:tblBorders` / `w:tcBorders`）。 */
function readBorderSet(
  tokens: readonly Token[],
  range: Range,
): Partial<Record<"top" | "left" | "bottom" | "right" | "insideH" | "insideV", Border>> {
  const set: Partial<Record<BorderName, Border>> = {};
  for (let index = range.start + 1; index < range.end; index += 1) {
    const token = tokens[index]!;
    if (token.kind !== "open") continue;
    const name = borderName(token.name);
    if (name) set[name] = readBorder(token.attrs);
  }
  return set;
}

/** 单元格内边距（`w:tblCellMar` / `w:tcMar`）。 */
function readCellMar(tokens: readonly Token[], range: Range): Partial<Record<PaddingName, number>> {
  const mar: Partial<Record<PaddingName, number>> = {};
  for (let index = range.start + 1; index < range.end; index += 1) {
    const token = tokens[index]!;
    if (token.kind !== "open") continue;
    const name = borderName(token.name);
    if (!name || name.startsWith("inside")) continue;
    const value = intOf(attrOf(token.attrs, "w:w"));
    if (value !== null && attrOf(token.attrs, "w:type") !== "pct") mar[name as PaddingName] = value / TWIPS;
  }
  return mar;
}

/* ---------------- styles.xml ---------------- */

const emptyStyles = (): Styles => ({
  defaultRun: {},
  defaultParagraphRun: {},
  defaultParagraph: {},
  defaultTable: {},
  byId: new Map(),
});

/** 后写的键覆盖先写的键；`undefined` 不覆盖。 */
function mergeProps<T extends object>(base: T, patch: T): T {
  const out = { ...base } as Record<string, unknown>;
  for (const [key, value] of Object.entries(patch)) {
    if (value !== undefined) out[key] = value;
  }
  return out as T;
}

function parseStyles(stylesXml: string): Styles {
  const styles = emptyStyles();
  if (!stylesXml) return styles;

  const tokens = tokenize(stylesXml);
  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index]!;
    if (token.kind !== "open" || token.name !== "w:style") continue;

    const range = elementRange(tokens, index);
    const id = attrOf(token.attrs, "w:styleId");
    const type = attrOf(token.attrs, "w:type") ?? "paragraph";
    const isDefault = attrOf(token.attrs, "w:default") === "1";
    if (!id) continue;

    const def: StyleDef = {};
    const basedOn = findChild(tokens, range, "w:basedOn");
    if (basedOn >= 0) {
      const token2 = tokens[basedOn]!;
      def.basedOn = token2.kind === "open" ? (attrOf(token2.attrs, "w:val") ?? undefined) : undefined;
    }
    const rPr = findChild(tokens, range, "w:rPr");
    if (rPr >= 0) def.rPr = readRunProps(tokens, elementRange(tokens, rPr));
    const pPr = findChild(tokens, range, "w:pPr");
    if (pPr >= 0) def.pPr = readParaProps(tokens, elementRange(tokens, pPr));
    const tblPr = findChild(tokens, range, "w:tblPr");
    if (tblPr >= 0) def.tblPr = readTableProps(tokens, elementRange(tokens, tblPr));

    if (isDefault) {
      if (type === "paragraph") {
        if (def.pPr) styles.defaultParagraph = mergeProps(styles.defaultParagraph, def.pPr);
        if (def.rPr) styles.defaultParagraphRun = mergeProps(styles.defaultParagraphRun, def.rPr);
      } else if (type === "character" && def.rPr) styles.defaultRun = mergeProps(styles.defaultRun, def.rPr);
      else if (type === "table" && def.tblPr) styles.defaultTable = mergeProps(styles.defaultTable, def.tblPr);
    }
    styles.byId.set(id, def);
    index = range.end;
  }
  return styles;
}

/** 样式链上的某一类属性（沿 basedOn 递归，父在前子在后）。 */
function styleChain<T extends object>(styles: Styles, id: string | undefined, pick: (def: StyleDef) => T | undefined): T[] {
  const chain: T[] = [];
  const seen = new Set<string>();
  let current = id;
  while (current && !seen.has(current)) {
    seen.add(current);
    const def = styles.byId.get(current);
    if (!def) break;
    const value = pick(def);
    if (value) chain.unshift(value);
    current = def.basedOn;
  }
  return chain;
}

/* ---------------- 渲染模型 ---------------- */

export type DocxRun = {
  text: string;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  /** 字号（pt）。 */
  size: number;
  /** 颜色 `rrggbb`；null 表示自动色（按黑色画）。 */
  color: string | null;
  /** 字体名，渲染层只用来区分衬线/黑体/等宽。 */
  font: string;
};

export type DocxParagraph = {
  kind: "paragraph";
  runs: DocxRun[];
  /** 段落标记的字号：空段落也要占一行，行高按它算。 */
  size: number;
  align: Align;
  indentLeft: number;
  indentRight: number;
  /** 正数为首行缩进，负数为悬挂缩进（pt）。 */
  indentFirst: number;
  spaceBefore: number;
  spaceAfter: number;
  /** 行距：`exact` 是固定值（pt），`atLeast` 是最小值（pt），`single` 时看 lineMultiple。 */
  lineHeight: number | null;
  lineRule: "single" | "exact" | "atLeast";
  /** 单倍行距时的倍数（`w:line` 为 auto 时的 240 分之一）。 */
  lineMultiple: number;
  snapToGrid: boolean;
  pageBreakBefore: boolean;
};

export type DocxCell = {
  /** 横向合并的列数（`w:gridSpan`）。 */
  span: number;
  /** 竖向合并里「续行」的单元格：内容与边框由起始格负责，这里不画。 */
  merged: boolean;
  vAlign: "top" | "center" | "bottom";
  /** 合并后的宽度（pt）；网格缺失时用 `w:tcW`。 */
  width: number;
  borders: Partial<Record<"top" | "left" | "bottom" | "right", Border>>;
  padding: Partial<Record<"top" | "left" | "bottom" | "right", number>>;
  blocks: DocxBlock[];
};

export type DocxRow = { height: number | null; exactHeight: boolean; cells: DocxCell[] };

export type DocxTable = {
  kind: "table";
  /** 各列宽度（pt），来自 `w:tblGrid`。 */
  widths: number[];
  /** 表格整体缩进（pt，可为负：模板常用来把表格挪到页边距外）。 */
  indent: number;
  borders: Partial<Record<"top" | "left" | "bottom" | "right" | "insideH" | "insideV", Border>>;
  padding: Record<"top" | "left" | "bottom" | "right", number>;
  rows: DocxRow[];
};

export type DocxBlock = DocxParagraph | DocxTable;

export type DocxPage = {
  width: number;
  height: number;
  marginTop: number;
  marginRight: number;
  marginBottom: number;
  marginLeft: number;
  /** 页眉距页面顶端的距离（pt）。 */
  header: number;
  /** 页脚距页面底端的距离（pt）。 */
  footer: number;
  /** 文档网格的行间距（pt）；null 表示没有网格。 */
  gridPitch: number | null;
};

export type DocxHeaderFooter = {
  blocks: DocxBlock[];
  /** 文本框里的内容（页码就写在这种悬浮文本框里），按这个对齐画在同一行。 */
  boxes: Array<{ align: "left" | "center" | "right"; blocks: DocxBlock[] }>;
};

export type DocxDocument = {
  page: DocxPage;
  blocks: DocxBlock[];
  header: DocxHeaderFooter | null;
  footer: DocxHeaderFooter | null;
};

export type DocxParts = {
  document: string;
  styles?: string;
  headers?: string[];
  footers?: string[];
};

/** 页码域：渲染时换成当前页（NUMPAGES 换成总页数）。 */
export const PAGE_FIELD = "\u0001";
export const TOTAL_PAGES_FIELD = "\u0002";
/** 分页符（`<w:br w:type="page"/>`）。 */
export const PAGE_BREAK = "\u0003";
/** 单元格内边距缺省值（pt）：与 Word 的 Normal Table 一致。 */
const DEFAULT_PADDING: Record<PaddingName, number> = { top: 0, left: 5.4, bottom: 0, right: 5.4 };

type ParseContext = {
  styles: Styles;
  /** 页眉页脚里的文本框内容收集到这里。 */
  boxes: Array<{ align: "left" | "center" | "right"; blocks: DocxBlock[] }>;
  /** 是否收集文本框（只有页眉页脚需要）。 */
  collectBoxes: boolean;
  /** 当前悬浮对象的水平对齐（`<wp:align>`），供文本框使用。 */
  pendingBoxAlign: "left" | "center" | "right";
};

/* ---------------- 文字：一段里的若干 run ---------------- */

function toRun(text: string, props: RunProps): DocxRun {
  return {
    text,
    bold: props.bold === true,
    italic: props.italic === true,
    underline: props.underline === true,
    size: props.size && props.size > 0 ? props.size : DEFAULT_SIZE,
    color: props.color ?? null,
    font: props.font ?? "",
  };
}

/** 合并基础文字格式与一段 run 的链：默认 → 段落样式 → 段落标记 → rStyle → 直接格式。 */
function resolveRun(styles: Styles, base: RunProps, chain: RunProps[], direct: RunProps): RunProps {
  let out: RunProps = mergeProps(mergeProps(styles.defaultRun, styles.defaultParagraphRun), base);
  for (const props of chain) out = mergeProps(out, props);
  return mergeProps(out, direct);
}

/**
 * 悬浮对象的水平对齐（`<wp:align>left|center|right</wp:align>`）：页脚里的页码
 * 文本框靠它定位。VML 回退分支里的 `mso-position-horizontal` 也算一份。
 */
function boxAlignOf(tokens: readonly Token[], range: Range): "left" | "center" | "right" | null {
  for (let index = range.start; index <= range.end; index += 1) {
    const token = tokens[index]!;
    if (token.kind !== "open" || token.name !== "wp:align") continue;
    const next = tokens[index + 1];
    const value = next && next.kind === "text" ? next.text.trim() : "";
    if (value === "left" || value === "center" || value === "right") return value;
  }
  return null;
}

/** 解析一个段落里的所有 run。 */
function parseRuns(tokens: readonly Token[], range: Range, base: RunProps, ctx: ParseContext): DocxRun[] {
  const runs: DocxRun[] = [];
  let current: RunProps = {};
  let runStyle: string | undefined;
  let text = "";
  let insideText = false;
  let insideInstr = false;
  let fieldCode: string | null = null;
  let fieldResult = false;

  const flush = (): void => {
    if (!text) return;
    const chain = styleChain(ctx.styles, runStyle, (def) => def.rPr);
    runs.push(toRun(text, resolveRun(ctx.styles, base, chain, current)));
    text = "";
  };

  for (let index = range.start + 1; index < range.end; index += 1) {
    const token = tokens[index]!;
    if (token.kind === "text") {
      if (insideInstr && fieldCode !== null) fieldCode += unescapeXml(token.text);
      else if (insideText && !fieldResult) text += unescapeXml(token.text);
      continue;
    }
    if (token.kind === "open") {
      switch (token.name) {
        case "w:r":
          current = {};
          runStyle = undefined;
          break;
        case "w:rPr": {
          const inner = elementRange(tokens, index);
          current = readRunProps(tokens, inner);
          index = inner.end;
          break;
        }
        case "w:rStyle":
          runStyle = attrOf(token.attrs, "w:val") ?? undefined;
          break;
        case "w:t":
          insideText = true;
          break;
        case "w:tab":
          text += "\t";
          break;
        case "w:br":
          text += attrOf(token.attrs, "w:type") === "page" ? PAGE_BREAK : "\n";
          break;
        case "w:cr":
          text += "\n";
          break;
        case "w:noBreakHyphen":
          text += "-";
          break;
        case "w:fldSimple": {
          const instr = attrOf(token.attrs, "w:instr") ?? "";
          if (/NUMPAGES/i.test(instr)) text += TOTAL_PAGES_FIELD;
          else if (/PAGE/i.test(instr)) text += PAGE_FIELD;
          // 其它域（DATE 之类）整段丢掉：里面的缓存值不该当正文
          index = elementRange(tokens, index).end;
          break;
        }
        case "w:instrText":
          insideInstr = true;
          if (fieldCode === null) fieldCode = "";
          break;
        case "w:fldChar": {
          const type = attrOf(token.attrs, "w:fldCharType");
          if (type === "begin") {
            fieldCode = "";
            fieldResult = false;
          } else if (type === "separate") {
            // 页码域用占位符表示，缓存的旧页码丢掉
            const code = fieldCode ?? "";
            if (/NUMPAGES/i.test(code)) text += TOTAL_PAGES_FIELD;
            else if (/PAGE/i.test(code)) text += PAGE_FIELD;
            fieldResult = true;
          } else if (type === "end") {
            fieldCode = null;
            fieldResult = false;
          }
          break;
        }
        case "w:txbxContent": {
          const inner = elementRange(tokens, index);
          if (ctx.collectBoxes) {
            ctx.boxes.push({
              align: ctx.pendingBoxAlign,
              blocks: parseBlocks(tokens, { i: inner.start }, "w:txbxContent", ctx),
            });
          }
          index = inner.end;
          break;
        }
        case "w:drawing":
        case "w:pict":
        case "w:object": {
          // 图形对象本身不进模型，但里面的文本框（页码）要收进来：
          // 先记下悬浮对象的水平对齐，再继续往下扫到 w:txbxContent
          if (ctx.collectBoxes) {
            const align = boxAlignOf(tokens, elementRange(tokens, index));
            if (align) ctx.pendingBoxAlign = align;
          }
          break;
        }
        case "mc:Fallback": {
          // VML 回退分支与 modern 分支内容重复，整段丢掉
          index = elementRange(tokens, index).end;
          break;
        }
        default:
          break;
      }
      continue;
    }
    if (token.name === "w:t") insideText = false;
    else if (token.name === "w:instrText") insideInstr = false;
    else if (token.name === "w:r") flush();
  }
  flush();
  return runs;
}

/* ---------------- 段落 ---------------- */

function parseParagraph(tokens: readonly Token[], cursor: Cursor, ctx: ParseContext): DocxParagraph {
  const range = elementRange(tokens, cursor.i);
  cursor.i = range.end + 1;

  const pPrIndex = findChild(tokens, range, "w:pPr");
  let direct: ParaProps = {};
  let markRun: RunProps = {};
  if (pPrIndex >= 0) {
    const pPrRange = elementRange(tokens, pPrIndex);
    direct = readParaProps(tokens, pPrRange);
    const markIndex = findChild(tokens, pPrRange, "w:rPr");
    if (markIndex >= 0) markRun = readRunProps(tokens, elementRange(tokens, markIndex));
  }

  // 段落格式：docDefaults 的默认段落样式 → pStyle 链 → 段落直接格式
  let props: ParaProps = { ...ctx.styles.defaultParagraph };
  for (const chain of styleChain(ctx.styles, direct.styleId, (def) => def.pPr)) props = mergeProps(props, chain);
  props = mergeProps(props, direct);

  // 段内文字的基准格式：段落样式 rPr → 段落标记 rPr
  let base: RunProps = {};
  for (const chain of styleChain(ctx.styles, direct.styleId, (def) => def.rPr)) base = mergeProps(base, chain);
  base = mergeProps(base, markRun);

  const runs = parseRuns(tokens, range, base, ctx);
  const lineRule = props.lineRule === "exact" ? "exact" : props.lineRule === "atLeast" ? "atLeast" : "single";
  const markSize = resolveRun(ctx.styles, base, [], {}).size;
  return {
    kind: "paragraph",
    runs,
    size: markSize && markSize > 0 ? markSize : DEFAULT_SIZE,
    align: props.align ?? "left",
    indentLeft: props.indentLeft ?? 0,
    indentRight: props.indentRight ?? 0,
    indentFirst: props.indentFirst ?? 0,
    spaceBefore: props.spaceBefore ?? 0,
    spaceAfter: props.spaceAfter ?? 0,
    lineHeight: lineRule === "single" ? null : ((props.line ?? 0) / TWIPS),
    lineRule,
    lineMultiple: lineRule === "single" && props.lineRule === "auto" && props.line ? props.line / 240 : 1,
    snapToGrid: props.snapToGrid !== false,
    pageBreakBefore: props.pageBreakBefore === true,
  };
}

/* ---------------- 表格 ---------------- */

function parseCell(tokens: readonly Token[], cursor: Cursor, ctx: ParseContext): DocxCell {
  const range = elementRange(tokens, cursor.i);
  cursor.i = range.end + 1;

  let span = 1;
  let merged = false;
  let width = 0;
  let vAlign: DocxCell["vAlign"] = "top";
  let borders: DocxCell["borders"] = {};
  let padding: Partial<Record<PaddingName, number>> = {};

  const tcPrIndex = findChild(tokens, range, "w:tcPr");
  if (tcPrIndex >= 0) {
    const tcPrRange = elementRange(tokens, tcPrIndex);
    for (let index = tcPrRange.start + 1; index < tcPrRange.end; index += 1) {
      const token = tokens[index]!;
      if (token.kind !== "open") continue;
      if (token.name === "w:gridSpan") span = intOf(attrOf(token.attrs, "w:val")) ?? 1;
      else if (token.name === "w:vMerge") merged = attrOf(token.attrs, "w:val") !== "restart";
      else if (token.name === "w:tcW") {
        const value = intOf(attrOf(token.attrs, "w:w"));
        if (value && attrOf(token.attrs, "w:type") !== "pct") width = value / TWIPS;
      } else if (token.name === "w:vAlign") {
        const value = attrOf(token.attrs, "w:val");
        if (value === "center") vAlign = "center";
        else if (value === "bottom") vAlign = "bottom";
      } else if (token.name === "w:tcBorders") borders = readBorderSet(tokens, elementRange(tokens, index));
      else if (token.name === "w:tcMar") padding = readCellMar(tokens, elementRange(tokens, index));
    }
  }

  const blocks = parseBlocks(tokens, { i: range.start }, "w:tc", ctx);
  return { span: Math.max(1, span), merged, vAlign, width, borders, padding, blocks };
}

function parseRow(tokens: readonly Token[], cursor: Cursor, ctx: ParseContext, gridCols: number[]): DocxRow {
  const range = elementRange(tokens, cursor.i);
  cursor.i = range.end + 1;

  let height: number | null = null;
  let exactHeight = false;
  const trPrIndex = findChild(tokens, range, "w:trPr");
  if (trPrIndex >= 0) {
    const trPrRange = elementRange(tokens, trPrIndex);
    for (let index = trPrRange.start + 1; index < trPrRange.end; index += 1) {
      const token = tokens[index]!;
      if (token.kind !== "open" || token.name !== "w:trHeight") continue;
      const value = intOf(attrOf(token.attrs, "w:val"));
      if (value) height = value / TWIPS;
      exactHeight = attrOf(token.attrs, "w:hRule") === "exact";
    }
  }

  const cells: DocxCell[] = [];
  let column = 0;
  for (let index = range.start + 1; index < range.end; index += 1) {
    const token = tokens[index]!;
    if (token.kind !== "open" || token.name !== "w:tc") continue;
    const cellCursor: Cursor = { i: index };
    const cell = parseCell(tokens, cellCursor, ctx);
    // 列宽以表格网格为准（固定布局下 Word 就是这么排的），网格没有才用 tcW
    let gridWidth = 0;
    for (let step = 0; step < cell.span; step += 1) gridWidth += gridCols[column + step] ?? 0;
    cell.width = gridWidth || cell.width;
    column += cell.span;
    cells.push(cell);
    index = cellCursor.i - 1;
  }
  return { height, exactHeight, cells };
}

function parseTable(tokens: readonly Token[], cursor: Cursor, ctx: ParseContext): DocxTable {
  const range = elementRange(tokens, cursor.i);
  cursor.i = range.end + 1;

  let props: TableProps = { ...ctx.styles.defaultTable };
  const tblPrIndex = findChild(tokens, range, "w:tblPr");
  if (tblPrIndex >= 0) {
    const direct = readTableProps(tokens, elementRange(tokens, tblPrIndex));
    for (const chain of styleChain(ctx.styles, direct.styleId, (def) => def.tblPr)) props = mergeProps(props, chain);
    props = mergeProps(props, direct);
  }

  const gridCols: number[] = [];
  const gridIndex = findChild(tokens, range, "w:tblGrid");
  if (gridIndex >= 0) {
    const gridRange = elementRange(tokens, gridIndex);
    for (let index = gridRange.start + 1; index < gridRange.end; index += 1) {
      const token = tokens[index]!;
      if (token.kind !== "open" || token.name !== "w:gridCol") continue;
      const value = intOf(attrOf(token.attrs, "w:w"));
      if (value) gridCols.push(value / TWIPS);
    }
  }

  const rows: DocxRow[] = [];
  for (let index = range.start + 1; index < range.end; index += 1) {
    const token = tokens[index]!;
    if (token.kind !== "open" || token.name !== "w:tr") continue;
    const rowCursor: Cursor = { i: index };
    rows.push(parseRow(tokens, rowCursor, ctx, gridCols));
    index = rowCursor.i - 1;
  }

  return {
    kind: "table",
    widths: gridCols,
    indent: props.indent ?? 0,
    borders: props.borders ?? {},
    padding: {
      top: props.padding?.top ?? DEFAULT_PADDING.top,
      left: props.padding?.left ?? DEFAULT_PADDING.left,
      bottom: props.padding?.bottom ?? DEFAULT_PADDING.bottom,
      right: props.padding?.right ?? DEFAULT_PADDING.right,
    },
    rows,
  };
}

/* ---------------- 正文 / 页眉页脚 ---------------- */

/** 解析一段并列的块；`end` 是要停下来的闭合标签名（空串表示读到结尾）。 */
function parseBlocks(tokens: readonly Token[], cursor: Cursor, end: string, ctx: ParseContext): DocxBlock[] {
  const blocks: DocxBlock[] = [];
  while (cursor.i < tokens.length) {
    const token = tokens[cursor.i]!;
    if (token.kind === "close") {
      cursor.i += 1;
      if (token.name === end) break;
      continue;
    }
    if (token.kind === "text" || token.selfClosing) {
      cursor.i += 1;
      continue;
    }
    if (token.name === "w:p") {
      blocks.push(parseParagraph(tokens, cursor, ctx));
      continue;
    }
    if (token.name === "w:tbl") {
      blocks.push(parseTable(tokens, cursor, ctx));
      continue;
    }
    if (token.name === "mc:Fallback") {
      cursor.i = elementRange(tokens, cursor.i).end + 1;
      continue;
    }
    cursor.i += 1;
  }
  return blocks;
}

/** 页面设置（`w:sectPr`）；缺失时按 A4 + Word 中文默认页边距。 */
function parsePageSetup(tokens: readonly Token[], range: Range): DocxPage {
  const page: DocxPage = {
    width: 595.28,
    height: 841.89,
    marginTop: 72,
    marginRight: 90,
    marginBottom: 72,
    marginLeft: 90,
    header: 45,
    footer: 49.6,
    gridPitch: null,
  };
  for (let index = range.start + 1; index <= range.end; index += 1) {
    const token = tokens[index];
    if (!token || token.kind !== "open") continue;
    if (token.name === "w:pgSz") {
      const width = intOf(attrOf(token.attrs, "w:w"));
      const height = intOf(attrOf(token.attrs, "w:h"));
      if (width) page.width = width / TWIPS;
      if (height) page.height = height / TWIPS;
      if (attrOf(token.attrs, "w:orient") === "landscape") {
        [page.width, page.height] = [Math.max(page.width, page.height), Math.min(page.width, page.height)];
      }
    } else if (token.name === "w:pgMar") {
      page.marginTop = (intOf(attrOf(token.attrs, "w:top")) ?? 1440) / TWIPS;
      page.marginRight = (intOf(attrOf(token.attrs, "w:right")) ?? 1800) / TWIPS;
      page.marginBottom = (intOf(attrOf(token.attrs, "w:bottom")) ?? 1440) / TWIPS;
      page.marginLeft = (intOf(attrOf(token.attrs, "w:left")) ?? 1800) / TWIPS;
      const header = intOf(attrOf(token.attrs, "w:header"));
      if (header !== null) page.header = header / TWIPS;
      const footer = intOf(attrOf(token.attrs, "w:footer"));
      if (footer !== null) page.footer = footer / TWIPS;
    } else if (token.name === "w:docGrid") {
      const pitch = intOf(attrOf(token.attrs, "w:linePitch"));
      if (attrOf(token.attrs, "w:type") === "lines" && pitch) page.gridPitch = pitch / TWIPS;
    }
  }
  return page;
}

/** 页眉 / 页脚部件：正文块 + 悬浮文本框（页码）。 */
function parseHeaderFooter(xml: string, root: string, styles: Styles): DocxHeaderFooter {
  const ctx: ParseContext = { styles, boxes: [], collectBoxes: true, pendingBoxAlign: "left" };
  const tokens = tokenize(xml);
  const blocks = parseBlocks(tokens, { i: 0 }, root, ctx);
  return { blocks, boxes: ctx.boxes };
}

/** 把 docx 的排版部件解析成渲染模型。 */
export function parseDocx(parts: DocxParts): DocxDocument {
  const styles = parseStyles(parts.styles ?? "");
  const ctx: ParseContext = { styles, boxes: [], collectBoxes: false, pendingBoxAlign: "left" };
  const tokens = tokenize(parts.document);
  if (!tokens.length) throw HttpError.badRequest("模板的正文（word/document.xml）为空或无法解析");

  const blocks = parseBlocks(tokens, { i: 0 }, "", ctx);

  // 最后一段的 `w:sectPr` 才是整篇的页面设置（分节时以最后一节为准）
  let pageIndex = -1;
  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index]!;
    if (token.kind === "open" && token.name === "w:sectPr") pageIndex = index;
  }
  const page = pageIndex >= 0 ? parsePageSetup(tokens, elementRange(tokens, pageIndex)) : parsePageSetup(tokens, { start: 0, end: -1 });

  const headerXml = parts.headers?.[0];
  const footerXml = parts.footers?.[0];
  return {
    page,
    blocks,
    header: headerXml ? parseHeaderFooter(headerXml, "w:hdr", styles) : null,
    footer: footerXml ? parseHeaderFooter(footerXml, "w:ftr", styles) : null,
  };
}
