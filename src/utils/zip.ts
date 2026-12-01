/**
 * 最小 ZIP 打包（store：不压缩，直接存原始字节）。
 *
 * docx / xlsx 导出与「获取会议文件」的打包下载共用这里：不引第三方库，
 * 按 ZIP 规范自己拼本地文件头、中央目录与结尾记录，够生成结构正确的包。
 */

const encoder = new TextEncoder();

/** 文本 → UTF-8 字节。 */
export const zipTextBytes = (text: string): Uint8Array<ArrayBuffer> => encoder.encode(text);

/** 待打包的一个文件。 */
export type ZipSource = {
  name: string;
  bytes: Uint8Array<ArrayBuffer>;
  /** 文件时间；不传则固定 1980-01-01，让同一份内容导出多次字节一致。 */
  date?: Date;
};

/**
 * 通用位标记：bit 11 = 文件名按 UTF-8 编码。
 *
 * 条目名一律用 UTF-8 写（中文文件名是常态），所以固定打开这一位，
 * 解压端才不会按本地代码页把名字解成乱码。
 */
const FLAG_UTF8 = 0x0800;

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let index = 0; index < 256; index += 1) {
    let value = index;
    for (let bit = 0; bit < 8; bit += 1) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    table[index] = value >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let value = 0xffffffff;
  for (const byte of bytes) value = CRC_TABLE[(value ^ byte) & 0xff]! ^ (value >>> 8);
  return (value ^ 0xffffffff) >>> 0;
}

/** ZIP 的时间戳从 1980 年起算；不关心时间时用 1980-01-01。 */
const FIXED_STAMP = { time: 0, day: (1 << 5) | 1 };

/** 日期 → MS-DOS 的「时间 + 日期」，ZIP 的文件头用它记修改时间。 */
function dosStamp(when: Date): { time: number; day: number } {
  const time = (when.getHours() << 11) | (when.getMinutes() << 5) | (Math.floor(when.getSeconds() / 2) & 31);
  const day = (((when.getFullYear() - 1980) & 127) << 9) | (((when.getMonth() + 1) & 15) << 5) | (when.getDate() & 31);
  return { time, day };
}

/** 按 ZIP 规范打包若干文件（含中央目录与结尾记录）。 */
/** 打包的各个片段：本地文件头 + 文件数据 + 中央目录 + 结尾记录，按顺序拼接即成 ZIP。 */
function zipParts(entries: readonly ZipSource[]): Uint8Array<ArrayBuffer>[] {
  const parts: Uint8Array<ArrayBuffer>[] = [];
  const central: Uint8Array<ArrayBuffer>[] = [];
  let offset = 0;

  for (const entry of entries) {
    const name = zipTextBytes(entry.name);
    const crc = crc32(entry.bytes);
    const size = entry.bytes.length;
    const { time, day } = entry.date ? dosStamp(entry.date) : FIXED_STAMP;

    const local = new Uint8Array(30 + name.length);
    const localView = new DataView(local.buffer);
    localView.setUint32(0, 0x04034b50, true);
    localView.setUint16(4, 20, true);
    localView.setUint16(6, FLAG_UTF8, true);
    localView.setUint16(8, 0, true); // 存储方式：不压缩
    localView.setUint16(10, time, true);
    localView.setUint16(12, day, true);
    localView.setUint32(14, crc, true);
    localView.setUint32(18, size, true);
    localView.setUint32(22, size, true);
    localView.setUint16(26, name.length, true);
    localView.setUint16(28, 0, true);
    local.set(name, 30);
    parts.push(local, entry.bytes);

    const record = new Uint8Array(46 + name.length);
    const recordView = new DataView(record.buffer);
    recordView.setUint32(0, 0x02014b50, true);
    recordView.setUint16(4, 20, true);
    recordView.setUint16(6, 20, true);
    recordView.setUint16(8, FLAG_UTF8, true);
    recordView.setUint16(10, 0, true);
    recordView.setUint16(12, time, true);
    recordView.setUint16(14, day, true);
    recordView.setUint32(16, crc, true);
    recordView.setUint32(20, size, true);
    recordView.setUint32(24, size, true);
    recordView.setUint16(28, name.length, true);
    recordView.setUint16(30, 0, true);
    recordView.setUint16(32, 0, true);
    recordView.setUint16(34, 0, true);
    recordView.setUint16(36, 0, true);
    recordView.setUint32(38, 0, true);
    recordView.setUint32(42, offset, true);
    record.set(name, 46);
    central.push(record);

    offset += local.length + size;
  }

  const centralSize = central.reduce((sum, part) => sum + part.length, 0);
  const end = new Uint8Array(22);
  const endView = new DataView(end.buffer);
  endView.setUint32(0, 0x06054b50, true);
  endView.setUint16(4, 0, true);
  endView.setUint16(6, 0, true);
  endView.setUint16(8, entries.length, true);
  endView.setUint16(10, entries.length, true);
  endView.setUint32(12, centralSize, true);
  endView.setUint32(16, offset, true);
  endView.setUint16(20, 0, true);

  return [...parts, ...central, end];
}

/** 按 ZIP 规范打包若干文件（含中央目录与结尾记录）。 */
export function zipBytes(entries: readonly ZipSource[]): Uint8Array<ArrayBuffer> {
  const all = zipParts(entries);
  const output = new Uint8Array(all.reduce((sum, part) => sum + part.length, 0));
  let cursor = 0;
  for (const part of all) {
    output.set(part, cursor);
    cursor += part.length;
  }
  return output;
}

/** 打包成一个可直接下载的 ZIP 文件：直接用片段构造 Blob，省掉一次整体拷贝。 */
export const zipBlob = (entries: readonly ZipSource[]): Blob =>
  new Blob(zipParts(entries), { type: "application/zip" });
