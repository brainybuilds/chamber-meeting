import { createHash, randomBytes } from "node:crypto";
import { request as httpRequest } from "node:http";
import type { ClientRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import type { Socket } from "node:net";

/**
 * 最小 WebSocket 客户端（RFC 6455，仅文本帧）。
 *
 * 为什么不用依赖：识别服务的客户端要跑在宿主拉起的服务进程里，这个进程的
 * Node 版本由宿主的 Electron 决定，`WebSocket` 全局对象不一定存在；
 * 为了一个只需要「发 JSON、收 JSON」的通道引入 npm 依赖并不划算，
 * 因此这里只实现握手、文本帧、分片拼接与 ping/pong，其余一概不做。
 *
 * 服务端到客户端的方向永远不带掩码，但解析时仍然按规范处理掩码位。
 */

/** 握手用的协议标识（RFC 6455 §4.2.2）。 */
const WS_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";

/** 单帧上限：识别服务只发 JSON，超过这个大小说明对面不是我们要的协议。 */
const MAX_PAYLOAD_BYTES = 8 * 1024 * 1024;

const OPCODE_CONTINUATION = 0x0;
const OPCODE_TEXT = 0x1;
const OPCODE_BINARY = 0x2;
const OPCODE_CLOSE = 0x8;
const OPCODE_PING = 0x9;
const OPCODE_PONG = 0xa;

const CLOSE_NORMAL = 1000;

export type WsHandlers = {
  /** 收到一条完整的文本消息。 */
  onMessage: (text: string) => void;
  /** 连接断开（正常关闭也算）。 */
  onClose: (reason: string) => void;
  /** 连接出错（握手失败、socket 错误）。 */
  onError: (reason: string) => void;
};

/** 把文本编码成客户端帧（必须带掩码）。 */
function encodeText(text: string): Buffer {
  const payload = Buffer.from(text, "utf8");
  const mask = randomBytes(4);
  const length = payload.length;
  const header = length < 126 ? Buffer.alloc(2) : length < 65_536 ? Buffer.alloc(4) : Buffer.alloc(10);
  header[0] = 0x80 | OPCODE_TEXT;
  if (length < 126) {
    header[1] = 0x80 | length;
  } else if (length < 65_536) {
    header[1] = 0x80 | 126;
    header.writeUInt16BE(length, 2);
  } else {
    header[1] = 0x80 | 127;
    header.writeBigUInt64BE(BigInt(length), 2);
  }
  const masked = Buffer.allocUnsafe(length);
  for (let index = 0; index < length; index += 1) masked[index] = payload[index] ^ mask[index % 4];
  return Buffer.concat([header, mask, masked]);
}

/** 控制帧（ping/pong/close）的负载不超过 125 字节。 */
function encodeControl(opcode: number, payload: Buffer): Buffer {
  const mask = randomBytes(4);
  const header = Buffer.alloc(2);
  header[0] = 0x80 | opcode;
  header[1] = 0x80 | payload.length;
  const masked = Buffer.allocUnsafe(payload.length);
  for (let index = 0; index < payload.length; index += 1) masked[index] = payload[index] ^ mask[index % 4];
  return Buffer.concat([header, mask, masked]);
}

export class WsClient {
  readonly url: URL;
  private readonly handlers: WsHandlers;
  private readonly key = randomBytes(16).toString("base64");
  private socket: Socket | null = null;
  private request: ClientRequest | null = null;
  private buffer: Buffer = Buffer.alloc(0);
  private fragments: Buffer[] = [];
  private fragmentOpcode = 0;
  private opened = false;
  private finished = false;
  /** 已释放：忽略其后的一切事件，避免重复回调。 */
  private detached = false;

  constructor(url: string, handlers: WsHandlers) {
    this.url = new URL(url);
    this.handlers = handlers;
  }

  get isOpen(): boolean {
    return this.opened && !this.finished;
  }

  /** 建立连接；握手完成（101 + 校验 accept）即视为就绪。 */
  open(timeoutMs: number): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      if (this.url.protocol !== "ws:" && this.url.protocol !== "wss:") {
        reject(new Error(`不支持的地址协议：${this.url.protocol}`));
        return;
      }
      const secure = this.url.protocol === "wss:";
      let settled = false;
      const finishReject = (reason: string): void => {
        if (settled) return;
        settled = true;
        this.finish(reason);
        reject(new Error(reason));
      };

      const request = (secure ? httpsRequest : httpRequest)({
        host: this.url.hostname,
        port: this.url.port ? Number(this.url.port) : secure ? 443 : 80,
        path: `${this.url.pathname}${this.url.search}`,
        headers: {
          connection: "Upgrade",
          upgrade: "websocket",
          "sec-websocket-key": this.key,
          "sec-websocket-version": "13",
        },
      });
      this.request = request;
      request.setTimeout(timeoutMs, () => {
        request.destroy();
        finishReject("连接识别服务超时");
      });

      request.on("upgrade", (response, socket, head) => {
        const accept = response.headers["sec-websocket-accept"];
        const expected = createHash("sha1").update(`${this.key}${WS_GUID}`).digest("base64");
        if (accept !== expected) {
          socket.destroy();
          finishReject("识别服务的握手响应不合法");
          return;
        }
        settled = true;
        this.attach(socket, head);
        resolve();
      });

      request.on("response", (response) => {
        response.resume();
        finishReject(`识别服务拒绝了连接（HTTP ${response.statusCode ?? "?"}）`);
      });

      request.on("error", (error: Error) => finishReject(`无法连接识别服务：${error.message}`));
      request.end();
    });
  }

  /** 发送一条文本消息；未就绪时返回 false。 */
  send(text: string): boolean {
    const socket = this.socket;
    if (!socket || !this.isOpen) return false;
    try {
      socket.write(encodeText(text));
      return true;
    } catch (error) {
      this.handlers.onError(error instanceof Error ? error.message : String(error));
      return false;
    }
  }

  /** 正常关闭：发 close 帧再断开。 */
  close(code = CLOSE_NORMAL, reason = ""): void {
    if (this.finished) return;
    this.finished = true;
    const socket = this.socket;
    if (!socket) {
      this.finish("连接已关闭");
      return;
    }
    const payload = Buffer.concat([Buffer.from([(code >> 8) & 0xff, code & 0xff]), Buffer.from(reason, "utf8")]).subarray(0, 125);
    try {
      socket.write(encodeControl(OPCODE_CLOSE, payload));
      socket.end();
    } catch {
      socket.destroy();
    }
  }

  /** 立刻断开，不再发 close 帧（服务退出时用）。 */
  destroy(): void {
    this.finished = true;
    this.socket?.destroy();
  }

  private attach(socket: Socket, head: Buffer): void {
    this.socket = socket;
    this.opened = true;
    socket.setNoDelay(true);
    socket.on("data", (chunk: Buffer) => this.consume(chunk));
    socket.on("error", (error: Error) => {
      if (this.finished) return;
      this.finish(`识别服务连接出错：${error.message}`);
    });
    socket.on("close", () => {
      if (this.finished && this.detached) return;
      this.finish("识别服务已断开连接");
    });
    if (head.length) this.consume(head);
  }

  private consume(chunk: Buffer): void {
    if (this.detached) return;
    this.buffer = this.buffer.length ? Buffer.concat([this.buffer, chunk]) : chunk;
    while (this.readFrame()) {
      /* 逐帧消费，直到数据不足 */
    }
  }

  /** 解析一帧；返回是否消费了一帧。 */
  private readFrame(): boolean {
    const buffer = this.buffer;
    if (buffer.length < 2) return false;
    const fin = (buffer[0] & 0x80) !== 0;
    const opcode = buffer[0] & 0x0f;
    const masked = (buffer[1] & 0x80) !== 0;
    let length = buffer[1] & 0x7f;
    let offset = 2;
    if (length === 126) {
      if (buffer.length < 4) return false;
      length = buffer.readUInt16BE(2);
      offset = 4;
    } else if (length === 127) {
      if (buffer.length < 10) return false;
      const big = buffer.readBigUInt64BE(2);
      if (big > BigInt(MAX_PAYLOAD_BYTES)) {
        this.finish("识别服务发来的数据帧过大");
        return false;
      }
      length = Number(big);
      offset = 10;
    }
    let mask: Buffer | null = null;
    if (masked) {
      if (buffer.length < offset + 4) return false;
      mask = buffer.subarray(offset, offset + 4);
      offset += 4;
    }
    if (buffer.length < offset + length) return false;
    const payload = Buffer.from(buffer.subarray(offset, offset + length));
    if (mask) {
      for (let index = 0; index < payload.length; index += 1) payload[index] ^= mask[index % 4];
    }
    this.buffer = buffer.subarray(offset + length);
    this.handleFrame(fin, opcode, payload);
    return true;
  }

  private handleFrame(fin: boolean, opcode: number, payload: Buffer): void {
    if (opcode === OPCODE_PING) {
      this.socket?.write(encodeControl(OPCODE_PONG, payload));
      return;
    }
    if (opcode === OPCODE_PONG) return;
    if (opcode === OPCODE_CLOSE) {
      this.socket?.write(encodeControl(OPCODE_CLOSE, Buffer.from([0x03, 0xe8])));
      this.finished = true;
      this.socket?.end();
      return;
    }
    if (opcode === OPCODE_BINARY) {
      // 识别协议只用文本帧；收到二进制说明对面不是这个协议，如实报错
      this.finish("识别服务发来了二进制帧（当前协议只支持 JSON 文本）");
      return;
    }
    if (opcode === OPCODE_CONTINUATION) {
      if (!this.fragments.length) return;
      this.fragments.push(payload);
      if (fin) this.flushFragments();
      return;
    }
    if (opcode !== OPCODE_TEXT) return;
    if (fin) {
      this.handlers.onMessage(payload.toString("utf8"));
      return;
    }
    this.fragments = [payload];
    this.fragmentOpcode = opcode;
  }

  private flushFragments(): void {
    const text = Buffer.concat(this.fragments).toString("utf8");
    const opcode = this.fragmentOpcode;
    this.fragments = [];
    this.fragmentOpcode = 0;
    if (opcode === OPCODE_TEXT) this.handlers.onMessage(text);
  }

  /**
   * 收尾：只回调一次，之后忽略所有事件。
   *
   * 握手阶段失败不走 `onClose`（调用方从 `open()` 的 reject 就能拿到原因），
   * 以免同一个失败既报错又报「已断开」。
   */
  private finish(reason: string): void {
    if (this.detached) return;
    const notify = this.opened;
    this.detached = true;
    this.opened = false;
    this.socket?.removeAllListeners();
    this.socket?.destroy();
    this.request?.destroy();
    this.socket = null;
    this.request = null;
    if (notify) this.handlers.onClose(reason);
  }
}
