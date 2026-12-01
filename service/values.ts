import { HttpError } from "./http";

/**
 * 取值与校验。
 *
 * 服务收到的请求体来自面板，必须先收敛再入库：
 * 未知字段丢弃、类型不符回退到默认值、id 必须符合字符集。
 */

export const nowIso = (): string => new Date().toISOString();

/** SQLite 没有布尔类型，统一存 0/1。 */
export const toBit = (value: boolean): number => (value ? 1 : 0);

let counter = 0;

/** 服务端生成 id：时间戳 + 序号 + 随机段，便于排序与排错。 */
export function newId(prefix: string): string {
  counter = (counter + 1) % 100000;
  const random = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}${counter.toString(36)}${random}`;
}

const ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

/** 校验来自面板的 id，避免被当作文件名或路径使用。 */
export function assertId(value: unknown, label: string): string {
  if (typeof value !== "string" || !ID_PATTERN.test(value)) {
    // 属于调用方输入问题：按 400 返回，便于界面直接提示，而不是当成服务故障
    throw HttpError.badRequest(`${label} 不合法：只允许字母、数字、下划线与短横线，最长 64 位`, "BAD_ID");
  }
  return value;
}

export function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

export function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

export function asString(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

export function asInt(value: unknown, fallback = 0): number {
  if (typeof value === "number" && Number.isFinite(value)) return Math.round(value);
  if (typeof value === "string") {
    const parsed = Number.parseInt(value, 10);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

export function asBool(value: unknown, fallback = false): boolean {
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return value !== 0;
  return fallback;
}

/** 只接受白名单内的取值，其余回退到默认值。 */
export function pick<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === "string" && (allowed as readonly string[]).includes(value) ? (value as T) : fallback;
}
