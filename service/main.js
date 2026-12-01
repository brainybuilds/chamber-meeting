"use strict";

// service/main.ts
var import_node_crypto4 = require("node:crypto");
var import_node_http2 = require("node:http");

// package.json
var package_default = {
  name: "chamber-meeting",
  version: "0.1.0",
  private: true,
  description: "OpenChamber \u4F1A\u8BAE\u6269\u5C55\uFF1A\u5F55\u97F3\u3001\u53C2\u4E0E\u4EBA\u786E\u8BA4\u3001\u5185\u5BB9\u786E\u8BA4\u3001\u4F1A\u8BAE\u6587\u4EF6\u4F7F\u7528",
  openchamber: {
    apiVersion: 1,
    engines: {
      openchamber: ">=1.24.0"
    },
    contributes: {
      panel: {
        id: "chamber-meeting",
        name: "\u4F1A\u8BAE",
        icon: "mic-line",
        entry: "panel/index.html"
      },
      page: true,
      capabilities: [
        "prompt",
        "sessions",
        "model",
        "files"
      ],
      service: {
        entry: "service/main.js",
        runtime: "host",
        permissions: {
          exec: [
            "ffmpeg",
            "sox",
            "arecord"
          ]
        }
      },
      integration: {
        name: "\u5F55\u97F3\u8F6C\u5199\u6A21\u578B\u5BC6\u94A5",
        description: "\u8BED\u97F3\u8F6C\u6587\u5B57\u6240\u9700\u7684 API Key\u3002\u8F6C\u5199\u9A71\u52A8\u3001\u7EAA\u8981\u6A21\u578B\u6765\u6E90\uFF08\u4F18\u5148\u590D\u7528 OpenChamber\u300C\u8BBE\u7F6E \u2192 \u670D\u52A1\u5546\u300D\u91CC\u914D\u597D\u7684\u670D\u52A1\u5546\u4E0E\u5BC6\u94A5\uFF09\u4E0E\u63D0\u793A\u8BCD\u90FD\u5728\u6269\u5C55\u9762\u677F\u7684\u300C\u540E\u53F0\u7BA1\u7406 \u2192 \u7EAA\u8981\u6574\u7406\u8BBE\u7F6E\u300D\u91CC\u9009\u62E9\u3002",
        token: {
          apiOrigin: "https://api.openai.com",
          scheme: "bearer"
        }
      }
    }
  },
  scripts: {
    build: "npm run build:panel && npm run build:service",
    "build:panel": "esbuild src/main.ts --bundle --format=iife --platform=browser --target=es2020 --outfile=panel/main.js",
    "build:service": "esbuild service/main.ts --bundle --format=cjs --platform=node --target=node20 --outfile=service/main.js --loader:.sql=text --loader:.docx=base64",
    watch: "esbuild src/main.ts --bundle --format=iife --platform=browser --target=es2020 --outfile=panel/main.js --watch",
    preview: "npm run build:panel && node scripts/preview.mjs",
    typecheck: "tsc --noEmit -p tsconfig.json && tsc --noEmit -p service/tsconfig.json"
  },
  dependencies: {
    "@openchamber/sdk": "^1.24.2"
  },
  devDependencies: {
    "@types/node": "^26.6.3",
    esbuild: "^0.25.0",
    typescript: "^7.0.2"
  }
};

// service/asr.ts
var import_node_child_process2 = require("node:child_process");
var import_node_fs = require("node:fs");

// service/dictation-protocol.ts
var import_node_crypto2 = require("node:crypto");

// service/recorder.ts
var import_node_child_process = require("node:child_process");
var PCM_SAMPLE_RATE = 16e3;
var PCM_CHANNELS = 1;
var PCM_BYTES_PER_SAMPLE = 2;
var SAMPLES_PER_MS = PCM_SAMPLE_RATE / 1e3;
var RAW_OUTPUT = ["-ac", String(PCM_CHANNELS), "-ar", String(PCM_SAMPLE_RATE), "-f", "s16le", "-"];
var CANDIDATES = [
  {
    id: "ffmpeg",
    label: "FFmpeg\uFF08Windows dshow\uFF09",
    bin: "ffmpeg",
    probeArgs: ["-version"],
    platforms: ["win32"],
    args: (device) => [
      "-nostdin",
      "-hide_banner",
      "-loglevel",
      "error",
      "-f",
      "dshow",
      // 设备缓冲：50ms 会让 ffmpeg 每秒醒来二十次，给机器上的识别服务添乱；
      // 200ms 只多 0.15 秒采集延迟，唤醒次数少四倍（音频仍是实时的）
      "-audio_buffer_size",
      "200",
      "-i",
      `audio=${device}`,
      ...RAW_OUTPUT
    ],
    hint: "Windows \u9700\u8981 FFmpeg\uFF1A\u53EF\u6267\u884C winget install Gyan.FFmpeg\uFF0C\u6216\u4ECE ffmpeg.org \u4E0B\u8F7D\u540E\u628A bin \u76EE\u5F55\u52A0\u5165 PATH"
  },
  {
    id: "ffmpeg",
    label: "FFmpeg\uFF08macOS avfoundation\uFF09",
    bin: "ffmpeg",
    probeArgs: ["-version"],
    platforms: ["darwin"],
    args: (device) => [
      "-nostdin",
      "-hide_banner",
      "-loglevel",
      "error",
      "-f",
      "avfoundation",
      "-i",
      `:${device || "0"}`,
      ...RAW_OUTPUT
    ],
    hint: "macOS \u9700\u8981 FFmpeg\uFF1A\u53EF\u6267\u884C brew install ffmpeg"
  },
  {
    id: "ffmpeg",
    label: "FFmpeg\uFF08Linux PulseAudio\uFF09",
    bin: "ffmpeg",
    probeArgs: ["-version"],
    platforms: ["linux"],
    args: (device) => [
      "-nostdin",
      "-hide_banner",
      "-loglevel",
      "error",
      "-f",
      "pulse",
      "-i",
      device || "default",
      ...RAW_OUTPUT
    ],
    hint: "Linux \u9700\u8981 FFmpeg\uFF1A\u53EF\u6267\u884C sudo apt install ffmpeg\uFF08\u6216\u53D1\u884C\u7248\u5BF9\u5E94\u547D\u4EE4\uFF09"
  },
  {
    id: "ffmpeg-alsa",
    label: "FFmpeg\uFF08Linux ALSA\uFF09",
    bin: "ffmpeg",
    probeArgs: ["-version"],
    platforms: ["linux"],
    args: (device) => [
      "-nostdin",
      "-hide_banner",
      "-loglevel",
      "error",
      "-f",
      "alsa",
      "-i",
      device || "default",
      ...RAW_OUTPUT
    ],
    hint: "Linux \u9700\u8981 FFmpeg\uFF08ALSA \u91C7\u96C6\uFF09\uFF1A\u53EF\u6267\u884C sudo apt install ffmpeg"
  },
  {
    id: "arecord",
    label: "ALSA arecord",
    bin: "arecord",
    probeArgs: ["--version"],
    platforms: ["linux"],
    args: (device) => [
      "-q",
      "-D",
      device || "default",
      "-f",
      "S16_LE",
      "-r",
      String(PCM_SAMPLE_RATE),
      "-c",
      String(PCM_CHANNELS),
      "-t",
      "raw",
      "-"
    ],
    hint: "Linux \u9700\u8981 alsa-utils\uFF1A\u53EF\u6267\u884C sudo apt install alsa-utils"
  },
  {
    id: "sox",
    label: "SoX",
    bin: "sox",
    probeArgs: ["--version"],
    platforms: ["darwin", "linux"],
    args: () => [
      "-q",
      "-d",
      "-t",
      "raw",
      "-r",
      String(PCM_SAMPLE_RATE),
      "-c",
      String(PCM_CHANNELS),
      "-e",
      "signed",
      "-b",
      "16",
      "-"
    ],
    hint: "\u9700\u8981 SoX\uFF1AmacOS \u53EF\u6267\u884C brew install sox\uFF0CLinux \u53EF\u6267\u884C sudo apt install sox"
  }
];
function platformCandidates(platform = process.platform) {
  return CANDIDATES.filter((candidate) => !candidate.platforms || candidate.platforms.includes(platform));
}
function probeBinary(bin, args) {
  try {
    const result = (0, import_node_child_process.spawnSync)(bin, [...args], { stdio: "ignore", timeout: 6e3, windowsHide: true });
    return !result.error;
  } catch {
    return false;
  }
}
var looksLikePath = (value) => /[\\/]/.test(value);
function candidateForBinary(bin, platform) {
  const name = bin.replace(/\.exe$/i, "").split(/[\\/]/).pop()?.toLowerCase() ?? "";
  const pool = platformCandidates(platform);
  if (name.includes("arecord")) return pool.find((item) => item.id === "arecord") ?? null;
  if (name.includes("sox")) return pool.find((item) => item.id === "sox") ?? null;
  return pool.find((item) => item.id.startsWith("ffmpeg")) ?? null;
}
function resolveFfmpeg(override) {
  const wanted = override.trim();
  if (looksLikePath(wanted)) {
    return probeBinary(wanted, ["-version"]) ? { ok: true, bin: wanted } : { ok: false, reason: `\u6307\u5B9A\u7684 ffmpeg \u4E0D\u53EF\u7528\uFF1A${wanted}` };
  }
  const candidate = platformCandidates(process.platform).find((item) => item.id.startsWith("ffmpeg"));
  const bin = candidate?.bin ?? "ffmpeg";
  if (probeBinary(bin, ["-version"])) return { ok: true, bin };
  return {
    ok: false,
    reason: "\u672A\u627E\u5230 ffmpeg\uFF1A\u89E3\u7801\u4E0A\u4F20\u7684 mp3 / m4a / webm \u7B49\u97F3\u9891\u9700\u8981\u5B83\uFF08\u672C\u670D\u52A1\u81EA\u5DF1\u5F55\u51FA\u7684 WAV \u4E0D\u9700\u8981\uFF09"
  };
}
function resolveCapture(platform, override, device) {
  const pool = platformCandidates(platform);
  const found = pool.map((candidate) => probeBinary(candidate.bin, candidate.probeArgs));
  const candidates = pool.map((candidate, index) => ({
    id: candidate.id,
    label: candidate.label,
    bin: candidate.bin,
    found: found[index],
    hint: candidate.hint
  }));
  const wanted = override.trim();
  let chosen = null;
  let bin = "";
  if (wanted) {
    if (looksLikePath(wanted)) {
      chosen = candidateForBinary(wanted, platform);
      bin = wanted;
    } else {
      chosen = pool.find((item) => item.id === wanted) ?? null;
      bin = chosen?.bin ?? wanted;
    }
    if (!chosen) {
      return {
        ok: false,
        reason: `\u65E0\u6CD5\u8BC6\u522B\u5F55\u97F3\u7A0B\u5E8F\u300C${wanted}\u300D\uFF0C\u8BF7\u586B\u540E\u7AEF\u540D\uFF08ffmpeg / sox / arecord\uFF09\u6216\u53EF\u6267\u884C\u6587\u4EF6\u8DEF\u5F84`,
        hint: "\u4E5F\u53EF\u4EE5\u628A\u914D\u7F6E\u91CC\u7684\u300C\u5F55\u97F3\u7A0B\u5E8F\u300D\u7559\u7A7A\uFF0C\u6539\u4E3A\u81EA\u52A8\u63A2\u6D4B",
        candidates
      };
    }
    if (!probeBinary(bin, chosen.probeArgs)) {
      return { ok: false, reason: `\u6307\u5B9A\u7684\u5F55\u97F3\u7A0B\u5E8F\u4E0D\u53EF\u7528\uFF1A${bin}`, hint: chosen.hint, candidates };
    }
  } else {
    const index = found.indexOf(true);
    if (index < 0) {
      const hints = [...new Set(candidates.map((item) => item.hint))];
      return {
        ok: false,
        reason: "\u672A\u627E\u5230\u53EF\u7528\u7684\u5F55\u97F3\u7A0B\u5E8F\uFF1APATH \u4E0A\u6CA1\u6709 ffmpeg\u3001sox \u6216 arecord",
        hint: hints[0] ?? "\u8BF7\u5B89\u88C5\u4E0A\u8FF0\u4EFB\u4E00\u5F55\u97F3\u7A0B\u5E8F\uFF0C\u6216\u5728\u914D\u7F6E\u9875\u624B\u52A8\u586B\u5199\u53EF\u6267\u884C\u6587\u4EF6\u8DEF\u5F84",
        candidates
      };
    }
    chosen = pool[index];
    bin = chosen.bin;
  }
  let resolvedDevice = device.trim();
  const microphones = chosen.id.startsWith("ffmpeg") ? listMicrophones(platform, bin) : [];
  if (!resolvedDevice && chosen.id === "ffmpeg" && platform === "win32") {
    if (!microphones.length) {
      return {
        ok: false,
        reason: "\u6CA1\u6709\u679A\u4E3E\u5230\u5F55\u97F3\u8BBE\u5907\uFF1AFFmpeg \u5728 Windows \u4E0A\u5FC5\u987B\u6307\u5B9A dshow \u8BBE\u5907\u540D",
        hint: "\u786E\u8BA4\u7CFB\u7EDF\u91CC\u5B58\u5728\u53EF\u7528\u7684\u9EA6\u514B\u98CE\uFF0C\u6216\u5728\u914D\u7F6E\u9875\u624B\u52A8\u586B\u5199\u8BBE\u5907\u540D",
        candidates
      };
    }
    resolvedDevice = microphones[0];
  }
  if (!resolvedDevice && chosen.id === "ffmpeg" && platform === "darwin" && microphones.length) {
    resolvedDevice = "0";
  }
  return {
    ok: true,
    candidates,
    microphones,
    backend: {
      id: chosen.id,
      label: chosen.label,
      bin,
      args: chosen.args(resolvedDevice),
      hint: chosen.hint
    }
  };
}
var DSHOW_AUDIO = /"([^"]+)"\s*\(audio\)/g;
function listMicrophones(platform, bin) {
  if (platform === "win32") {
    const result = (0, import_node_child_process.spawnSync)(bin, ["-hide_banner", "-list_devices", "true", "-f", "dshow", "-i", "dummy"], {
      encoding: "utf8",
      timeout: 1e4,
      windowsHide: true
    });
    const text = `${result.stderr ?? ""}${result.stdout ?? ""}`;
    const names = [];
    for (const match of text.matchAll(DSHOW_AUDIO)) {
      if (!names.includes(match[1])) names.push(match[1]);
    }
    return names;
  }
  if (platform === "darwin") {
    const result = (0, import_node_child_process.spawnSync)(bin, ["-hide_banner", "-f", "avfoundation", "-list_devices", "true", "-i", ""], {
      encoding: "utf8",
      timeout: 1e4,
      windowsHide: true
    });
    const lines = `${result.stderr ?? ""}`.split("\n");
    const names = [];
    let inAudio = false;
    for (const line of lines) {
      if (line.includes("AVFoundation audio devices")) {
        inAudio = true;
        continue;
      }
      if (!inAudio) continue;
      const match = /\]\s*\[(\d+)\]\s*(.+?)\s*$/.exec(line);
      if (match) names.push(`${match[1]} \xB7 ${match[2]}`);
      if (line.includes("AVFoundation video devices")) break;
    }
    return names;
  }
  return [];
}
var commandLine = (backend) => [backend.bin, ...backend.args].map((part) => /\s/.test(part) ? `"${part}"` : part).join(" ");

// service/ws.ts
var import_node_crypto = require("node:crypto");
var import_node_http = require("node:http");
var import_node_https = require("node:https");
var WS_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";
var MAX_PAYLOAD_BYTES = 8 * 1024 * 1024;
var OPCODE_CONTINUATION = 0;
var OPCODE_TEXT = 1;
var OPCODE_BINARY = 2;
var OPCODE_CLOSE = 8;
var OPCODE_PING = 9;
var OPCODE_PONG = 10;
var CLOSE_NORMAL = 1e3;
function encodeText(text) {
  const payload = Buffer.from(text, "utf8");
  const mask = (0, import_node_crypto.randomBytes)(4);
  const length = payload.length;
  const header = length < 126 ? Buffer.alloc(2) : length < 65536 ? Buffer.alloc(4) : Buffer.alloc(10);
  header[0] = 128 | OPCODE_TEXT;
  if (length < 126) {
    header[1] = 128 | length;
  } else if (length < 65536) {
    header[1] = 128 | 126;
    header.writeUInt16BE(length, 2);
  } else {
    header[1] = 128 | 127;
    header.writeBigUInt64BE(BigInt(length), 2);
  }
  const masked = Buffer.allocUnsafe(length);
  for (let index = 0; index < length; index += 1) masked[index] = payload[index] ^ mask[index % 4];
  return Buffer.concat([header, mask, masked]);
}
function encodeControl(opcode, payload) {
  const mask = (0, import_node_crypto.randomBytes)(4);
  const header = Buffer.alloc(2);
  header[0] = 128 | opcode;
  header[1] = 128 | payload.length;
  const masked = Buffer.allocUnsafe(payload.length);
  for (let index = 0; index < payload.length; index += 1) masked[index] = payload[index] ^ mask[index % 4];
  return Buffer.concat([header, mask, masked]);
}
var WsClient = class {
  url;
  handlers;
  key = (0, import_node_crypto.randomBytes)(16).toString("base64");
  socket = null;
  request = null;
  buffer = Buffer.alloc(0);
  fragments = [];
  fragmentOpcode = 0;
  opened = false;
  finished = false;
  /** 已释放：忽略其后的一切事件，避免重复回调。 */
  detached = false;
  constructor(url, handlers) {
    this.url = new URL(url);
    this.handlers = handlers;
  }
  get isOpen() {
    return this.opened && !this.finished;
  }
  /** 建立连接；握手完成（101 + 校验 accept）即视为就绪。 */
  open(timeoutMs) {
    return new Promise((resolve3, reject) => {
      if (this.url.protocol !== "ws:" && this.url.protocol !== "wss:") {
        reject(new Error(`\u4E0D\u652F\u6301\u7684\u5730\u5740\u534F\u8BAE\uFF1A${this.url.protocol}`));
        return;
      }
      const secure = this.url.protocol === "wss:";
      let settled = false;
      const finishReject = (reason) => {
        if (settled) return;
        settled = true;
        this.finish(reason);
        reject(new Error(reason));
      };
      const request2 = (secure ? import_node_https.request : import_node_http.request)({
        host: this.url.hostname,
        port: this.url.port ? Number(this.url.port) : secure ? 443 : 80,
        path: `${this.url.pathname}${this.url.search}`,
        headers: {
          connection: "Upgrade",
          upgrade: "websocket",
          "sec-websocket-key": this.key,
          "sec-websocket-version": "13"
        }
      });
      this.request = request2;
      request2.setTimeout(timeoutMs, () => {
        request2.destroy();
        finishReject("\u8FDE\u63A5\u8BC6\u522B\u670D\u52A1\u8D85\u65F6");
      });
      request2.on("upgrade", (response, socket, head) => {
        const accept = response.headers["sec-websocket-accept"];
        const expected = (0, import_node_crypto.createHash)("sha1").update(`${this.key}${WS_GUID}`).digest("base64");
        if (accept !== expected) {
          socket.destroy();
          finishReject("\u8BC6\u522B\u670D\u52A1\u7684\u63E1\u624B\u54CD\u5E94\u4E0D\u5408\u6CD5");
          return;
        }
        settled = true;
        this.attach(socket, head);
        resolve3();
      });
      request2.on("response", (response) => {
        response.resume();
        finishReject(`\u8BC6\u522B\u670D\u52A1\u62D2\u7EDD\u4E86\u8FDE\u63A5\uFF08HTTP ${response.statusCode ?? "?"}\uFF09`);
      });
      request2.on("error", (error) => finishReject(`\u65E0\u6CD5\u8FDE\u63A5\u8BC6\u522B\u670D\u52A1\uFF1A${error.message}`));
      request2.end();
    });
  }
  /** 发送一条文本消息；未就绪时返回 false。 */
  send(text) {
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
  close(code = CLOSE_NORMAL, reason = "") {
    if (this.finished) return;
    this.finished = true;
    const socket = this.socket;
    if (!socket) {
      this.finish("\u8FDE\u63A5\u5DF2\u5173\u95ED");
      return;
    }
    const payload = Buffer.concat([Buffer.from([code >> 8 & 255, code & 255]), Buffer.from(reason, "utf8")]).subarray(0, 125);
    try {
      socket.write(encodeControl(OPCODE_CLOSE, payload));
      socket.end();
    } catch {
      socket.destroy();
    }
  }
  /** 立刻断开，不再发 close 帧（服务退出时用）。 */
  destroy() {
    this.finished = true;
    this.socket?.destroy();
  }
  attach(socket, head) {
    this.socket = socket;
    this.opened = true;
    socket.setNoDelay(true);
    socket.on("data", (chunk) => this.consume(chunk));
    socket.on("error", (error) => {
      if (this.finished) return;
      this.finish(`\u8BC6\u522B\u670D\u52A1\u8FDE\u63A5\u51FA\u9519\uFF1A${error.message}`);
    });
    socket.on("close", () => {
      if (this.finished && this.detached) return;
      this.finish("\u8BC6\u522B\u670D\u52A1\u5DF2\u65AD\u5F00\u8FDE\u63A5");
    });
    if (head.length) this.consume(head);
  }
  consume(chunk) {
    if (this.detached) return;
    this.buffer = this.buffer.length ? Buffer.concat([this.buffer, chunk]) : chunk;
    while (this.readFrame()) {
    }
  }
  /** 解析一帧；返回是否消费了一帧。 */
  readFrame() {
    const buffer = this.buffer;
    if (buffer.length < 2) return false;
    const fin = (buffer[0] & 128) !== 0;
    const opcode = buffer[0] & 15;
    const masked = (buffer[1] & 128) !== 0;
    let length = buffer[1] & 127;
    let offset = 2;
    if (length === 126) {
      if (buffer.length < 4) return false;
      length = buffer.readUInt16BE(2);
      offset = 4;
    } else if (length === 127) {
      if (buffer.length < 10) return false;
      const big = buffer.readBigUInt64BE(2);
      if (big > BigInt(MAX_PAYLOAD_BYTES)) {
        this.finish("\u8BC6\u522B\u670D\u52A1\u53D1\u6765\u7684\u6570\u636E\u5E27\u8FC7\u5927");
        return false;
      }
      length = Number(big);
      offset = 10;
    }
    let mask = null;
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
  handleFrame(fin, opcode, payload) {
    if (opcode === OPCODE_PING) {
      this.socket?.write(encodeControl(OPCODE_PONG, payload));
      return;
    }
    if (opcode === OPCODE_PONG) return;
    if (opcode === OPCODE_CLOSE) {
      this.socket?.write(encodeControl(OPCODE_CLOSE, Buffer.from([3, 232])));
      this.finished = true;
      this.socket?.end();
      return;
    }
    if (opcode === OPCODE_BINARY) {
      this.finish("\u8BC6\u522B\u670D\u52A1\u53D1\u6765\u4E86\u4E8C\u8FDB\u5236\u5E27\uFF08\u5F53\u524D\u534F\u8BAE\u53EA\u652F\u6301 JSON \u6587\u672C\uFF09");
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
  flushFragments() {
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
  finish(reason) {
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
};

// service/dictation-protocol.ts
var INPUT_FORMAT = `audio/pcm;rate=${PCM_SAMPLE_RATE};bits=16`;
var FIRST_CHUNK_DELAY_MS = 600;
var DictationProtocol = class {
  state = "connecting";
  detail = "";
  client;
  handlers;
  session = null;
  queue = [];
  waiters = [];
  chunks = 0;
  frames = 0;
  factor = 0;
  turnCostMs = 0;
  pendingOpen = null;
  constructor(target, handlers) {
    this.handlers = handlers;
    this.target = target;
    this.client = new WsClient(target.wsUrl, {
      onMessage: (text) => this.receive(text),
      onClose: (reason) => {
        if (this.state === "closed") return;
        this.setState("error", reason);
      },
      onError: (reason) => this.setState("error", reason)
    });
  }
  target;
  /** 连接听写服务；收到 `ready` 才算就绪。 */
  async open(timeoutMs = 1e4) {
    const ready = new Promise((resolve3, reject) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        reject(new Error("\u8FDE\u63A5 OpenChamber \u8BED\u97F3\u5F55\u5165\u8D85\u65F6"));
      }, timeoutMs);
      this.pendingOpen = {
        ok: () => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          resolve3();
        },
        fail: (reason) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          reject(new Error(reason));
        }
      };
    });
    try {
      await this.client.open(timeoutMs);
      await ready;
    } finally {
      this.pendingOpen = null;
    }
  }
  /** 送入一段 16kHz 单声道 PCM16；返回是否被接受。 */
  append(pcm) {
    if (this.state !== "live" || !pcm.length) return false;
    this.chunks += 1;
    if (!this.session) this.startSession();
    const session2 = this.session;
    if (!session2) return false;
    session2.buffered.push(pcm);
    session2.bufferedMs += this.msOf(pcm);
    if (Date.now() - session2.startedAt >= FIRST_CHUNK_DELAY_MS) this.flush(session2);
    return true;
  }
  /** 提交当前这一轮：把攒下的音频发完，并让服务端返回最终文本。 */
  commit() {
    const session2 = this.session;
    if (!session2 || this.state !== "live") return false;
    this.flush(session2);
    const sentMs = session2.sentMs;
    if (sentMs <= 0) {
      this.session = null;
      return false;
    }
    const turn = { id: session2.id, sentMs, startedAt: session2.startedAt, text: "", done: false };
    this.queue.push(turn);
    this.client.send(JSON.stringify({ type: "finish", dictationId: session2.id, finalSeq: session2.seq - 1 }));
    this.session = null;
    this.handlers.onCommit?.(sentMs);
    return true;
  }
  get pendingTurns() {
    return this.queue.length;
  }
  /** 当前这一轮已送出的音频时长（毫秒，含首块延迟里攒着的部分）。 */
  get turnAudioMs() {
    return this.session ? this.session.sentMs + this.session.bufferedMs : 0;
  }
  get chunkCount() {
    return this.chunks;
  }
  get frameCount() {
    return this.frames;
  }
  get realtimeFactor() {
    return this.factor;
  }
  get lastTurnCostMs() {
    return this.turnCostMs;
  }
  /** 等待已提交的轮全部返回；超时返回 false。 */
  whenDrained(timeoutMs) {
    if (this.queue.length === 0) return Promise.resolve(true);
    return new Promise((resolve3) => {
      let settled = false;
      const timer = setTimeout(() => done(false), timeoutMs);
      const done = (drained) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        this.waiters = this.waiters.filter((fn) => fn !== waiter);
        resolve3(drained);
      };
      const waiter = () => done(true);
      this.waiters.push(waiter);
    });
  }
  /** 正常关闭：取消当前段并断开连接。 */
  close() {
    if (this.state === "closed") return;
    if (this.session) {
      this.client.send(JSON.stringify({ type: "cancel", dictationId: this.session.id }));
      this.session = null;
    }
    this.setState("closed", "\u8BED\u97F3\u5F55\u5165\u5DF2\u5173\u95ED");
    this.client.close();
  }
  /** 立刻断开（服务退出时用）。 */
  destroy() {
    this.session = null;
    this.client.destroy();
  }
  /** 把连接失败落到状态上：握手失败不会走 onClose，面板得看到原因。 */
  fail(reason) {
    if (this.state === "closed") return;
    this.setState("error", reason);
  }
  /* ---------------- 内部 ---------------- */
  msOf(pcm) {
    return pcm.length / PCM_BYTES_PER_SAMPLE / SAMPLES_PER_MS;
  }
  startSession() {
    const id = (0, import_node_crypto2.randomUUID)();
    this.session = {
      id,
      seq: 0,
      buffered: [],
      bufferedMs: 0,
      sentMs: 0,
      startedAt: Date.now(),
      partial: ""
    };
    this.client.send(
      JSON.stringify({
        type: "start",
        dictationId: id,
        format: INPUT_FORMAT,
        options: this.startOptions()
      })
    );
  }
  /** 逐段听写的启动参数：与服务端「设置 → 语音」里的字段一一对应。 */
  startOptions() {
    const target = this.target;
    const base = {
      provider: target.provider,
      ...target.language ? { language: target.language } : {},
      ...target.correct ? { correct: true } : {}
    };
    if (target.provider === "openai-compatible") {
      return {
        ...base,
        openaiCompatible: {
          baseUrl: target.serverUrl,
          model: target.model,
          ...target.endpointPath ? { endpointPath: target.endpointPath } : {}
        }
      };
    }
    return { ...base, localModel: target.localModel || target.model };
  }
  flush(session2) {
    if (!session2.buffered.length) return;
    const pcm = session2.buffered.length === 1 ? session2.buffered[0] : Buffer.concat(session2.buffered);
    session2.buffered = [];
    session2.bufferedMs = 0;
    const ms = this.msOf(pcm);
    if (this.client.send(
      JSON.stringify({ type: "chunk", dictationId: session2.id, seq: session2.seq, audio: pcm.toString("base64") })
    )) {
      session2.seq += 1;
      session2.sentMs += ms;
      this.frames += 1;
    }
  }
  receive(text) {
    let frame;
    try {
      frame = JSON.parse(text);
    } catch {
      return;
    }
    const type = String(frame.type ?? "");
    if (type === "ready") {
      this.setState("live", `\u5DF2\u8FDE\u63A5 OpenChamber \u8BED\u97F3\u5F55\u5165 \xB7 ${this.target.model || "\u9ED8\u8BA4\u6A21\u578B"}`);
      return;
    }
    if (type === "partial") {
      const session2 = this.session;
      if (!session2 || frame.dictationId !== session2.id) return;
      const next = typeof frame.text === "string" ? frame.text : "";
      const previous = session2.partial;
      session2.partial = next;
      if (next.startsWith(previous)) {
        const delta = next.slice(previous.length);
        if (delta) this.handlers.onDelta?.(delta);
      }
      return;
    }
    if (type === "final") {
      const id = typeof frame.dictationId === "string" ? frame.dictationId : "";
      const turn = this.queue.find((item) => item.id === id);
      if (!turn) return;
      turn.text = typeof frame.text === "string" ? frame.text : "";
      turn.done = true;
      this.drainQueue();
      return;
    }
    if (type === "error") {
      const message2 = typeof frame.error === "string" ? frame.error : "\u8BED\u97F3\u5F55\u5165\u8FD4\u56DE\u9519\u8BEF";
      this.setState("error", message2);
    }
  }
  /** 按提交顺序交出最终文本：先提交的轮先回填时间轴。 */
  drainQueue() {
    while (this.queue.length && this.queue[0].done) {
      const turn = this.queue.shift();
      const cost = Math.max(0, Date.now() - turn.startedAt);
      this.turnCostMs = cost;
      this.factor = turn.sentMs > 0 ? cost / turn.sentMs : 0;
      this.handlers.onTurn?.(turn.text, { audioMs: turn.sentMs, realtimeFactor: this.factor });
    }
    if (!this.queue.length) {
      for (const waiter of this.waiters.splice(0)) waiter();
    }
  }
  setState(state, detail) {
    if (this.state === state && this.detail === detail) return;
    this.state = state;
    this.detail = detail;
    if (state === "live") this.pendingOpen?.ok();
    if (state === "error" || state === "closed") this.pendingOpen?.fail(detail);
    this.handlers.onState?.(state, detail);
  }
};

// service/http.ts
var HttpError = class _HttpError extends Error {
  status;
  code;
  constructor(status2, code, message2) {
    super(message2);
    this.name = "HttpError";
    this.status = status2;
    this.code = code;
  }
  static badRequest(message2, code = "BAD_REQUEST") {
    return new _HttpError(400, code, message2);
  }
  static notFound(message2, code = "NOT_FOUND") {
    return new _HttpError(404, code, message2);
  }
  static conflict(message2, code = "CONFLICT") {
    return new _HttpError(409, code, message2);
  }
};
var MAX_BODY_BYTES = 2 * 1024 * 1024;
async function readJsonBody(request2) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request2) {
    const buffer = chunk;
    size += buffer.length;
    if (size > MAX_BODY_BYTES) throw HttpError.badRequest("\u8BF7\u6C42\u4F53\u8FC7\u5927");
    chunks.push(buffer);
  }
  if (size === 0) return null;
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw HttpError.badRequest("\u8BF7\u6C42\u4F53\u4E0D\u662F\u5408\u6CD5 JSON");
  }
}
function sendJson(response, status2, payload) {
  const body = JSON.stringify(payload ?? null);
  response.writeHead(status2, {
    "content-type": "application/json; charset=utf-8",
    "content-length": Buffer.byteLength(body),
    "cache-control": "no-store"
  });
  response.end(body);
}
var segments = (path) => path.split("/").filter((part) => part.length > 0);
function matchRoute(routes, method, pathname) {
  const parts = segments(pathname);
  for (const route of routes) {
    if (route.method !== method) continue;
    const expected = segments(route.pattern);
    if (expected.length !== parts.length) continue;
    const params = {};
    let matched = true;
    for (let index = 0; index < expected.length; index += 1) {
      const segment = expected[index];
      if (segment.startsWith(":")) {
        params[segment.slice(1)] = decodeURIComponent(parts[index]);
        continue;
      }
      if (segment !== parts[index]) {
        matched = false;
        break;
      }
    }
    if (matched) return { route, params };
  }
  return null;
}

// service/asr.ts
var TARGET_TURN_MS = 5e3;
var BATCH_MS = 200;
var TURN_TIMEOUT_MS = 3e4;
var MAX_TURN_TIMEOUTS = 3;
var DRAIN_TIMEOUT_MS = 6e4;
var BACKLOG_HIGH_MS = 12e3;
var BACKLOG_LOW_MS = 4e3;
var TURN_SOURCE_MS = TARGET_TURN_MS;
var MAX_SPANS = 64;
var MAX_EVENTS = 4e3;
var PUSH_MS = 400;
var DICTATION_COMMIT_MS = 1e4;
var clamp = (value, min, max) => Math.min(max, Math.max(min, value));
var sleep = (ms) => new Promise((resolve3) => setTimeout(resolve3, ms));
function normalizeAsrUrl(endpoint) {
  const raw = endpoint.trim();
  if (/^wss?:\/\//i.test(raw)) return raw;
  const withScheme = /^https?:\/\//i.test(raw) ? raw.replace(/^http/i, "ws") : `ws://${raw}`;
  try {
    const url = new URL(withScheme);
    if (!url.pathname || url.pathname === "/") url.pathname = "/v1/realtime";
    return url.toString();
  } catch {
    return raw;
  }
}
var AsrProtocol = class {
  state = "connecting";
  detail = "";
  /** 本轮已送入模型的音频时长（毫秒）。 */
  turnMs = 0;
  client;
  handlers;
  commitMs = TARGET_TURN_MS;
  turnOpen = false;
  pending = 0;
  waiters = [];
  /** 攒着还没发出去的 PCM（见 BATCH_MS）。 */
  queued = [];
  queuedMs = 0;
  /** 收到的原始 PCM 块数与真正发出去的帧数：界面用它们说明「音频喂得多碎」。 */
  chunks = 0;
  frames = 0;
  /** 服务端上报的上一次实时率（处理耗时 / 音频时长）。 */
  factor = 0;
  /** 最后一轮的处理耗时（毫秒），用于界面区分「服务端慢」和「链路慢」。 */
  turnCostMs = 0;
  lastTurnAt = 0;
  /** 正在等待会话就绪的 `open()`。 */
  pendingOpen = null;
  constructor(endpoint, handlers) {
    this.handlers = handlers;
    this.client = new WsClient(normalizeAsrUrl(endpoint), {
      onMessage: (text) => this.receive(text),
      onClose: (reason) => {
        if (this.state === "closed") return;
        this.setState("error", reason);
      },
      onError: (reason) => this.setState("error", reason)
    });
  }
  /**
   * 建立连接，`session.created` 到达才算就绪。
   *
   * 只等 TCP/WS 握手是不够的：此刻状态还是 `connecting`，`append` 会把音频
   * 全部丢掉。因此这里一直等到服务端确认会话，或超时/报错为止。
   */
  async open(timeoutMs = 8e3) {
    const ready = new Promise((resolve3, reject) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        reject(new Error("\u8FDE\u63A5\u8BC6\u522B\u670D\u52A1\u8D85\u65F6"));
      }, timeoutMs);
      this.pendingOpen = {
        ok: () => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          resolve3();
        },
        fail: (reason) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          reject(new Error(reason));
        }
      };
    });
    try {
      await this.client.open(timeoutMs);
      await ready;
    } finally {
      this.pendingOpen = null;
    }
  }
  /**
   * 送入一段 16kHz 单声道 PCM16：先进批量缓冲，攒够再发。
   *
   * 返回值表示音频「已被接受」而不是「已经发出去」——批量里的那部分会在
   * 之后的 flush 里发出，界面统计的已送入时长因此不会漏算。
   */
  append(pcm) {
    if (this.state !== "live" || !pcm.length) return false;
    const ms = pcm.length / PCM_BYTES_PER_SAMPLE / SAMPLES_PER_MS;
    this.chunks += 1;
    this.queued.push(pcm);
    this.queuedMs += ms;
    this.turnMs += ms;
    this.turnOpen = true;
    if (this.queuedMs >= BATCH_MS) this.flush();
    if (this.turnMs >= this.commitMs) this.commit();
    return true;
  }
  /** 把攒下的 PCM 合成一帧发出去；没攒到东西就是空操作。 */
  flush() {
    if (!this.queued.length) return;
    const pcm = this.queued.length === 1 ? this.queued[0] : Buffer.concat(this.queued);
    this.queued = [];
    this.queuedMs = 0;
    if (this.client.send(JSON.stringify({ type: "input_audio_buffer.append", audio: pcm.toString("base64") }))) {
      this.frames += 1;
    }
  }
  /** 提交当前轮，触发服务端输出该轮完整转写；这一轮没有音频时返回 false。 */
  commit() {
    if (!this.turnOpen || this.state !== "live") return false;
    const sent = this.turnMs;
    this.flush();
    this.client.send(JSON.stringify({ type: "input_audio_buffer.commit" }));
    this.turnOpen = false;
    this.turnMs = 0;
    this.pending += 1;
    this.lastTurnAt = Date.now();
    this.handlers.onCommit?.(sent);
    return true;
  }
  get pendingTurns() {
    return this.pending;
  }
  /** 本轮已经送出去的音频时长（毫秒）：提交时用来记账。 */
  get turnAudioMs() {
    return this.turnMs;
  }
  /** 收到的原始 PCM 块数。 */
  get chunkCount() {
    return this.chunks;
  }
  /** 真正发往识别服务的音频帧数。 */
  get frameCount() {
    return this.frames;
  }
  /** 服务端上报的上一次实时率。 */
  get realtimeFactor() {
    return this.factor;
  }
  /**
   * 最后一轮「提交 → 完成」的实测耗时（毫秒）。
   *
   * 与实时率一起用：耗时长而实时率低，说明瓶颈在音频之外的链路；
   * 实时率本身就接近或超过 1，说明识别服务跟不上实时音频。
   */
  get lastTurnCostMs() {
    return this.turnCostMs;
  }
  /** 等待已提交的轮全部返回；超时返回 false。 */
  whenDrained(timeoutMs) {
    if (this.pending === 0) return Promise.resolve(true);
    return new Promise((resolve3) => {
      let settled = false;
      const timer = setTimeout(() => done(false), timeoutMs);
      const done = (drained) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        this.waiters = this.waiters.filter((fn) => fn !== waiter);
        resolve3(drained);
      };
      const waiter = () => done(true);
      this.waiters.push(waiter);
    });
  }
  /** 正常关闭：断开连接并把状态落到 `closed`。 */
  close() {
    if (this.state === "closed") return;
    this.setState("closed", "\u8BC6\u522B\u670D\u52A1\u5DF2\u5173\u95ED");
    this.client.close();
  }
  /** 立刻断开（服务退出时用）。 */
  destroy() {
    this.client.destroy();
  }
  /** 把连接失败落到状态上：握手失败不会走 onClose，面板得看到原因。 */
  fail(reason) {
    if (this.state === "closed") return;
    this.setState("error", reason);
  }
  receive(text) {
    let frame;
    try {
      frame = JSON.parse(text);
    } catch {
      return;
    }
    const type = String(frame.type ?? "");
    if (type === "session.created") {
      const maxTurnMs = Number(frame.max_turn_seconds ?? 0) * 1e3;
      if (Number.isFinite(maxTurnMs) && maxTurnMs > 0) {
        this.commitMs = clamp(Math.min(TARGET_TURN_MS, maxTurnMs * 0.6), 2e3, TARGET_TURN_MS);
      }
      this.setState("live", `\u5DF2\u8FDE\u63A5 \xB7 \u6BCF ${Math.round(this.commitMs / 100) / 10} \u79D2\u81EA\u52A8\u63D0\u4EA4\u4E00\u8F6E`);
      return;
    }
    if (type === "conversation.item.input_audio_transcription.delta") {
      const delta = String(frame.delta ?? "");
      if (delta) this.handlers.onDelta?.(delta);
      return;
    }
    if (type === "conversation.item.input_audio_transcription.completed") {
      const audioMs = Number(frame.audio_duration_ms ?? 0);
      const factor = Number(frame.realtime_factor ?? 0);
      if (Number.isFinite(factor) && factor > 0) this.factor = factor;
      if (this.lastTurnAt > 0) this.turnCostMs = Date.now() - this.lastTurnAt;
      this.pending = Math.max(0, this.pending - 1);
      this.handlers.onTurn?.(String(frame.transcript ?? ""), { audioMs, realtimeFactor: factor });
      if (this.pending === 0) {
        for (const waiter of this.waiters.splice(0)) waiter();
      }
      return;
    }
    if (type === "error") {
      const error = frame.error;
      this.setState("error", error?.message ?? "\u8BC6\u522B\u670D\u52A1\u8FD4\u56DE\u9519\u8BEF");
    }
  }
  setState(state, detail) {
    if (this.state === state && this.detail === detail) return;
    this.state = state;
    this.detail = detail;
    if (state === "live") this.pendingOpen?.ok();
    if (state === "error" || state === "closed") this.pendingOpen?.fail(detail);
    this.handlers.onState?.(state, detail);
  }
};
function createProtocol(target, handlers) {
  return typeof target === "string" ? new AsrProtocol(target, handlers) : new DictationProtocol(target, handlers);
}
var live = null;
function wake(session2) {
  for (const waiter of session2.waiters.splice(0)) waiter();
}
function emit(session2, event) {
  const seq = session2.nextSeq;
  session2.nextSeq += 1;
  const entry = event.kind === "delta" ? { seq, kind: "delta", text: event.text } : event.kind === "turn" ? { seq, kind: "turn", text: event.text, audioMs: event.audioMs, realtimeFactor: event.realtimeFactor } : { seq, kind: "state", state: event.state, detail: event.detail };
  session2.events.push(entry);
  if (session2.events.length > MAX_EVENTS) {
    const removed = session2.events.length - MAX_EVENTS;
    session2.events.splice(0, removed);
    session2.dropped = true;
  }
  session2.firstSeq = session2.events.length ? session2.events[0].seq : session2.nextSeq;
  wake(session2);
}
function liveAsrSnapshot() {
  if (!live) {
    return {
      state: "off",
      detail: "",
      pushedMs: 0,
      finalizedMs: 0,
      turnMs: 0,
      sourceMs: 0,
      silenceMs: 0,
      pendingTurns: 0,
      realtimeFactor: 0,
      turnCostMs: 0,
      chunksPerSecond: 0,
      framesPerSecond: 0,
      held: false,
      skippedMs: 0
    };
  }
  const seconds = Math.max(0.5, (Date.now() - live.startedAt) / 1e3);
  const rate = (count) => Math.round(count / seconds * 10) / 10;
  return {
    state: live.protocol.state,
    detail: live.protocol.detail,
    pushedMs: Math.round(live.pushedMs),
    finalizedMs: Math.round(live.finalizedMs),
    // 源时间轴上的本轮进度：静音被跳过后它仍按真实时间走
    turnMs: Math.round(live.sourceMs - live.turnFrom),
    sourceMs: Math.round(live.sourceMs),
    silenceMs: Math.round(live.silenceMs),
    pendingTurns: live.protocol.pendingTurns,
    realtimeFactor: Math.round(live.protocol.realtimeFactor * 100) / 100,
    turnCostMs: Math.round(live.protocol.lastTurnCostMs),
    chunksPerSecond: rate(live.protocol.chunkCount),
    framesPerSecond: rate(live.protocol.frameCount),
    held: live.held,
    skippedMs: Math.round(live.skippedMs)
  };
}
function startLiveAsr(target) {
  stopLiveAsr(0);
  const session2 = {
    protocol: createProtocol(target, {
      onDelta: (delta) => emit(session2, { kind: "delta", text: delta }),
      onTurn: (text, info) => {
        const span = session2.spans.shift();
        const sourceMs = span ? span.to - span.from : info.audioMs;
        session2.finalizedMs += span ? span.sent : info.audioMs;
        emit(session2, { kind: "turn", text, audioMs: sourceMs, realtimeFactor: info.realtimeFactor });
      },
      onState: (state, detail) => emit(session2, { kind: "state", state, detail }),
      // 每交一轮就记下它在源时间轴上的区间：静音被跳过、或服务端返回的时长
      // 只覆盖它实际收到的音频时，都要靠这段记账把时间轴还原成真实时间
      onCommit: (sentMs) => {
        session2.spans.push({ from: session2.turnFrom, to: session2.sourceMs, sent: sentMs });
        session2.turnFrom = session2.sourceMs;
        if (session2.spans.length > MAX_SPANS) session2.spans.shift();
      }
    }),
    events: [],
    nextSeq: 1,
    firstSeq: 1,
    dropped: false,
    waiters: [],
    closing: false,
    pushedMs: 0,
    finalizedMs: 0,
    sourceMs: 0,
    turnFrom: 0,
    spans: [],
    held: false,
    skippedMs: 0,
    silenceMs: 0,
    startedAt: Date.now()
  };
  live = session2;
  void session2.protocol.open().catch((error) => {
    session2.protocol.fail(error instanceof Error ? error.message : String(error));
  });
  return liveAsrSnapshot();
}
function appendLivePcm(pcm, speech) {
  if (!live || live.closing) return;
  const ms = pcm.length / PCM_BYTES_PER_SAMPLE / SAMPLES_PER_MS;
  live.sourceMs += ms;
  if (!speech) {
    live.silenceMs += ms;
  } else {
    const backlog = live.pushedMs - live.finalizedMs;
    if (backlog >= BACKLOG_HIGH_MS) live.held = true;
    else if (backlog <= BACKLOG_LOW_MS) live.held = false;
    if (live.held) live.skippedMs += ms;
    else if (live.protocol.append(pcm)) live.pushedMs += ms;
  }
  if (live.sourceMs - live.turnFrom >= TURN_SOURCE_MS) commitTurn(live);
}
function commitTurn(session2) {
  if (!session2.protocol.commit()) session2.turnFrom = session2.sourceMs;
}
function commitLiveTurn() {
  if (live) commitTurn(live);
}
function stopLiveAsr(graceMs = 6e3) {
  const session2 = live;
  if (!session2 || session2.closing) return;
  session2.closing = true;
  if (session2.protocol.state === "live") commitTurn(session2);
  void drainLive(session2, graceMs);
}
async function drainLive(session2, graceMs) {
  const deadline = Date.now() + graceMs;
  while (session2.protocol.pendingTurns > 0 && Date.now() < deadline) {
    await sleep(80);
  }
  session2.protocol.close();
}
async function pollTranscript(after, waitMs) {
  const session2 = live;
  if (!session2) return { events: [], cursor: Math.max(0, after), dropped: false };
  const from = Math.max(0, after);
  let collected = collect(session2, from);
  if (!collected.length && waitMs > 0 && !session2.closing && session2.protocol.state !== "closed") {
    await new Promise((resolve3) => {
      let settled = false;
      const timer = setTimeout(() => done(), waitMs);
      const done = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        session2.waiters = session2.waiters.filter((fn) => fn !== waiter);
        resolve3();
      };
      const waiter = () => done();
      session2.waiters.push(waiter);
    });
    collected = collect(session2, from);
  }
  const dropped = session2.dropped;
  session2.dropped = false;
  return { events: collected, cursor: session2.nextSeq - 1, dropped };
}
var collect = (session2, after) => session2.events.filter((event) => event.seq > after);
var job = null;
var idleJob = () => ({
  state: "idle",
  progress: 0,
  detail: "",
  segments: [],
  processedMs: 0,
  totalMs: 0,
  realtimeFactor: 0,
  error: "",
  cancelled: false
});
var transcriptionStatus = () => {
  if (!job) return idleJob();
  const { cancelled: _cancelled, ...status2 } = job;
  return status2;
};
function cancelTranscription() {
  if (job && job.state === "running") {
    job.cancelled = true;
    job.detail = "\u6B63\u5728\u4E2D\u6B62\u2026";
  }
  return transcriptionStatus();
}
function readWav(path) {
  let size = 0;
  try {
    size = (0, import_node_fs.statSync)(path).size;
  } catch {
    return null;
  }
  if (size < 44) return null;
  const buffer = (0, import_node_fs.readFileSync)(path);
  if (buffer.toString("ascii", 0, 4) !== "RIFF" || buffer.toString("ascii", 8, 12) !== "WAVE") return null;
  let format = null;
  let offset = 12;
  while (offset + 8 <= buffer.length) {
    const id = buffer.toString("ascii", offset, offset + 4);
    const declared = buffer.readUInt32LE(offset + 4);
    const start = offset + 8;
    if (id === "fmt ") {
      format = {
        code: buffer.readUInt16LE(start),
        channels: buffer.readUInt16LE(start + 2),
        sampleRate: buffer.readUInt32LE(start + 4),
        bits: buffer.readUInt16LE(start + 14)
      };
    }
    if (id === "data") {
      const available = Math.max(0, buffer.length - start);
      const length = declared > 0 && declared <= available ? declared : available;
      const pcm = buffer.subarray(start, start + length);
      if (!format) return null;
      if (format.code !== 1 || format.bits !== 16 || format.channels !== 1 || format.sampleRate !== PCM_SAMPLE_RATE) {
        return null;
      }
      return { pcm, durationMs: pcm.length / PCM_BYTES_PER_SAMPLE / SAMPLES_PER_MS || 0 };
    }
    offset = start + declared + declared % 2;
  }
  return null;
}
function transcode(path, ffmpeg, name) {
  return new Promise((resolve3, reject) => {
    const child = (0, import_node_child_process2.spawn)(
      ffmpeg,
      ["-nostdin", "-hide_banner", "-loglevel", "error", "-i", path, "-ac", "1", "-ar", String(PCM_SAMPLE_RATE), "-f", "s16le", "-"],
      { stdio: ["ignore", "pipe", "pipe"], windowsHide: true }
    );
    const chunks = [];
    let stderr = "";
    child.stdout.on("data", (chunk) => chunks.push(chunk));
    child.stderr.on("data", (chunk) => {
      stderr = `${stderr}${chunk.toString("utf8")}`.slice(-600);
    });
    child.on("error", (error) => reject(new Error(`\u65E0\u6CD5\u542F\u52A8 ffmpeg \u89E3\u7801 ${name}\uFF1A${error.message}`)));
    child.on("close", (code) => {
      if (code !== 0) {
        reject(new Error(`ffmpeg \u89E3\u7801 ${name} \u5931\u8D25\uFF08code=${code ?? "?"}\uFF09\uFF1A${stderr.trim().split("\n").slice(-2).join("\uFF1B")}`));
        return;
      }
      resolve3(Buffer.concat(chunks));
    });
  });
}
async function decodeRecording(recording, override) {
  const wav = readWav(recording.path);
  if (wav) {
    return { name: recording.name, pcm: wav.pcm, durationMs: wav.durationMs };
  }
  const ffmpeg = resolveFfmpeg(override);
  if (!ffmpeg.ok) {
    throw new Error(`\u300C${recording.name}\u300D\u4E0D\u662F 16kHz \u5355\u58F0\u9053 WAV\uFF0C\u9700\u8981 ffmpeg \u89E3\u7801\uFF1A${ffmpeg.reason}`);
  }
  const pcm = await transcode(recording.path, ffmpeg.bin, recording.name);
  return { name: recording.name, pcm, durationMs: pcm.length / PCM_BYTES_PER_SAMPLE / SAMPLES_PER_MS };
}
function startTranscription(input, micRecorderOverride) {
  if (job && job.state === "running") {
    throw HttpError.conflict("\u5DF2\u6709\u4E00\u4E2A\u79BB\u7EBF\u8F6C\u5199\u4EFB\u52A1\u5728\u8FDB\u884C\u4E2D\uFF0C\u8BF7\u5148\u7B49\u5B83\u7ED3\u675F\u6216\u4E2D\u6B62\u5B83", "TRANSCRIBE_BUSY");
  }
  if (!input.recordings.length) throw HttpError.badRequest("\u6CA1\u6709\u53EF\u8F6C\u5199\u7684\u97F3\u9891\u6587\u4EF6");
  const targetReady = typeof input.target === "string" ? Boolean(input.target.trim()) : Boolean(input.target.wsUrl);
  if (!targetReady) throw HttpError.badRequest("\u6CA1\u6709\u53EF\u7528\u7684\u8BC6\u522B\u670D\u52A1\uFF1A\u8BF7\u5728\u5F55\u97F3\u8BBE\u7F6E\u91CC\u9009\u62E9\u7CFB\u7EDF\u8BED\u97F3\u5F55\u5165\u6216\u586B\u5199\u670D\u52A1\u5730\u5740");
  job = { ...idleJob(), state: "running", detail: "\u6B63\u5728\u8BFB\u53D6\u97F3\u9891" };
  const current = job;
  void runTranscription(current, input, micRecorderOverride);
  return transcriptionStatus();
}
async function runTranscription(current, input, override) {
  try {
    const clips = [];
    for (const recording of input.recordings) {
      current.detail = `\u6B63\u5728\u8BFB\u53D6 ${recording.name}`;
      clips.push(await decodeRecording(recording, override));
    }
    const pcm = Buffer.concat(clips.map((clip) => clip.pcm));
    const totalSamples = Math.floor(pcm.length / PCM_BYTES_PER_SAMPLE);
    current.totalMs = Math.round(totalSamples / SAMPLES_PER_MS);
    if (!totalSamples) {
      current.state = "done";
      current.progress = 1;
      current.detail = "\u97F3\u9891\u91CC\u6CA1\u6709\u53EF\u8F6C\u5199\u7684\u91C7\u6837";
      return;
    }
    current.detail = "\u6B63\u5728\u8FDE\u63A5\u8BC6\u522B\u670D\u52A1";
    let factorSum = 0;
    let factorCount = 0;
    const protocol = createProtocol(input.target, {
      onDelta: () => void 0,
      onTurn: (text, info) => {
        const durationMs = Math.round(info.audioMs);
        const trimmed = text.trim();
        if (trimmed) {
          current.segments.push({ atMs: Math.round(current.processedMs), durationMs, text: trimmed });
        }
        current.processedMs += info.audioMs;
        current.progress = Math.min(1, current.processedMs / current.totalMs);
        current.detail = `\u5DF2\u8F6C\u5199 ${Math.round(current.processedMs / 1e3)} \u79D2 / ${Math.round(current.totalMs / 1e3)} \u79D2`;
        if (info.realtimeFactor > 0) {
          factorSum += info.realtimeFactor;
          factorCount += 1;
          current.realtimeFactor = factorSum / factorCount;
        }
      }
    });
    await protocol.open(2e4);
    const chunkSamples = Math.round(PCM_SAMPLE_RATE * PUSH_MS / 1e3);
    const dictation = typeof input.target !== "string";
    let sinceCommitMs = 0;
    let timeouts = 0;
    for (let offset = 0; offset < totalSamples; offset += chunkSamples) {
      if (current.cancelled || protocol.state !== "live") break;
      while (protocol.pendingTurns > 0) {
        const drained = await protocol.whenDrained(TURN_TIMEOUT_MS);
        if (drained) {
          timeouts = 0;
          continue;
        }
        timeouts += 1;
        if (timeouts >= MAX_TURN_TIMEOUTS) {
          throw new Error("\u8BC6\u522B\u670D\u52A1\u5904\u7406\u8D85\u65F6");
        }
      }
      const start = offset * PCM_BYTES_PER_SAMPLE;
      const end = Math.min(totalSamples, offset + chunkSamples) * PCM_BYTES_PER_SAMPLE;
      protocol.append(pcm.subarray(start, end));
      if (dictation) {
        sinceCommitMs += PUSH_MS;
        if (sinceCommitMs >= DICTATION_COMMIT_MS) {
          protocol.commit();
          sinceCommitMs = 0;
        }
      }
    }
    protocol.commit();
    await protocol.whenDrained(DRAIN_TIMEOUT_MS);
    protocol.close();
    if (current.cancelled) {
      current.state = "cancelled";
      current.detail = "\u5DF2\u4E2D\u6B62\uFF08\u5DF2\u8F6C\u5199\u7684\u6BB5\u843D\u4FDD\u7559\uFF09";
      return;
    }
    current.state = "done";
    current.progress = 1;
    current.detail = `\u5DF2\u8F6C\u5199 ${current.segments.length} \u6BB5`;
    if (!current.segments.length) current.error = "\u8BC6\u522B\u670D\u52A1\u6CA1\u6709\u8FD4\u56DE\u53EF\u7528\u7684\u8F6C\u5199\u5185\u5BB9";
  } catch (error) {
    current.state = "failed";
    current.error = error instanceof Error ? error.message : String(error);
    current.detail = current.error;
  }
}
function killAsr() {
  live?.protocol.destroy();
  live = null;
  if (job && job.state === "running") job.cancelled = true;
}

// service/capture.ts
var import_node_fs3 = require("node:fs");
var import_node_child_process4 = require("node:child_process");
var import_node_path2 = require("node:path");

// service/runtime.ts
var import_node_child_process3 = require("node:child_process");
var import_node_fs2 = require("node:fs");
var import_node_path = require("node:path");
var PACKAGE_ROOT = (0, import_node_path.resolve)(__dirname, "..");
var LOCAL_PORT = 41933;
function requireEnv(name) {
  const value = process.env[name];
  if (!value) throw new Error(`\u7F3A\u5C11\u73AF\u5883\u53D8\u91CF ${name}`);
  return value;
}
function readEnv() {
  const port = Number(process.env.OPENCHAMBER_SERVICE_PORT ?? "");
  if (!Number.isInteger(port) || port <= 0) {
    throw new Error("OPENCHAMBER_SERVICE_PORT \u65E0\u6548\uFF1A\u5BBF\u4E3B\u6CA1\u6709\u6CE8\u5165\u76D1\u542C\u7AEF\u53E3");
  }
  const dataDir = process.env.CM_DATA_DIR ? (0, import_node_path.resolve)(process.env.CM_DATA_DIR) : PACKAGE_ROOT;
  const localPort = Number(process.env.CM_LOCAL_PORT ?? "");
  return {
    port,
    localPort: Number.isInteger(localPort) && localPort > 0 && localPort !== port ? localPort : LOCAL_PORT,
    token: requireEnv("OPENCHAMBER_SERVICE_TOKEN"),
    dataDir,
    dbPath: process.env.CM_DB_PATH ? (0, import_node_path.resolve)(process.env.CM_DB_PATH) : (0, import_node_path.join)(dataDir, "meeting.db"),
    audioDir: (0, import_node_path.join)(dataDir, "data", "audio"),
    tmpDir: (0, import_node_path.join)(dataDir, "data", "tmp")
  };
}
function prepareDirectories(env) {
  (0, import_node_fs2.mkdirSync)((0, import_node_path.join)(env.dataDir, "data"), { recursive: true });
  (0, import_node_fs2.mkdirSync)(env.audioDir, { recursive: true });
  (0, import_node_fs2.mkdirSync)(env.tmpDir, { recursive: true });
  let cleaned = 0;
  for (const name of (0, import_node_fs2.readdirSync)(env.tmpDir)) {
    if (!name.endsWith(".part")) continue;
    try {
      removeFileQuietly((0, import_node_path.join)(env.tmpDir, name));
      cleaned += 1;
    } catch {
    }
  }
  return cleaned;
}
function directorySize(dir) {
  let total = 0;
  let entries;
  try {
    entries = (0, import_node_fs2.readdirSync)(dir);
  } catch {
    return 0;
  }
  for (const name of entries) {
    const target = (0, import_node_path.join)(dir, name);
    try {
      const info = (0, import_node_fs2.statSync)(target);
      total += info.isDirectory() ? directorySize(target) : info.size;
    } catch {
    }
  }
  return total;
}
function fileSize(path) {
  try {
    const info = (0, import_node_fs2.statSync)(path);
    return info.isFile() ? info.size : null;
  } catch {
    return null;
  }
}
function removeFileQuietly(path) {
  try {
    (0, import_node_fs2.unlinkSync)(path);
  } catch (error) {
    if (error?.code !== "ENOENT") throw error;
  }
}
function assertInside(root, target) {
  const resolvedRoot = (0, import_node_path.resolve)(root);
  const resolved = (0, import_node_path.resolve)(target);
  if (resolved !== resolvedRoot && !resolved.startsWith(resolvedRoot + import_node_path.sep)) {
    throw new Error(`\u8DEF\u5F84\u8D8A\u754C\uFF1A${target}`);
  }
  return resolved;
}
var cached;
function sqlite() {
  if (cached !== void 0) return cached;
  try {
    cached = require("node:sqlite");
  } catch {
    cached = null;
  }
  return cached;
}
function ensureSqliteRuntime() {
  if (sqlite()) return { ok: true };
  if (process.env.CM_SQLITE_FLAG === "1") {
    return { ok: false, reason: `\u5F53\u524D Node\uFF08${process.version}\uFF09\u6CA1\u6709\u53EF\u7528\u7684 node:sqlite \u6A21\u5757` };
  }
  const probe = (0, import_node_child_process3.spawnSync)(process.execPath, ["--experimental-sqlite", "-e", "require('node:sqlite')"], {
    encoding: "utf8"
  });
  if (probe.status !== 0) {
    const message2 = `${probe.stderr ?? ""}${probe.stdout ?? ""}`.trim().split("\n").slice(-3).join(" ").slice(0, 300);
    return {
      ok: false,
      reason: `\u5F53\u524D Node\uFF08${process.version}\uFF09\u4E0D\u652F\u6301 node:sqlite\uFF0C\u4E14\u65E0\u6CD5\u901A\u8FC7 --experimental-sqlite \u542F\u7528${message2 ? `\uFF1A${message2}` : ""}`
    };
  }
  const child = (0, import_node_child_process3.spawn)(process.execPath, ["--experimental-sqlite", __filename], {
    stdio: "inherit",
    env: { ...process.env, CM_SQLITE_FLAG: "1" }
  });
  child.unref();
  process.exit(0);
}

// service/values.ts
var nowIso = () => (/* @__PURE__ */ new Date()).toISOString();
var toBit = (value) => value ? 1 : 0;
var counter = 0;
function newId(prefix) {
  counter = (counter + 1) % 1e5;
  const random = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}${counter.toString(36)}${random}`;
}
var ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
function assertId(value, label) {
  if (typeof value !== "string" || !ID_PATTERN.test(value)) {
    throw HttpError.badRequest(`${label} \u4E0D\u5408\u6CD5\uFF1A\u53EA\u5141\u8BB8\u5B57\u6BCD\u3001\u6570\u5B57\u3001\u4E0B\u5212\u7EBF\u4E0E\u77ED\u6A2A\u7EBF\uFF0C\u6700\u957F 64 \u4F4D`, "BAD_ID");
  }
  return value;
}
function asRecord(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? value : null;
}
function asArray(value) {
  return Array.isArray(value) ? value : [];
}
function asString(value, fallback = "") {
  return typeof value === "string" ? value : fallback;
}
function asInt(value, fallback = 0) {
  if (typeof value === "number" && Number.isFinite(value)) return Math.round(value);
  if (typeof value === "string") {
    const parsed = Number.parseInt(value, 10);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}
function asBool(value, fallback = false) {
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return value !== 0;
  return fallback;
}
function pick(value, allowed, fallback) {
  return typeof value === "string" && allowed.includes(value) ? value : fallback;
}

// service/store.ts
var MEETING_COLUMNS = `id, title, title_confirmed, location, meeting_date, started_at, ended_at,
  duration_ms, status, transcript_source, summary, conclusion, process, processed_at, progress_step, created_at, updated_at`;
function getMeeting(db, id) {
  return db.get(`SELECT ${MEETING_COLUMNS} FROM meetings WHERE id = ?`, [id]) ?? null;
}
function listMeetings(db, limit) {
  return db.all(
    `SELECT m.id                AS id,
            m.title             AS title,
            m.meeting_date      AS meetingDate,
            m.location          AS location,
            m.duration_ms       AS durationMs,
            m.status            AS status,
            m.transcript_source AS transcriptSource,
            m.progress_step     AS progressStep,
            m.created_at        AS createdAt,
            m.updated_at        AS updatedAt,
            (SELECT COUNT(*) FROM meeting_participants p WHERE p.meeting_id = m.id) AS participantCount,
            (SELECT COUNT(*) FROM todos t WHERE t.meeting_id = m.id)                 AS todoCount,
            (SELECT COUNT(*) FROM recordings r WHERE r.meeting_id = m.id)            AS recordingCount
       FROM meetings m
      ORDER BY m.meeting_date DESC, m.created_at DESC
      LIMIT ?`,
    [limit]
  );
}
function ensureMeeting(db, id) {
  const existing = getMeeting(db, id);
  if (existing) return existing;
  const now = nowIso();
  db.run(
    `INSERT INTO meetings (id, title, title_confirmed, location, meeting_date, duration_ms, status,
                           transcript_source, summary, conclusion, created_at, updated_at)
     VALUES (?, '', 0, '', '', 0, 'draft', 'none', '', '', ?, ?)`,
    [id, now, now]
  );
  const created = getMeeting(db, id);
  if (!created) throw new Error("\u4F1A\u8BAE\u884C\u521B\u5EFA\u5931\u8D25");
  return created;
}
function upsertMeeting(db, id, input) {
  const now = nowIso();
  const existing = getMeeting(db, id);
  const params = [
    input.title,
    toBit(input.titleConfirmed),
    input.location,
    input.meetingDate,
    input.startedAt,
    input.endedAt,
    input.durationMs,
    input.status,
    input.transcriptSource,
    input.summary,
    input.conclusion,
    input.process,
    input.processedAt,
    input.progressStep
  ];
  if (!existing) {
    db.run(
      `INSERT INTO meetings (title, title_confirmed, location, meeting_date, started_at, ended_at, duration_ms,
                            status, transcript_source, summary, conclusion, process, processed_at, progress_step,
                            id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [...params, id, now, now]
    );
  } else {
    db.run(
      `UPDATE meetings
          SET title = ?, title_confirmed = ?, location = ?, meeting_date = ?, started_at = ?, ended_at = ?,
              duration_ms = ?, status = ?, transcript_source = ?, summary = ?, conclusion = ?, process = ?,
              processed_at = ?, progress_step = ?, updated_at = ?
        WHERE id = ?`,
      [...params, now, id]
    );
  }
  const row = getMeeting(db, id);
  if (!row) throw new Error("\u4F1A\u8BAE\u5199\u5165\u540E\u8BFB\u53D6\u5931\u8D25");
  return row;
}
function deleteMeeting(db, id) {
  const files = db.all(
    "SELECT file_path FROM recordings WHERE meeting_id = ? AND file_path IS NOT NULL",
    [id]
  );
  db.run("DELETE FROM meetings WHERE id = ?", [id]);
  return files.map((row) => row.file_path).filter((path) => path !== null);
}
function listParticipants(db, meetingId) {
  return db.all(
    `SELECT mp.meeting_id, mp.participant_id, mp.role, mp.source, mp.confirmed, mp.seq,
            p.name, p.title, p.email
       FROM meeting_participants mp
       JOIN participants p ON p.id = mp.participant_id
      WHERE mp.meeting_id = ?
      ORDER BY mp.seq ASC, p.name ASC`,
    [meetingId]
  );
}
function ensurePerson(db, id, name, title, email) {
  const now = nowIso();
  const byId = id ? db.get("SELECT id, name FROM participants WHERE id = ?", [id]) : void 0;
  const nameOwner = db.get("SELECT id FROM participants WHERE name = ?", [name]);
  const update = (personId) => {
    db.run(
      `UPDATE participants
          SET title = CASE WHEN ? <> '' THEN ? ELSE title END,
              email = CASE WHEN ? <> '' THEN ? ELSE email END,
              updated_at = ?
        WHERE id = ?`,
      [title, title, email, email, now, personId]
    );
  };
  if (byId && byId.name !== name && (!nameOwner || nameOwner.id === byId.id)) {
    db.run(`UPDATE participants SET name = ?, updated_at = ? WHERE id = ?`, [name, now, byId.id]);
    update(byId.id);
    return byId.id;
  }
  const byName = nameOwner ?? byId;
  if (byName) {
    update(byName.id);
    return byName.id;
  }
  const created = newId("pe");
  db.run(`INSERT INTO participants (id, name, title, email, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)`, [
    created,
    name,
    title,
    email,
    now,
    now
  ]);
  return created;
}
function attachParticipant(db, meetingId, input) {
  const now = nowIso();
  const before = db.get("SELECT id FROM participants WHERE name = ?", [input.name]);
  const personId = ensurePerson(db, null, input.name, input.title ?? "", "");
  const max = db.get("SELECT MAX(seq) AS seq FROM meeting_participants WHERE meeting_id = ?", [meetingId]) ?? { seq: null };
  db.run(
    `INSERT INTO meeting_participants (meeting_id, participant_id, role, source, confirmed, seq, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (meeting_id, participant_id) DO UPDATE SET
       source = excluded.source, updated_at = excluded.updated_at`,
    [
      meetingId,
      personId,
      input.role ?? "\u53C2\u4E0E\u8005",
      input.source,
      toBit(input.confirmed ?? false),
      (max.seq ?? -1) + 1,
      now,
      now
    ]
  );
  return { participantId: personId, created: !before };
}
function replaceParticipants(db, meetingId, inputs) {
  db.transaction(() => {
    db.run("DELETE FROM meeting_participants WHERE meeting_id = ?", [meetingId]);
    const now = nowIso();
    for (const { input, seq } of inputs) {
      const personId = ensurePerson(db, input.participantId, input.name, input.title, input.email);
      db.run(
        `INSERT INTO meeting_participants (meeting_id, participant_id, role, source, confirmed, seq, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (meeting_id, participant_id) DO UPDATE SET
           role = excluded.role, source = excluded.source, confirmed = excluded.confirmed,
           seq = MIN(meeting_participants.seq, excluded.seq), updated_at = excluded.updated_at`,
        [meetingId, personId, input.role, input.source, toBit(input.confirmed), seq, now, now]
      );
    }
  });
  return listParticipants(db, meetingId);
}
function listRecordings(db, meetingId) {
  return db.all(
    `SELECT id, meeting_id, name, kind, mime_type, size_bytes, duration_ms, file_path, status, error, seq, created_at, updated_at
       FROM recordings WHERE meeting_id = ? ORDER BY seq ASC, created_at ASC`,
    [meetingId]
  );
}
function getRecording(db, id) {
  return db.get(
    `SELECT id, meeting_id, name, kind, mime_type, size_bytes, duration_ms, file_path, status, error, seq, created_at, updated_at
         FROM recordings WHERE id = ?`,
    [id]
  ) ?? null;
}
function createRecording(db, meetingId, input) {
  const now = nowIso();
  const seq = (db.get(
    "SELECT COALESCE(MAX(seq), -1) + 1 AS next FROM recordings WHERE meeting_id = ?",
    [meetingId]
  ) ?? { next: 0 }).next;
  db.run(
    `INSERT INTO recordings (id, meeting_id, name, kind, mime_type, size_bytes, duration_ms, file_path, status, error, seq, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, NULL, 'uploading', '', ?, ?, ?)
     ON CONFLICT (id) DO UPDATE SET
       name = excluded.name, kind = excluded.kind, mime_type = excluded.mime_type,
       duration_ms = excluded.duration_ms, size_bytes = excluded.size_bytes,
       status = 'uploading', error = '', updated_at = excluded.updated_at`,
    [input.id, meetingId, input.name, input.kind, input.mimeType, input.sizeBytes, input.durationMs, seq, now, now]
  );
  const row = getRecording(db, input.id);
  if (!row) throw new Error("\u5F55\u97F3\u8BB0\u5F55\u5199\u5165\u540E\u8BFB\u53D6\u5931\u8D25");
  return row;
}
function updateRecording(db, id, patch) {
  const current = getRecording(db, id);
  if (!current) throw new Error("\u5F55\u97F3\u8BB0\u5F55\u4E0D\u5B58\u5728");
  db.run(
    `UPDATE recordings SET size_bytes = ?, status = ?, error = ?, file_path = ?, duration_ms = ?, updated_at = ? WHERE id = ?`,
    [
      patch.sizeBytes ?? current.size_bytes,
      patch.status ?? current.status,
      patch.error ?? current.error,
      patch.filePath === void 0 ? current.file_path : patch.filePath,
      patch.durationMs ?? current.duration_ms,
      nowIso(),
      id
    ]
  );
}
function deleteRecording(db, id) {
  db.run("DELETE FROM recordings WHERE id = ?", [id]);
}
function countSegments(db, meetingId) {
  return (db.get("SELECT COUNT(*) AS total FROM transcript_segments WHERE meeting_id = ?", [meetingId]) ?? {
    total: 0
  }).total;
}
function listSegments(db, meetingId, offset, limit) {
  return db.all(
    `SELECT id, meeting_id, recording_id, seq, start_ms, duration_ms, speaker_id, text, source, created_at
       FROM transcript_segments WHERE meeting_id = ? ORDER BY seq ASC LIMIT ? OFFSET ?`,
    [meetingId, limit, offset]
  );
}
function deleteSegments(db, meetingId) {
  const removed = countSegments(db, meetingId);
  db.run("DELETE FROM transcript_segments WHERE meeting_id = ?", [meetingId]);
  return removed;
}
function insertSegments(db, meetingId, inputs, startSeq) {
  const now = nowIso();
  db.transaction(() => {
    inputs.forEach((input, index) => {
      db.run(
        `INSERT INTO transcript_segments (id, meeting_id, recording_id, seq, start_ms, duration_ms, speaker_id, text, source, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (id) DO UPDATE SET
           seq = excluded.seq, start_ms = excluded.start_ms, duration_ms = excluded.duration_ms,
           speaker_id = excluded.speaker_id, text = excluded.text, source = excluded.source`,
        [
          input.id || newId("sg"),
          meetingId,
          input.recordingId,
          startSeq + index,
          input.startMs,
          input.durationMs,
          input.speakerId,
          input.text,
          input.source,
          now
        ]
      );
    });
  });
  return countSegments(db, meetingId);
}
function listTodos(db, meetingId) {
  const rows = db.all(
    `SELECT t.id, t.meeting_id, t.seq, t.title, t.owner_participant_id, t.due_at, t.confirmed, t.source,
            t.created_at, t.updated_at, p.name AS owner_name
       FROM todos t
       LEFT JOIN participants p ON p.id = t.owner_participant_id
      WHERE t.meeting_id = ?
      ORDER BY t.seq ASC, t.created_at ASC`,
    [meetingId]
  );
  return rows.map((row) => ({ row, ownerName: row.owner_name }));
}
function replaceTodos(db, meetingId, inputs) {
  db.transaction(() => {
    db.run("DELETE FROM todos WHERE meeting_id = ?", [meetingId]);
    const now = nowIso();
    inputs.forEach((input, index) => {
      const owner = input.ownerName ? db.get("SELECT id FROM participants WHERE name = ?", [input.ownerName]) : void 0;
      db.run(
        `INSERT INTO todos (id, meeting_id, seq, title, owner_participant_id, due_at, confirmed, source, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          newId("td"),
          meetingId,
          index,
          input.title,
          owner?.id ?? null,
          input.dueAt,
          toBit(input.confirmed),
          input.source,
          now,
          now
        ]
      );
    });
  });
}
function insertRun(db, meetingId, run2, steps) {
  db.transaction(() => {
    db.run(
      `INSERT INTO processing_runs (id, meeting_id, status, engine, elapsed_ms, started_at, finished_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (id) DO UPDATE SET
         status = excluded.status, engine = excluded.engine, elapsed_ms = excluded.elapsed_ms,
         finished_at = excluded.finished_at`,
      [run2.id, meetingId, run2.status, run2.engine, run2.elapsedMs, run2.startedAt, run2.finishedAt]
    );
    db.run("DELETE FROM processing_steps WHERE run_id = ?", [run2.id]);
    const now = nowIso();
    steps.forEach((step, index) => {
      db.run(
        `INSERT INTO processing_steps (id, run_id, step_id, title, status, progress, elapsed_ms, output, result, seq, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          newId("st"),
          run2.id,
          step.stepId,
          step.title,
          step.status,
          step.progress,
          step.elapsedMs,
          step.output,
          step.result,
          index,
          now
        ]
      );
    });
  });
}
function latestRun(db, meetingId) {
  const run2 = db.get(
    `SELECT id, meeting_id, status, engine, elapsed_ms, started_at, finished_at
       FROM processing_runs WHERE meeting_id = ? ORDER BY started_at DESC LIMIT 1`,
    [meetingId]
  );
  if (!run2) return null;
  const steps = db.all(
    `SELECT id, run_id, step_id, title, status, progress, elapsed_ms, output, result, seq, updated_at
       FROM processing_steps WHERE run_id = ? ORDER BY seq ASC`,
    [run2.id]
  );
  return { run: run2, steps };
}
function counts(db) {
  const read = (table) => (db.get(`SELECT COUNT(*) AS total FROM ${table}`) ?? { total: 0 }).total;
  return {
    meetings: read("meetings"),
    recordings: read("recordings"),
    participants: read("participants"),
    segments: read("transcript_segments")
  };
}
var SPEAKER_COLUMNS = `id, meeting_id, label, display_name, participant_id, similarity, matched_by,
  model, dim, embedding, segment_count, duration_ms, created_at, updated_at`;
function listMeetingSpeakers(db, meetingId) {
  return db.all(
    `SELECT ${SPEAKER_COLUMNS} FROM meeting_speakers WHERE meeting_id = ? ORDER BY label ASC`,
    [meetingId]
  );
}
function getMeetingSpeaker(db, id) {
  return db.get(`SELECT ${SPEAKER_COLUMNS} FROM meeting_speakers WHERE id = ?`, [id]) ?? null;
}
function dropMeetingSpeakers(db, meetingId, keep) {
  const labels = new Set(keep);
  const stale = listMeetingSpeakers(db, meetingId).filter((row) => !labels.has(row.label));
  if (!stale.length) return 0;
  db.transaction(() => {
    for (const row of stale) db.run("DELETE FROM meeting_speakers WHERE id = ?", [row.id]);
  });
  return stale.length;
}
function upsertMeetingSpeakers(db, meetingId, inputs, match) {
  const now = nowIso();
  db.transaction(() => {
    for (const input of inputs) {
      const existing = db.get(
        `SELECT ${SPEAKER_COLUMNS} FROM meeting_speakers WHERE meeting_id = ? AND label = ?`,
        [meetingId, input.label]
      );
      const manual = existing && existing.matched_by === "manual";
      const decided = manual ? {
        participantId: existing.participant_id,
        similarity: existing.similarity,
        matchedBy: "manual"
      } : input.matchedBy === null ? match(input.label) : { participantId: input.participantId, similarity: input.similarity, matchedBy: input.matchedBy };
      const resolved = decided ?? { participantId: null, similarity: null, matchedBy: "none" };
      const embedding = input.embedding ? Buffer.from(new Float32Array(input.embedding).buffer) : existing?.embedding ?? null;
      const id = input.id || existing?.id || newId("spk");
      const displayName = manual ? existing.display_name : input.displayName || existing?.display_name || input.label;
      db.run(
        `INSERT INTO meeting_speakers (id, meeting_id, label, display_name, participant_id, similarity, matched_by,
                                       model, dim, embedding, segment_count, duration_ms, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (meeting_id, label) DO UPDATE SET
           display_name = excluded.display_name, participant_id = excluded.participant_id,
           similarity = excluded.similarity, matched_by = excluded.matched_by, model = excluded.model,
           dim = excluded.dim, embedding = excluded.embedding, segment_count = excluded.segment_count,
           duration_ms = excluded.duration_ms, updated_at = excluded.updated_at`,
        [
          id,
          meetingId,
          input.label,
          displayName,
          resolved.participantId,
          resolved.similarity,
          resolved.matchedBy,
          input.model,
          input.embedding ? input.embedding.length : existing?.dim ?? 0,
          embedding,
          input.segmentCount,
          input.durationMs,
          existing?.created_at ?? now,
          now
        ]
      );
    }
  });
  return listMeetingSpeakers(db, meetingId);
}
function assignMeetingSpeaker(db, id, next) {
  db.run(
    `UPDATE meeting_speakers SET participant_id = ?, display_name = ?, similarity = ?, matched_by = ?, updated_at = ?
      WHERE id = ?`,
    [next.participantId, next.displayName, next.similarity, next.participantId ? "manual" : "none", nowIso(), id]
  );
  return getMeetingSpeaker(db, id);
}
var VOICEPRINT_COLUMNS = `id, participant_id, name, model, dim, embedding, samples, source_meeting_id, created_at, updated_at`;
function listVoiceprints(db) {
  return db.all(`SELECT ${VOICEPRINT_COLUMNS} FROM speaker_voiceprints ORDER BY updated_at DESC`);
}
function getVoiceprint(db, id) {
  return db.get(`SELECT ${VOICEPRINT_COLUMNS} FROM speaker_voiceprints WHERE id = ?`, [id]) ?? null;
}
function findVoiceprint(db, participantId, model) {
  return db.get(
    `SELECT ${VOICEPRINT_COLUMNS} FROM speaker_voiceprints WHERE participant_id = ? AND model = ?`,
    [participantId, model]
  ) ?? null;
}
function upsertVoiceprint(db, input) {
  const now = nowIso();
  const existing = input.participantId ? findVoiceprint(db, input.participantId, input.model) : null;
  const id = existing?.id ?? (input.id || newId("vp"));
  const dim = input.embedding.length;
  const embedding = Buffer.from(new Float32Array(input.embedding).buffer);
  db.run(
    `INSERT INTO speaker_voiceprints (id, participant_id, name, model, dim, embedding, samples, source_meeting_id, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (id) DO UPDATE SET
       participant_id = excluded.participant_id, name = excluded.name, model = excluded.model,
       dim = excluded.dim, embedding = excluded.embedding, samples = excluded.samples,
       source_meeting_id = excluded.source_meeting_id, updated_at = excluded.updated_at`,
    [
      id,
      input.participantId,
      input.name,
      input.model,
      dim,
      embedding,
      input.samples,
      input.sourceMeetingId,
      existing?.created_at ?? now,
      now
    ]
  );
  const row = getVoiceprint(db, id);
  if (!row) throw new Error("\u58F0\u7EB9\u5199\u5165\u540E\u8BFB\u53D6\u5931\u8D25");
  return row;
}
function deleteVoiceprint(db, id) {
  const exists = getVoiceprint(db, id);
  if (!exists) return false;
  db.run("DELETE FROM speaker_voiceprints WHERE id = ?", [id]);
  return true;
}

// service/types.ts
var MEETING_STATUS = ["draft", "processing", "review", "confirmed", "archived"];
var TRANSCRIPT_SOURCE = ["none", "asr", "offline", "demo"];
var PARTICIPANT_ROLE = ["\u4E3B\u6301\u4EBA", "\u8BB0\u5F55\u5458", "\u53C2\u4E0E\u8005", "\u5BA2\u6237"];
var PARTICIPANT_SOURCE = ["\u9080\u8BF7", "\u5F55\u97F3\u8BC6\u522B", "\u624B\u52A8\u6DFB\u52A0"];
var RECORDING_KIND = ["recorded", "uploaded"];
var RUN_STATUS = ["running", "done", "failed"];
var STEP_STATUS = ["pending", "running", "done", "skipped", "failed"];
var PROGRESS_STEP = ["record", "people", "content", "files"];
var SPEAKER_MATCHED_BY = ["auto", "manual", "none"];
var MAX_EMBEDDING_DIM = 4096;
var toMeeting = (row) => ({
  id: row.id,
  title: row.title,
  titleConfirmed: row.title_confirmed === 1,
  location: row.location,
  meetingDate: row.meeting_date,
  startedAt: row.started_at,
  endedAt: row.ended_at,
  durationMs: row.duration_ms,
  status: row.status,
  transcriptSource: row.transcript_source,
  summary: row.summary,
  conclusion: row.conclusion,
  process: row.process,
  processedAt: row.processed_at,
  progressStep: row.progress_step,
  createdAt: row.created_at,
  updatedAt: row.updated_at
});
var toParticipant = (row) => ({
  participantId: row.participant_id,
  name: row.name,
  title: row.title,
  email: row.email,
  role: row.role,
  source: row.source,
  confirmed: row.confirmed === 1,
  seq: row.seq
});
var toRecording = (row) => ({
  id: row.id,
  meetingId: row.meeting_id,
  name: row.name,
  kind: row.kind,
  mimeType: row.mime_type,
  sizeBytes: row.size_bytes,
  durationMs: row.duration_ms,
  filePath: row.file_path,
  status: row.status,
  error: row.error,
  seq: row.seq,
  createdAt: row.created_at,
  updatedAt: row.updated_at
});
var toSegment = (row) => ({
  id: row.id,
  meetingId: row.meeting_id,
  recordingId: row.recording_id,
  seq: row.seq,
  startMs: row.start_ms,
  durationMs: row.duration_ms,
  speakerId: row.speaker_id,
  text: row.text,
  source: row.source,
  createdAt: row.created_at
});
var toTodo = (row, ownerName) => ({
  id: row.id,
  meetingId: row.meeting_id,
  seq: row.seq,
  title: row.title,
  ownerParticipantId: row.owner_participant_id,
  ownerName,
  dueAt: row.due_at,
  confirmed: row.confirmed === 1,
  source: row.source,
  createdAt: row.created_at,
  updatedAt: row.updated_at
});
var toRun = (row, steps) => ({
  id: row.id,
  status: row.status,
  engine: row.engine,
  elapsedMs: row.elapsed_ms,
  startedAt: row.started_at,
  finishedAt: row.finished_at,
  steps: steps.map(toStep)
});
var toStep = (row) => ({
  stepId: row.step_id,
  title: row.title,
  status: row.status,
  progress: row.progress,
  elapsedMs: row.elapsed_ms,
  output: row.output,
  result: row.result,
  seq: row.seq
});
var meetingInputFromRow = (row) => ({
  title: row.title,
  titleConfirmed: row.title_confirmed === 1,
  location: row.location,
  meetingDate: row.meeting_date,
  startedAt: row.started_at,
  endedAt: row.ended_at,
  durationMs: row.duration_ms,
  status: row.status,
  transcriptSource: row.transcript_source,
  summary: row.summary,
  conclusion: row.conclusion,
  process: row.process,
  processedAt: row.processed_at,
  progressStep: row.progress_step
});
function readMeetingInput(body, fallback = {}) {
  const record = asRecord(body) ?? {};
  const text = (key, fallbackText) => key in record ? asString(record[key], "") : fallbackText;
  return {
    title: text("title", fallback.title ?? ""),
    titleConfirmed: "titleConfirmed" in record ? asBool(record.titleConfirmed) : fallback.titleConfirmed ?? false,
    location: text("location", fallback.location ?? ""),
    meetingDate: text("meetingDate", fallback.meetingDate ?? ""),
    startedAt: "startedAt" in record ? nullableText(record.startedAt) : fallback.startedAt ?? null,
    endedAt: "endedAt" in record ? nullableText(record.endedAt) : fallback.endedAt ?? null,
    durationMs: "durationMs" in record ? asInt(record.durationMs) : fallback.durationMs ?? 0,
    status: "status" in record ? pick(record.status, MEETING_STATUS, "draft") : fallback.status ?? "draft",
    transcriptSource: "transcriptSource" in record ? pick(record.transcriptSource, TRANSCRIPT_SOURCE, "none") : fallback.transcriptSource ?? "none",
    summary: text("summary", fallback.summary ?? ""),
    conclusion: text("conclusion", fallback.conclusion ?? ""),
    process: text("process", fallback.process ?? ""),
    processedAt: "processedAt" in record ? nullableText(record.processedAt) : fallback.processedAt ?? null,
    // 向导进度只往前走：面板没带这个字段、或带了一个不认识的值时，沿用库里的现值
    progressStep: "progressStep" in record ? pick(record.progressStep, PROGRESS_STEP, fallback.progressStep ?? "") : fallback.progressStep ?? ""
  };
}
function readParticipantInput(value) {
  const record = asRecord(value);
  if (!record) return null;
  const name = asString(record.name).trim();
  if (!name) return null;
  return {
    participantId: asString(record.participantId).trim() || null,
    name: name.slice(0, 60),
    title: asString(record.title).trim().slice(0, 60),
    email: asString(record.email).trim().slice(0, 120),
    role: pick(record.role, PARTICIPANT_ROLE, "\u53C2\u4E0E\u8005"),
    source: pick(record.source, PARTICIPANT_SOURCE, "\u9080\u8BF7"),
    confirmed: asBool(record.confirmed)
  };
}
function readTodoInput(value) {
  const record = asRecord(value);
  if (!record) return null;
  const title = asString(record.title).trim();
  if (!title) return null;
  return {
    title: title.slice(0, 300),
    ownerName: asString(record.ownerName).trim().slice(0, 60),
    // 预期时间是自然语言（「本周五」「10 月 9 日前」），只限长度，不改写法
    dueAt: asString(record.dueAt).trim().slice(0, 60),
    confirmed: asBool(record.confirmed),
    source: asString(record.source) === "manual" ? "manual" : "ai"
  };
}
function readSegmentInput(value) {
  const record = asRecord(value);
  if (!record) return null;
  const text = asString(record.text);
  if (!text) return null;
  return {
    id: asString(record.id).slice(0, 64),
    recordingId: asString(record.recordingId).trim() || null,
    startMs: Math.max(0, asInt(record.startMs, 0)),
    durationMs: Math.max(0, asInt(record.durationMs, 0)),
    speakerId: asString(record.speakerId).trim() || null,
    text,
    source: pick(record.source, TRANSCRIPT_SOURCE, "asr")
  };
}
function readStepInput(value) {
  const record = asRecord(value);
  if (!record) return null;
  const stepId = asString(record.stepId).trim();
  if (!stepId) return null;
  const rawProgress = record.progress;
  return {
    stepId: stepId.slice(0, 40),
    title: asString(record.title).slice(0, 80),
    status: pick(record.status, STEP_STATUS, "pending"),
    progress: typeof rawProgress === "number" && Number.isFinite(rawProgress) ? rawProgress : null,
    elapsedMs: Math.max(0, asInt(record.elapsedMs, 0)),
    output: asString(record.output).slice(0, 200),
    result: asString(record.result).slice(0, 500)
  };
}
function nullableText(value) {
  const text = asString(value).trim();
  return text || null;
}
var toMeetingSpeaker = (row) => ({
  id: row.id,
  label: row.label,
  displayName: row.display_name,
  participantId: row.participant_id,
  similarity: row.similarity,
  matchedBy: row.matched_by,
  model: row.model,
  dim: row.dim,
  hasEmbedding: Boolean(row.embedding && row.embedding.byteLength),
  segmentCount: row.segment_count,
  durationMs: row.duration_ms,
  createdAt: row.created_at,
  updatedAt: row.updated_at
});
var toVoiceprint = (row) => ({
  id: row.id,
  participantId: row.participant_id,
  name: row.name,
  model: row.model,
  dim: row.dim,
  samples: row.samples,
  sourceMeetingId: row.source_meeting_id,
  createdAt: row.created_at,
  updatedAt: row.updated_at
});
function readEmbedding(value) {
  if (!Array.isArray(value) || !value.length || value.length > MAX_EMBEDDING_DIM) return null;
  const vector = [];
  for (const item of value) {
    const num = typeof item === "number" ? item : Number(item);
    if (!Number.isFinite(num)) return null;
    vector.push(num);
  }
  return vector;
}
function readSpeakerInput(value) {
  const record = asRecord(value);
  if (!record) return null;
  const label = asString(record.label).trim();
  if (!label) return null;
  const rawSimilarity = record.similarity;
  return {
    id: asString(record.id).slice(0, 64),
    label: label.slice(0, 80),
    displayName: asString(record.displayName).trim().slice(0, 80),
    participantId: nullableText(record.participantId),
    similarity: typeof rawSimilarity === "number" && Number.isFinite(rawSimilarity) ? Math.max(-1, Math.min(1, rawSimilarity)) : null,
    matchedBy: record.matchedBy === void 0 ? null : pick(record.matchedBy, SPEAKER_MATCHED_BY, "none"),
    model: asString(record.model).trim().slice(0, 60),
    embedding: readEmbedding(record.embedding),
    segmentCount: Math.max(0, asInt(record.segmentCount, 0)),
    durationMs: Math.max(0, asInt(record.durationMs, 0))
  };
}

// service/capture.ts
var WAV_HEADER_BYTES = 44;
var HEADER_PATCH_MS = 4e3;
var LEVEL_SAMPLE_MS = 50;
var LEVEL_HISTORY_MAX = 60;
var GATE_RATIO = 1.5;
var GATE_MIN_LEVEL = 3;
var STDERR_TAIL_LINES = 4;
var session = null;
var audioRelativePath = (meetingId, recordingId) => ["data", "audio", meetingId, `${recordingId}.wav`].join("/");
var elapsed = (current) => {
  const live2 = current.state === "recording" ? Date.now() - current.startedAt : (current.pausedAt ?? Date.now()) - current.startedAt;
  return Math.max(0, live2 - current.pausedMs);
};
function captureState() {
  if (!session) {
    return {
      state: "idle",
      meetingId: null,
      recordingId: null,
      name: "",
      pcmBytes: 0,
      elapsedMs: 0,
      level: 0,
      levels: [],
      levelSeq: 0,
      silenceMs: 0,
      noiseFloor: 0,
      error: "",
      recorder: null
    };
  }
  return {
    state: session.state,
    meetingId: session.meetingId,
    recordingId: session.recordingId,
    name: session.name,
    pcmBytes: session.bytes,
    elapsedMs: elapsed(session),
    level: session.state === "recording" ? session.level : 0,
    // 暂停/结束时不再回放旧波形，界面立刻收敛成基线
    levels: session.state === "recording" ? [...session.levels] : [],
    levelSeq: session.levelSeq,
    silenceMs: Math.round(session.silenceMs),
    noiseFloor: session.levels.length ? Math.min(...session.levels) : 0,
    error: session.error,
    recorder: {
      id: session.backend.id,
      label: session.backend.label,
      bin: session.backend.bin,
      command: commandLine(session.backend),
      hint: session.backend.hint
    }
  };
}
function captureEnvironment(settings) {
  const resolved = resolveCapture(process.platform, settings.micRecorder, settings.micDevice);
  if (resolved.ok) {
    return {
      platform: process.platform,
      available: true,
      reason: "",
      hint: "",
      backend: {
        id: resolved.backend.id,
        label: resolved.backend.label,
        bin: resolved.backend.bin,
        command: commandLine(resolved.backend),
        hint: resolved.backend.hint
      },
      microphones: resolved.microphones,
      candidates: resolved.candidates
    };
  }
  return {
    platform: process.platform,
    available: false,
    reason: resolved.reason,
    hint: resolved.hint,
    backend: null,
    microphones: [],
    candidates: resolved.candidates
  };
}
function wavHeader(dataBytes) {
  const header = Buffer.alloc(WAV_HEADER_BYTES);
  const byteRate = PCM_SAMPLE_RATE * PCM_CHANNELS * 2;
  header.write("RIFF", 0, "ascii");
  header.writeUInt32LE(36 + dataBytes, 4);
  header.write("WAVE", 8, "ascii");
  header.write("fmt ", 12, "ascii");
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(PCM_CHANNELS, 22);
  header.writeUInt32LE(PCM_SAMPLE_RATE, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(PCM_CHANNELS * 2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36, "ascii");
  header.writeUInt32LE(dataBytes, 40);
  return header;
}
function patchWavHeader(current) {
  try {
    const fd = (0, import_node_fs3.openSync)(current.filePath, "r+");
    try {
      const riff = Buffer.alloc(4);
      riff.writeUInt32LE(36 + current.bytes, 0);
      (0, import_node_fs3.writeSync)(fd, riff, 0, 4, 4);
      const data = Buffer.alloc(4);
      data.writeUInt32LE(current.bytes, 0);
      (0, import_node_fs3.writeSync)(fd, data, 0, 4, 40);
    } finally {
      (0, import_node_fs3.closeSync)(fd);
    }
  } catch {
  }
}
function measureLevel(chunk) {
  const samples = Math.floor(chunk.length / 2);
  if (!samples) return 0;
  const step = Math.max(1, Math.floor(samples / 512));
  let sum = 0;
  let counted = 0;
  for (let index = 0; index < samples; index += step) {
    const sample = chunk.readInt16LE(index * 2) / 32768;
    sum += sample * sample;
    counted += 1;
  }
  if (!counted) return 0;
  const rms = Math.sqrt(sum / counted);
  return Math.min(100, Math.round(rms * 320));
}
function spawnRecorder(current) {
  const child = (0, import_node_child_process4.spawn)(current.backend.bin, [...current.backend.args], {
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true
  });
  current.child = child;
  child.stdout?.on("data", (chunk) => {
    appendPcm(current, chunk);
  });
  child.stderr?.on("data", (chunk) => {
    const lines = chunk.toString("utf8").split("\n").map((line) => line.trim()).filter(Boolean);
    current.stderr = [...current.stderr, ...lines].slice(-STDERR_TAIL_LINES * 3);
  });
  child.on("error", (error) => {
    failCapture(`\u65E0\u6CD5\u542F\u52A8\u5F55\u97F3\u7A0B\u5E8F ${current.backend.bin}\uFF1A${error.message}`);
  });
  child.on("exit", (code, signal) => {
    if (current.child === child) current.child = null;
    if (current.state !== "recording") return;
    const tail = current.stderr.slice(-STDERR_TAIL_LINES).join("\uFF1B");
    failCapture(`\u5F55\u97F3\u7A0B\u5E8F\u5DF2\u9000\u51FA\uFF08code=${code ?? "-"} signal=${signal ?? "-"}\uFF09${tail ? `\uFF1A${tail}` : ""}`);
  });
}
function gateThreshold(current) {
  if (!current.levels.length) return GATE_MIN_LEVEL;
  return Math.max(GATE_MIN_LEVEL, Math.min(...current.levels) * GATE_RATIO);
}
function chunkHasSpeech(current, level) {
  const threshold = gateThreshold(current);
  return level >= threshold || current.level >= threshold;
}
function appendPcm(current, chunk) {
  if (current.state !== "recording" || !chunk.length) return;
  try {
    (0, import_node_fs3.writeSync)(current.fd, chunk, 0, chunk.length);
  } catch (error) {
    failCapture(`\u5199\u5165\u5F55\u97F3\u6587\u4EF6\u5931\u8D25\uFF1A${error instanceof Error ? error.message : String(error)}`);
    return;
  }
  current.bytes += chunk.length;
  const level = measureLevel(chunk);
  const speech = chunkHasSpeech(current, level);
  if (!speech) current.silenceMs += chunk.length / PCM_BYTES_PER_SAMPLE / SAMPLES_PER_MS;
  current.onPcm?.(chunk, speech);
  current.level = Math.round(current.level * 0.55 + level * 0.45);
  const now = Date.now();
  if (now - current.levelAt >= LEVEL_SAMPLE_MS) {
    current.levelAt = now;
    current.levels.push(current.level);
    current.levelSeq += 1;
    if (current.levels.length > LEVEL_HISTORY_MAX) {
      current.levels.splice(0, current.levels.length - LEVEL_HISTORY_MAX);
    }
  }
  if (now - current.patchAt >= HEADER_PATCH_MS) {
    current.patchAt = now;
    patchWavHeader(current);
  }
}
function killRecorder(current) {
  const child = current.child;
  current.child = null;
  if (!child) return;
  try {
    child.stdout?.removeAllListeners();
    child.kill();
  } catch {
  }
}
function failCapture(reason) {
  const current = session;
  if (!current || current.state === "failed") return;
  current.state = "failed";
  current.error = reason;
  current.level = 0;
  current.pausedAt = Date.now();
  killRecorder(current);
  patchWavHeader(current);
  closeFd(current);
  process.stderr.write(`[meeting-service] \u91C7\u96C6\u5931\u8D25\uFF1A${reason}
`);
}
function closeFd(current) {
  try {
    (0, import_node_fs3.closeSync)(current.fd);
  } catch {
  }
}
function startCapture(ctx, input) {
  if (!ctx.db) throw new HttpError(503, "DB_UNAVAILABLE", ctx.sqliteReason ?? "\u672C\u5730\u6570\u636E\u5E93\u4E0D\u53EF\u7528");
  if (session) {
    if (session.state !== "failed") {
      throw HttpError.conflict(
        `\u5DF2\u6709\u4E00\u8DEF\u5F55\u97F3\u6B63\u5728\u8FDB\u884C\uFF08${session.name || session.recordingId}\uFF09\uFF0C\u8BF7\u5148\u7ED3\u675F\u5B83`,
        "CAPTURE_BUSY"
      );
    }
    finalizeFailed(ctx);
  }
  const meetingId = assertId(input.meetingId, "\u4F1A\u8BAE id");
  const recordingId = assertId(input.recordingId, "\u5F55\u97F3 id");
  const name = input.name.trim().slice(0, 200) || "\u4F1A\u8BAE\u5F55\u97F3";
  const resolved = resolveCapture(process.platform, ctx.settings.micRecorder, ctx.settings.micDevice);
  if (!resolved.ok) throw new HttpError(503, "RECORDER_MISSING", resolved.hint ? `${resolved.reason}\u3002${resolved.hint}` : resolved.reason);
  const relativePath = audioRelativePath(meetingId, recordingId);
  const filePath = assertInside(ctx.env.dataDir, (0, import_node_path2.join)(ctx.env.dataDir, relativePath));
  (0, import_node_fs3.mkdirSync)((0, import_node_path2.dirname)(filePath), { recursive: true });
  createRecording(ctx.db, meetingId, {
    id: recordingId,
    name,
    kind: "recorded",
    mimeType: "audio/wav",
    durationMs: 0,
    sizeBytes: 0
  });
  updateRecording(ctx.db, recordingId, { status: "pending", error: "" });
  (0, import_node_fs3.writeFileSync)(filePath, wavHeader(0));
  const fd = (0, import_node_fs3.openSync)(filePath, "a");
  const now = Date.now();
  session = {
    meetingId,
    recordingId,
    name,
    filePath,
    relativePath,
    fd,
    child: null,
    state: "recording",
    error: "",
    backend: resolved.backend,
    bytes: 0,
    level: 0,
    levels: [],
    levelSeq: 0,
    levelAt: now,
    silenceMs: 0,
    startedAt: now,
    pausedMs: 0,
    pausedAt: null,
    stderr: [],
    patchAt: now,
    onPcm: input.onPcm ?? null
  };
  spawnRecorder(session);
  return captureState();
}
function pauseCapture() {
  if (session && session.state === "recording") {
    killRecorder(session);
    session.state = "paused";
    session.pausedAt = Date.now();
    session.level = 0;
    patchWavHeader(session);
  }
  return captureState();
}
function resumeCapture() {
  if (session && session.state === "paused") {
    if (session.pausedAt !== null) {
      session.pausedMs += Date.now() - session.pausedAt;
      session.pausedAt = null;
    }
    session.state = "recording";
    session.patchAt = Date.now();
    spawnRecorder(session);
  }
  return captureState();
}
function stopCapture(ctx) {
  if (!session) return { capture: captureState(), recording: null };
  const current = session;
  if (current.state === "recording") {
    killRecorder(current);
    current.state = "paused";
    current.pausedAt = Date.now();
  }
  patchWavHeader(current);
  closeFd(current);
  const durationMs = Math.round(elapsed(current));
  const sizeBytes = current.bytes + WAV_HEADER_BYTES;
  const failed = current.state === "failed";
  const detail = finalize(ctx, current, failed ? "failed" : "ready");
  session = null;
  return { capture: captureState(), recording: detail };
}
function finalize(ctx, current, status2) {
  const sizeBytes = current.bytes + WAV_HEADER_BYTES;
  const durationMs = Math.round(elapsed(current));
  if (status2 === "failed") {
    try {
      (0, import_node_fs3.rmSync)(current.filePath, { force: true });
    } catch {
    }
  }
  if (!ctx.db) throw new HttpError(503, "DB_UNAVAILABLE", ctx.sqliteReason ?? "\u672C\u5730\u6570\u636E\u5E93\u4E0D\u53EF\u7528");
  updateRecording(ctx.db, current.recordingId, {
    filePath: status2 === "failed" ? null : current.relativePath,
    sizeBytes,
    durationMs,
    status: status2,
    error: status2 === "failed" ? current.error || "\u91C7\u96C6\u5931\u8D25" : ""
  });
  const row = getRecording(ctx.db, current.recordingId);
  return row ? toRecording(row) : null;
}
function finalizeFailed(ctx) {
  const current = session;
  if (!current) return;
  patchWavHeader(current);
  closeFd(current);
  try {
    finalize(ctx, current, "failed");
  } catch {
  }
  session = null;
}
function killCapture() {
  const current = session;
  if (!current) return;
  killRecorder(current);
  patchWavHeader(current);
  closeFd(current);
  session = null;
}
function readFileChunk(path, offset, length) {
  const fd = (0, import_node_fs3.openSync)(path, "r");
  try {
    const buffer = Buffer.alloc(length);
    const read = (0, import_node_fs3.readSync)(fd, buffer, 0, length, offset);
    return read === length ? buffer : buffer.subarray(0, read);
  } finally {
    (0, import_node_fs3.closeSync)(fd);
  }
}
function storedFileSize(path) {
  try {
    const info = (0, import_node_fs3.statSync)(path);
    return info.isFile() ? info.size : null;
  } catch {
    return null;
  }
}
function resolveStoredPath(env, relativePath) {
  return assertInside(env.dataDir, (0, import_node_path2.join)(env.dataDir, relativePath));
}

// service/schema.sql
var schema_default = "-- =============================================================================\r\n-- \u4F1A\u8BAE\u52A9\u624B \xB7 SQLite \u7ED3\u6784 v1\r\n--\r\n-- \u8BBE\u8BA1\u539F\u5219\uFF08\u5BF9\u5E94 .codebuddy/rules/05-data.md\uFF09\uFF1A\r\n--   1. \u7ED3\u6784\u5316\u4E1A\u52A1\u6570\u636E\u8FDB\u6570\u636E\u5E93\uFF0C\u97F3\u9891\u7B49\u5927\u578B\u6587\u4EF6\u8FDB\u6587\u4EF6\u7CFB\u7EDF\uFF1B\r\n--      \u6570\u636E\u5E93\u53EA\u4FDD\u5B58\u6587\u4EF6\u540D\u3001\u7C7B\u578B\u3001\u5927\u5C0F\u3001\u8DEF\u5F84\u3001\u521B\u5EFA\u65F6\u95F4\u4E0E\u5904\u7406\u72B6\u6001\u3002\r\n--   2. \u6570\u636E\u6A21\u578B\u4E0E\u754C\u9762\u89E3\u8026\uFF1A\u5B57\u6BB5\u662F\u4E1A\u52A1\u8BED\u4E49\uFF0C\u4E0D\u7167\u642C\u9875\u9762\u5BF9\u8C61\u3002\r\n--   3. \u5173\u7CFB\u660E\u786E\uFF1A\u4F1A\u8BAE 1\u2014N \u5230\u4F1A\u8BB0\u5F55 / \u5F55\u97F3 / \u9010\u5B57\u8BB0\u5F55 / \u8BAE\u9898 / \u5904\u7406\u8FD0\u884C\u3002\r\n--   4. \u4E0D\u91CD\u590D\u5B58\u50A8\uFF1A\u4EBA\u53EA\u5B58\u4E00\u4EFD\uFF08participants\uFF09\uFF0C\u4F1A\u8BAE\u4E0E\u4EBA\u7684\u5173\u7CFB\u5355\u72EC\u5B58\r\n--      \uFF08meeting_participants\uFF09\uFF0C\u89D2\u8272\u4E0E\u786E\u8BA4\u72B6\u6001\u5C5E\u4E8E\u5173\u7CFB\u800C\u975E\u4EBA\u3002\r\n--   5. \u67E5\u8BE2\u8DEF\u5F84\u90FD\u6709\u7D22\u5F15\uFF1A\u5386\u53F2\u5217\u8868\u3001\u9010\u5B57\u8BB0\u5F55\u6309\u5E8F\u3001\u5230\u4F1A\u540D\u5355\u6309\u5E8F\u3002\r\n--\r\n-- \u65F6\u95F4\u7EDF\u4E00\u4F7F\u7528 ISO8601 \u5B57\u7B26\u4E32\uFF08UTC\uFF09\uFF0C\u65F6\u957F/\u5927\u5C0F\u7528\u6574\u6570\u6BEB\u79D2\u4E0E\u5B57\u8282\u3002\r\n-- \u5E03\u5C14\u7528 0/1\uFF08SQLite \u6CA1\u6709\u5E03\u5C14\u7C7B\u578B\uFF09\u3002\r\n-- =============================================================================\r\n\r\n-- \u4F1A\u8BAE\uFF1A\u4E00\u573A\u4F1A\u7684\u5168\u90E8\u57FA\u672C\u4FE1\u606F\u4E0E AI \u7ED3\u8BBA\r\nCREATE TABLE IF NOT EXISTS meetings (\r\n  id                TEXT    PRIMARY KEY,              -- \u4F1A\u8BAE id\uFF08\u7531\u9762\u677F\u751F\u6210\uFF0C\u4FBF\u4E8E\u79BB\u7EBF\u5199\u5165\u540E\u91CD\u653E\uFF09\r\n  title             TEXT    NOT NULL DEFAULT '',\r\n  title_confirmed   INTEGER NOT NULL DEFAULT 0,       -- \u6807\u9898\u662F\u5426\u5DF2\u786E\u8BA4\uFF080/1\uFF09\r\n  location          TEXT    NOT NULL DEFAULT '',\r\n  meeting_date      TEXT    NOT NULL DEFAULT '',      -- \u5C55\u793A\u7528\u65E5\u671F\uFF0C\u5982\u300C9\u670827\u65E5\u300D\r\n  started_at        TEXT,                             -- \u9996\u6B21\u5F55\u97F3\u5F00\u59CB\u65F6\u95F4\r\n  ended_at          TEXT,                             -- \u6700\u540E\u4E00\u6B21\u5F55\u97F3\u7ED3\u675F\u65F6\u95F4\r\n  duration_ms       INTEGER NOT NULL DEFAULT 0,       -- \u5168\u90E8\u5F55\u97F3\u65F6\u957F\u5408\u8BA1\r\n  status            TEXT    NOT NULL DEFAULT 'draft', -- draft | processing | review | confirmed | archived\r\n  transcript_source TEXT    NOT NULL DEFAULT 'none',  -- none | asr | offline | demo\r\n  summary           TEXT    NOT NULL DEFAULT '',\r\n  conclusion        TEXT    NOT NULL DEFAULT '',\r\n  processed_at      TEXT,                             -- \u9010\u5B57\u8BB0\u5F55\u4EA7\u51FA\u65F6\u95F4\r\n  created_at        TEXT    NOT NULL,\r\n  updated_at        TEXT    NOT NULL\r\n);\r\n\r\n-- \u5386\u53F2\u4F1A\u8BAE\u5217\u8868\uFF1A\u6309\u4F1A\u8BAE\u65E5\u671F\u5012\u5E8F\u3001\u540C\u65E5\u6309\u521B\u5EFA\u65F6\u95F4\u5012\u5E8F\r\nCREATE INDEX IF NOT EXISTS idx_meetings_list ON meetings (meeting_date DESC, created_at DESC);\r\n\r\n-- \u4EBA\u5458\u76EE\u5F55\uFF1A\u540C\u540D\u89C6\u4E3A\u540C\u4E00\u4E2A\u4EBA\uFF0C\u8DE8\u4F1A\u8BAE\u590D\u7528\uFF0C\u907F\u514D\u540C\u4E00\u4EBA\u91CD\u590D\u5B58\u50A8\r\nCREATE TABLE IF NOT EXISTS participants (\r\n  id         TEXT PRIMARY KEY,\r\n  name       TEXT NOT NULL UNIQUE,\r\n  title      TEXT NOT NULL DEFAULT '',   -- \u804C\u4F4D/\u6240\u5C5E\r\n  email      TEXT NOT NULL DEFAULT '',\r\n  created_at TEXT NOT NULL,\r\n  updated_at TEXT NOT NULL\r\n);\r\n\r\n-- \u5230\u4F1A\u5173\u7CFB\uFF1A\u7B2C\u4E8C\u6B65\u300C\u786E\u8BA4\u53C2\u4E0E\u4EBA\u300D\u7684\u6570\u636E\uFF08\u89D2\u8272\u3001\u6765\u6E90\u3001\u662F\u5426\u786E\u8BA4\uFF09\r\nCREATE TABLE IF NOT EXISTS meeting_participants (\r\n  meeting_id     TEXT    NOT NULL REFERENCES meetings (id) ON DELETE CASCADE,\r\n  participant_id TEXT    NOT NULL REFERENCES participants (id) ON DELETE CASCADE,\r\n  role           TEXT    NOT NULL DEFAULT '\u53C2\u4E0E\u8005', -- \u4E3B\u6301\u4EBA | \u8BB0\u5F55\u5458 | \u53C2\u4E0E\u8005 | \u5BA2\u6237\r\n  source         TEXT    NOT NULL DEFAULT '\u9080\u8BF7',   -- \u9080\u8BF7 | \u5F55\u97F3\u8BC6\u522B | \u624B\u52A8\u6DFB\u52A0\r\n  confirmed      INTEGER NOT NULL DEFAULT 0,\r\n  seq            INTEGER NOT NULL DEFAULT 0,        -- \u540D\u5355\u5C55\u793A\u987A\u5E8F\r\n  created_at     TEXT    NOT NULL,\r\n  updated_at     TEXT    NOT NULL,\r\n  PRIMARY KEY (meeting_id, participant_id)\r\n);\r\n\r\nCREATE INDEX IF NOT EXISTS idx_meeting_participants ON meeting_participants (meeting_id, seq);\r\n\r\n-- \u5F55\u97F3\u6587\u4EF6\uFF1A\u97F3\u9891\u672C\u4F53\u5728\u6587\u4EF6\u7CFB\u7EDF\uFF0C\u8FD9\u91CC\u53EA\u4FDD\u5B58\u5143\u6570\u636E\u4E0E\u5F15\u7528\r\nCREATE TABLE IF NOT EXISTS recordings (\r\n  id          TEXT    PRIMARY KEY,\r\n  meeting_id  TEXT    NOT NULL REFERENCES meetings (id) ON DELETE CASCADE,\r\n  name        TEXT    NOT NULL,\r\n  kind        TEXT    NOT NULL,                 -- recorded\uFF08\u73B0\u573A\u5F55\u97F3\uFF09| uploaded\uFF08\u4E0A\u4F20\u97F3\u9891\uFF09\r\n  mime_type   TEXT    NOT NULL DEFAULT 'audio/webm',\r\n  size_bytes  INTEGER NOT NULL DEFAULT 0,       -- \u771F\u5B9E\u6587\u4EF6\u5B57\u8282\u6570\r\n  duration_ms INTEGER NOT NULL DEFAULT 0,\r\n  file_path   TEXT,                             -- \u76F8\u5BF9\u6570\u636E\u76EE\u5F55\u7684\u8DEF\u5F84\uFF1B\u4E0A\u4F20\u672A\u5B8C\u6210\u65F6\u4E3A NULL\r\n  status      TEXT    NOT NULL DEFAULT 'pending', -- pending | uploading | ready | failed\r\n  error       TEXT    NOT NULL DEFAULT '',      -- \u5931\u8D25\u539F\u56E0\uFF08\u542B\u6587\u4EF6\u7F3A\u5931/\u635F\u574F\uFF09\r\n  seq         INTEGER NOT NULL DEFAULT 0,\r\n  created_at  TEXT    NOT NULL,\r\n  updated_at  TEXT    NOT NULL\r\n);\r\n\r\nCREATE INDEX IF NOT EXISTS idx_recordings_meeting ON recordings (meeting_id, seq);\r\n\r\n-- \u9010\u5B57\u8BB0\u5F55\uFF1A\u6309\u6BB5\u843D\u4FDD\u5B58\uFF0C\u4FDD\u7559\u771F\u5B9E\u65F6\u95F4\u8F74\uFF0C\u4F9B\u7B2C 3/4 \u6B65\u4F7F\u7528\r\nCREATE TABLE IF NOT EXISTS transcript_segments (\r\n  id           TEXT    PRIMARY KEY,\r\n  meeting_id   TEXT    NOT NULL REFERENCES meetings (id) ON DELETE CASCADE,\r\n  recording_id TEXT    REFERENCES recordings (id) ON DELETE SET NULL,\r\n  seq          INTEGER NOT NULL,                -- \u4F1A\u8BAE\u5185\u987A\u5E8F\r\n  start_ms     INTEGER NOT NULL DEFAULT 0,      -- \u97F3\u9891\u5185\u8D77\u59CB\u4F4D\u7F6E\r\n  duration_ms  INTEGER NOT NULL DEFAULT 0,\r\n  speaker_id   TEXT    REFERENCES participants (id) ON DELETE SET NULL,\r\n  text         TEXT    NOT NULL,\r\n  source       TEXT    NOT NULL DEFAULT 'asr',  -- asr | offline | demo\r\n  created_at   TEXT    NOT NULL\r\n);\r\n\r\nCREATE INDEX IF NOT EXISTS idx_segments_meeting ON transcript_segments (meeting_id, seq);\r\n\r\n-- \u8BAE\u9898\u4E0E\u5F85\u529E\uFF1A\u7531 AI \u63D0\u53D6\u6216\u4EBA\u5DE5\u6DFB\u52A0\uFF0C\u8D1F\u8D23\u4EBA\u6307\u5411\u4EBA\u5458\u76EE\u5F55\r\nCREATE TABLE IF NOT EXISTS topics (\r\n  id                   TEXT    PRIMARY KEY,\r\n  meeting_id           TEXT    NOT NULL REFERENCES meetings (id) ON DELETE CASCADE,\r\n  seq                  INTEGER NOT NULL DEFAULT 0,\r\n  title                TEXT    NOT NULL,\r\n  owner_participant_id TEXT    REFERENCES participants (id) ON DELETE SET NULL,\r\n  minutes              INTEGER NOT NULL DEFAULT 0,\r\n  confirmed            INTEGER NOT NULL DEFAULT 0,\r\n  source               TEXT    NOT NULL DEFAULT 'ai', -- ai | manual\r\n  created_at           TEXT    NOT NULL,\r\n  updated_at           TEXT    NOT NULL\r\n);\r\n\r\nCREATE INDEX IF NOT EXISTS idx_topics_meeting ON topics (meeting_id, seq);\r\n\r\n-- AI \u9884\u5904\u7406\u8FD0\u884C\uFF1A\u6BCF\u6B21\u5904\u7406\u7684\u6574\u4F53\u7ED3\u679C\uFF08\u91CD\u8DD1\u4F1A\u65B0\u589E\u4E00\u6B21\u8FD0\u884C\uFF0C\u5386\u53F2\u53EF\u8FFD\u6EAF\uFF09\r\nCREATE TABLE IF NOT EXISTS processing_runs (\r\n  id          TEXT    PRIMARY KEY,\r\n  meeting_id  TEXT    NOT NULL REFERENCES meetings (id) ON DELETE CASCADE,\r\n  status      TEXT    NOT NULL DEFAULT 'running', -- running | done | failed\r\n  engine      TEXT    NOT NULL DEFAULT '',        -- \u8BC6\u522B\u670D\u52A1 / \u7EAA\u8981\u6A21\u578B\u6807\u8BC6\r\n  elapsed_ms  INTEGER NOT NULL DEFAULT 0,\r\n  started_at  TEXT    NOT NULL,\r\n  finished_at TEXT\r\n);\r\n\r\nCREATE INDEX IF NOT EXISTS idx_runs_meeting ON processing_runs (meeting_id, started_at DESC);\r\n\r\n-- AI \u9884\u5904\u7406\u6B65\u9AA4\uFF1A\u6BCF\u4E00\u6B65\u7684\u771F\u5B9E\u72B6\u6001\u3001\u8FDB\u5EA6\u3001\u8017\u65F6\u4E0E\u7ED3\u8BBA\uFF08\u754C\u9762\u8FDB\u5EA6\u5373\u6765\u81EA\u8FD9\u91CC\uFF09\r\nCREATE TABLE IF NOT EXISTS processing_steps (\r\n  id         TEXT    PRIMARY KEY,\r\n  run_id     TEXT    NOT NULL REFERENCES processing_runs (id) ON DELETE CASCADE,\r\n  step_id    TEXT    NOT NULL,                 -- collect | decode | vad | asr | ...\r\n  title      TEXT    NOT NULL,\r\n  status     TEXT    NOT NULL,                 -- pending | running | done | skipped | failed\r\n  progress   REAL,                             -- 0~1\uFF1B\u65E0\u6CD5\u91CF\u5316\u7684\u6B65\u9AA4\u4E3A NULL\r\n  elapsed_ms INTEGER NOT NULL DEFAULT 0,\r\n  output     TEXT    NOT NULL DEFAULT '',\r\n  result     TEXT    NOT NULL DEFAULT '',\r\n  seq        INTEGER NOT NULL DEFAULT 0,\r\n  updated_at TEXT    NOT NULL\r\n);\r\n\r\nCREATE INDEX IF NOT EXISTS idx_steps_run ON processing_steps (run_id, seq);\r\n";

// service/schema-v2.sql
var schema_v2_default = "-- =============================================================================\r\n-- \u4F1A\u8BAE\u52A9\u624B \xB7 SQLite \u7ED3\u6784 v2\uFF1A\u53D1\u8A00\u4EBA\u8BC6\u522B\u4E0E\u58F0\u7EB9\u5E93\r\n--\r\n-- \u65B0\u589E\u4E24\u5F20\u8868\uFF0C\u6CBF\u7528 v1 \u7684\u8BBE\u8BA1\u539F\u5219\uFF08\u4EBA\u53EA\u5B58\u4E00\u4EFD\u3001\u5173\u7CFB\u5355\u72EC\u5B58\u3001\u53EA\u5B58\u7ED3\u6784\u5316\u6570\u636E\uFF09\uFF1A\r\n--   1. meeting_speakers   \u2014\u2014 \u67D0\u573A\u4F1A\u8BAE\u91CC\u8BC6\u522B\u51FA\u7684\u53D1\u8A00\u4EBA\u805A\u7C7B\uFF08\u542B\u58F0\u7EB9\u5411\u91CF\uFF09\uFF0C\r\n--      \u4F9B\u7B2C\u4E8C\u6B65\u300C\u786E\u8BA4\u53C2\u4E0E\u4EBA\u300D\u5C55\u793A\u4E0E\u4EBA\u5DE5\u6539\u6D3E\uFF1B\u5411\u91CF\u7559\u5728\u4F1A\u8BAE\u4FA7\uFF0C\u4FBF\u4E8E\u4E8B\u540E\u590D\u6838\r\n--      \u4E0E\u300C\u628A\u8FD9\u6BB5\u58F0\u97F3\u5F55\u8FDB\u58F0\u7EB9\u5E93\u300D\u3002\r\n--   2. speaker_voiceprints \u2014\u2014 \u8DE8\u4F1A\u8BAE\u590D\u7528\u7684\u58F0\u7EB9\u5E93\uFF0C\u6309\u4EBA\u5458\u76EE\u5F55\uFF08participants\uFF09\r\n--      \u5F52\u6863\uFF1A\u540C\u4E00\u4E2A\u4EBA\u5728\u4E0D\u540C\u4F1A\u8BAE\u4E0A\u8BC6\u522B\u51FA\u7684\u58F0\u7EB9\u53D6\u5E73\u5747\uFF0C\u8D8A\u7528\u8D8A\u51C6\u3002\r\n--\r\n-- \u58F0\u7EB9\u5411\u91CF\u4EE5 Float32 \u5C0F\u7AEF\u5B57\u8282\u4FDD\u5B58\uFF08BLOB\uFF09\uFF0C\u7EF4\u5EA6\u8BB0\u5728 dim \u91CC\uFF1B\u6BD4\u8F83\u524D\u7EDF\u4E00\u5355\u4F4D\u5316\u3002\r\n-- =============================================================================\r\n\r\n-- \u4F1A\u8BAE\u5185\u7684\u53D1\u8A00\u4EBA\uFF1A\u4E00\u6B21\u8BC6\u522B\uFF08diarization\uFF09\u4EA7\u751F\u82E5\u5E72\u805A\u7C7B\uFF0C\u6BCF\u4E2A\u805A\u7C7B\u4E00\u884C\r\nCREATE TABLE IF NOT EXISTS meeting_speakers (\r\n  id             TEXT PRIMARY KEY,\r\n  meeting_id     TEXT NOT NULL REFERENCES meetings (id) ON DELETE CASCADE,\r\n  label          TEXT NOT NULL,                 -- \u8BC6\u522B\u670D\u52A1\u7ED9\u51FA\u7684\u805A\u7C7B\u6807\u7B7E\uFF0C\u5982 SPEAKER_00\r\n  display_name   TEXT NOT NULL DEFAULT '',      -- \u754C\u9762\u5C55\u793A\u540D\uFF1A\u5339\u914D\u5230\u7684\u59D3\u540D\u6216\u300C\u53D1\u8A00\u4EBA 1\u300D\r\n  participant_id TEXT REFERENCES participants (id) ON DELETE SET NULL,\r\n  similarity     REAL,                          -- \u4E0E\u58F0\u7EB9\u5E93\u6700\u4F73\u5339\u914D\u7684\u4F59\u5F26\u76F8\u4F3C\u5EA6\uFF1B\u65E0\u5339\u914D\u4E3A NULL\r\n  matched_by     TEXT NOT NULL DEFAULT 'none',  -- auto\uFF08\u58F0\u7EB9\u81EA\u52A8\u5339\u914D\uFF09| manual\uFF08\u4EBA\u5DE5\u6307\u5B9A\uFF09| none\r\n  model          TEXT NOT NULL DEFAULT '',      -- \u58F0\u7EB9\u6A21\u578B\u6807\u8BC6\uFF08\u5411\u91CF\u5316\u670D\u52A1\u7ED9\u51FA\u7684\u6A21\u578B\u540D\uFF09\r\n  dim            INTEGER NOT NULL DEFAULT 0,    -- \u5411\u91CF\u7EF4\u5EA6\r\n  embedding      BLOB,                          -- Float32 \u5C0F\u7AEF\uFF1B\u672A\u63D0\u4F9B\u58F0\u7EB9\u65F6\u4E3A NULL\r\n  segment_count  INTEGER NOT NULL DEFAULT 0,    -- \u8BE5\u53D1\u8A00\u4EBA\u5360\u7528\u7684\u9010\u5B57\u8BB0\u5F55\u6BB5\u6570\r\n  duration_ms    INTEGER NOT NULL DEFAULT 0,    -- \u8BE5\u53D1\u8A00\u4EBA\u7D2F\u8BA1\u8BF4\u8BDD\u65F6\u957F\r\n  created_at     TEXT NOT NULL,\r\n  updated_at     TEXT NOT NULL\r\n);\r\n\r\n-- \u4E00\u573A\u4F1A\u8BAE\u91CC\u6309\u6807\u7B7E\u552F\u4E00\uFF1B\u91CD\u590D\u5199\u5165\u6309\u6807\u7B7E\u66F4\u65B0\uFF08\u91CD\u8DD1\u8BC6\u522B\u4E0D\u4F1A\u5806\u91CD\u590D\u884C\uFF09\r\nCREATE UNIQUE INDEX IF NOT EXISTS idx_meeting_speakers_label ON meeting_speakers (meeting_id, label);\r\n\r\n-- \u53D1\u8A00\u4EBA\u7684\u9010\u5B57\u8BB0\u5F55\u6309 speaker_id \u53CD\u67E5\uFF1A\u786E\u8BA4\u9875\u4E0E\u5BFC\u51FA\u90FD\u8D70\u8FD9\u6761\u8DEF\u5F84\r\nCREATE INDEX IF NOT EXISTS idx_segments_speaker ON transcript_segments (meeting_id, speaker_id);\r\n\r\n-- \u58F0\u7EB9\u5E93\uFF1A\u4E00\u4E2A\u4EBA\u5728\u4E00\u4E2A\u6A21\u578B\u4E0B\u4E00\u4EFD\u5E73\u5747\u58F0\u7EB9\r\nCREATE TABLE IF NOT EXISTS speaker_voiceprints (\r\n  id                TEXT PRIMARY KEY,\r\n  participant_id    TEXT REFERENCES participants (id) ON DELETE CASCADE,\r\n  name              TEXT NOT NULL DEFAULT '',   -- \u5197\u4F59\u59D3\u540D\uFF1A\u4EBA\u5458\u88AB\u5220\u9664\u540E\u4ECD\u80FD\u663E\u793A\u8FD9\u4EFD\u58F0\u7EB9\u5C5E\u4E8E\u8C01\r\n  model             TEXT NOT NULL,              -- \u58F0\u7EB9\u6A21\u578B\u6807\u8BC6\uFF08\u5411\u91CF\u5316\u670D\u52A1\u7ED9\u51FA\u7684\u6A21\u578B\u540D\uFF09\r\n  dim               INTEGER NOT NULL,           -- \u5411\u91CF\u7EF4\u5EA6\r\n  embedding         BLOB NOT NULL,              -- Float32 \u5C0F\u7AEF\uFF0C\u5DF2\u5355\u4F4D\u5316\r\n  samples           INTEGER NOT NULL DEFAULT 1, -- \u7D2F\u8BA1\u5B66\u4E60\u5230\u7684\u6837\u672C\u6570\uFF08\u591A\u4F1A\u8BAE\u53D6\u5E73\u5747\uFF09\r\n  source_meeting_id TEXT,                       -- \u6700\u8FD1\u4E00\u6B21\u5B66\u4E60\u6765\u81EA\u54EA\u573A\u4F1A\u8BAE\r\n  created_at        TEXT NOT NULL,\r\n  updated_at        TEXT NOT NULL\r\n);\r\n\r\n-- \u540C\u4E00\u4EBA + \u540C\u4E00\u6A21\u578B\u53EA\u4FDD\u7559\u4E00\u4EFD\uFF08participant_id \u4E3A\u7A7A\u7684\u884C\u4E0D\u53D7\u7EA6\u675F\uFF09\r\nCREATE UNIQUE INDEX IF NOT EXISTS idx_voiceprints_person ON speaker_voiceprints (participant_id, model);\r\n";

// service/schema-v3.sql
var schema_v3_default = "-- =============================================================================\r\n-- \u4F1A\u8BAE\u52A9\u624B \xB7 SQLite \u7ED3\u6784 v3\uFF1A\u4F1A\u8BAE\u8FC7\u7A0B\u4E0E\u5F85\u529E\u4E8B\u9879\r\n--\r\n-- \u4E24\u5904\u8C03\u6574\uFF0C\u6CBF\u7528 v1 \u7684\u8BBE\u8BA1\u539F\u5219\uFF08\u5B57\u6BB5\u662F\u4E1A\u52A1\u8BED\u4E49\u3001\u5173\u7CFB\u660E\u786E\u3001\u5FC5\u8981\u7D22\u5F15\uFF09\uFF1A\r\n--\r\n--   1. meetings.process \u2014\u2014 AI \u5F52\u7EB3\u7684\u300C\u4F1A\u8BAE\u8FC7\u7A0B\u300D\u6B63\u6587\uFF0C\u4E0E\u6458\u8981\u3001\u5173\u952E\u7ED3\u8BBA\u5E76\u5217\uFF0C\r\n--      \u662F\u300C\u786E\u8BA4\u4F1A\u8BAE\u5185\u5BB9\u300D\u91CC\u53EF\u4EE5\u4EBA\u5DE5\u6821\u5BF9\u7684\u4E00\u7B49\u5B57\u6BB5\u3002\r\n--   2. topics \u2192 todos   \u2014\u2014 \u300C\u8BAE\u9898\u6E05\u5355\u300D\u6539\u4E3A\u300C\u5F85\u529E\u4E8B\u9879\u300D\uFF1A\u4F1A\u4E0A\u9700\u8981\u540E\u7EED\u5904\u7406\u7684\u4E8B\u9879\uFF0C\r\n--      \u8BB0\u4E8B\u9879\u5185\u5BB9\u3001\u5F85\u529E\u4EBA\u4E0E\u9884\u671F\u65F6\u95F4\u3002\u539F\u6765\u7684 minutes\uFF08\u9884\u8BA1\u65F6\u957F\uFF0C\u6574\u6570\uFF09\u5728\u65B0\u7684\r\n--      \u8BED\u4E49\u4E0B\u4E0D\u518D\u6210\u7ACB\uFF0C\u6539\u4E3A due_at\uFF08\u9884\u671F\u5B8C\u6210\u65F6\u95F4\uFF0C\u6587\u672C\uFF0C\u5982\u300C\u672C\u5468\u4E94\u300D\u300C10 \u6708 9 \u65E5\u524D\u300D\uFF09\u2014\u2014\r\n--      \u9884\u671F\u65F6\u95F4\u591A\u4E3A\u53E3\u8BED\u8868\u8FF0\uFF0C\u5B58\u6587\u672C\u624D\u80FD\u539F\u6837\u4FDD\u7559\u6A21\u578B\u4E0E\u4EBA\u5DE5\u7684\u5199\u6CD5\u3002\r\n--\r\n-- \u5386\u53F2\u6570\u636E\u6574\u4F53\u8FC1\u79FB\uFF1A\u5DF2\u6709\u7684\u8BAE\u9898\u6309\u5F85\u529E\u4FDD\u7559\uFF0C\u9884\u671F\u65F6\u95F4\u7559\u7A7A\uFF08\u7B49\u4EBA\u5DE5\u8865\u5145\u6216\u91CD\u65B0\u62BD\u53D6\uFF09\u3002\r\n-- =============================================================================\r\n\r\nALTER TABLE meetings ADD COLUMN process TEXT NOT NULL DEFAULT '';\r\n\r\nCREATE TABLE IF NOT EXISTS todos (\r\n  id                   TEXT PRIMARY KEY,\r\n  meeting_id           TEXT NOT NULL REFERENCES meetings (id) ON DELETE CASCADE,\r\n  seq                  INTEGER NOT NULL DEFAULT 0,\r\n  title                TEXT NOT NULL,\r\n  owner_participant_id TEXT REFERENCES participants (id) ON DELETE SET NULL,\r\n  due_at               TEXT NOT NULL DEFAULT '',   -- \u9884\u671F\u65F6\u95F4\uFF0C\u539F\u6837\u4FDD\u7559\u81EA\u7136\u8BED\u8A00\u8868\u8FF0\r\n  confirmed            INTEGER NOT NULL DEFAULT 0,\r\n  source               TEXT NOT NULL DEFAULT 'ai', -- ai | manual\r\n  created_at           TEXT NOT NULL,\r\n  updated_at           TEXT NOT NULL\r\n);\r\n\r\nCREATE INDEX IF NOT EXISTS idx_todos_meeting ON todos (meeting_id, seq);\r\n\r\nINSERT INTO todos (id, meeting_id, seq, title, owner_participant_id, due_at, confirmed, source, created_at, updated_at)\r\nSELECT id, meeting_id, seq, title, owner_participant_id, '', confirmed, source, created_at, updated_at\r\n  FROM topics;\r\n\r\nDROP TABLE topics;\r\n";

// service/schema-v4.sql
var schema_v4_default = "-- =============================================================================\r\n-- \u4F1A\u8BAE\u52A9\u624B \xB7 SQLite \u7ED3\u6784 v4\uFF1A\u5411\u5BFC\u8FDB\u5EA6\r\n--\r\n-- meetings.progress_step \u8BB0\u4E0B\u7528\u6237\u70B9\u8FC7\u300C\u4E0B\u4E00\u6B65\u300D\u7684\u6700\u540E\u4E00\u4E2A\u4EBA\u5DE5\u786E\u8BA4\u6B65\u9AA4\r\n-- \uFF08record / people / content / files\uFF1B\u4E00\u6B21\u90FD\u6CA1\u70B9\u8FC7\u65F6\u4E3A\u7A7A\uFF09\u3002\r\n--\r\n-- \u4E3A\u4EC0\u4E48\u9700\u8981\u5B83\uFF1A\u4EBA\u5DE5\u6B65\u9AA4\u53EA\u6709\u7528\u6237\u70B9\u8FC7\u300C\u4E0B\u4E00\u6B65\u300D\u624D\u7B97\u8D70\u8FC7\u53BB\u3002\u5149\u770B\u4F1A\u8BAE\u8D44\u6599\u4E0D\u80FD\u8BF4\u660E\r\n-- \u8FD9\u4E00\u6B65\u505A\u5B8C\u4E86\u2014\u2014\u540D\u5355\u90FD\u786E\u8BA4\u597D\u4E86\u3001\u5F85\u529E\u4E5F\u90FD\u52FE\u4E86\uFF0C\u7528\u6237\u53EF\u80FD\u8FD8\u505C\u5728\u90A3\u4E00\u9875\u4E0A\u590D\u6838\u3002\r\n-- \u4ECE\u300C\u4F1A\u8BAE\u5217\u8868\u300D\u6253\u5F00\u4E00\u573A\u4F1A\u8BAE\u65F6\u8981\u6309\u5B83\u51B3\u5B9A\u505C\u5728\u54EA\u4E00\u6B65\uFF0C\u65E2\u4E0D\u8DF3\u8FC7\u7528\u6237\u8FD8\u6CA1\u786E\u8BA4\u7684\u4E00\u6B65\uFF0C\r\n-- \u4E5F\u4E0D\u4F1A\u628A\u5DF2\u7ECF\u5904\u7406\u8FC7\u7684\u540E\u53F0\u6B65\u9AA4\u91CD\u8DD1\u4E00\u904D\u3002\r\n-- =============================================================================\r\n\r\nALTER TABLE meetings ADD COLUMN progress_step TEXT NOT NULL DEFAULT '';\r\n";

// service/migrations.ts
var MIGRATIONS = [
  { version: 1, name: "initial-schema", sql: schema_default },
  { version: 2, name: "speakers-and-voiceprints", sql: schema_v2_default },
  { version: 3, name: "meeting-process-and-todos", sql: schema_v3_default },
  { version: 4, name: "meeting-progress-step", sql: schema_v4_default }
];

// service/db.ts
function openDatabase(module2, path) {
  const raw = new module2.DatabaseSync(path);
  raw.exec("PRAGMA journal_mode = WAL");
  raw.exec("PRAGMA foreign_keys = ON");
  raw.exec("PRAGMA busy_timeout = 5000");
  const cache3 = /* @__PURE__ */ new Map();
  const statement = (sql) => {
    const existing = cache3.get(sql);
    if (existing) return existing;
    const prepared = raw.prepare(sql);
    cache3.set(sql, prepared);
    return prepared;
  };
  const database = {
    exec: (sql) => {
      raw.exec(sql);
    },
    // 行结构由本服务的读写语句保证，这里从 unknown 收敛到调用方声明的行类型。
    all: (sql, params = []) => statement(sql).all(...params),
    get: (sql, params = []) => statement(sql).get(...params),
    run: (sql, params = []) => {
      statement(sql).run(...params);
    },
    transaction: (fn) => {
      raw.exec("BEGIN");
      try {
        const value = fn();
        raw.exec("COMMIT");
        return value;
      } catch (error) {
        try {
          raw.exec("ROLLBACK");
        } catch {
        }
        throw error;
      }
    },
    info: () => ({
      version: String((database.get("SELECT sqlite_version() AS v") ?? { v: "unknown" }).v),
      path
    }),
    close: () => {
      cache3.clear();
      raw.close();
    }
  };
  migrate(database);
  return database;
}
function migrate(database) {
  database.exec(
    `CREATE TABLE IF NOT EXISTS schema_migrations (
       version    INTEGER PRIMARY KEY,
       name       TEXT NOT NULL,
       applied_at TEXT NOT NULL
     )`
  );
  const applied = new Set(
    database.all("SELECT version FROM schema_migrations").map((row) => row.version)
  );
  for (const migration of MIGRATIONS) {
    if (applied.has(migration.version)) continue;
    database.transaction(() => {
      database.exec(migration.sql);
      database.run("INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)", [
        migration.version,
        migration.name,
        nowIso()
      ]);
    });
  }
}

// service/exports.ts
var import_node_crypto3 = require("node:crypto");
var import_node_fs5 = require("node:fs");
var import_node_path4 = require("node:path");

// service/pic.ts
var import_node_fs4 = require("node:fs");
var import_node_path3 = require("node:path");
var WORKSPACE_ROOT = (0, import_node_path3.resolve)(PACKAGE_ROOT, "..", "..");
var INBOX_SEGMENTS = ["inbox", "conversations"];
function looksLikePicRepo(dir) {
  return (0, import_node_fs4.existsSync)((0, import_node_path3.join)(dir, "system", "schema", "rules.json")) || (0, import_node_fs4.existsSync)((0, import_node_path3.join)(dir, "inbox"));
}
function resolveTarget(config) {
  const configured = config.repoDir.trim();
  const origin = configured ? "configured" : "default";
  const repoDir = configured ? (0, import_node_path3.isAbsolute)(configured) ? (0, import_node_path3.resolve)(configured) : (0, import_node_path3.resolve)(WORKSPACE_ROOT, configured) : (0, import_node_path3.join)(WORKSPACE_ROOT, "pic");
  const inboxDir = (0, import_node_path3.join)(repoDir, ...INBOX_SEGMENTS);
  const unavailable = (reason) => ({ repoDir, inboxDir, ready: false, reason, origin });
  if ((0, import_node_path3.resolve)(repoDir) === PACKAGE_ROOT) {
    return unavailable("PIC \u76EE\u5F55\u4E0D\u80FD\u662F\u6269\u5C55\u81EA\u5DF1\u7684\u76EE\u5F55\uFF0C\u8BF7\u586B\u5199 PIC \u6240\u5728\u7684\u4F4D\u7F6E");
  }
  if (!(0, import_node_fs4.existsSync)(repoDir)) {
    return unavailable(
      origin === "default" ? `\u627E\u4E0D\u5230 PIC \u76EE\u5F55\uFF08${repoDir}\uFF09\uFF1A\u53EF\u5728\u300C\u540E\u53F0\u7BA1\u7406 \u2192 \u670D\u52A1\u4E0E\u6570\u636E\u5E93\u300D\u91CC\u6307\u5B9A\u5B83\u7684\u4F4D\u7F6E` : `\u627E\u4E0D\u5230 PIC \u76EE\u5F55\uFF1A${repoDir}`
    );
  }
  if (!looksLikePicRepo(repoDir)) {
    return unavailable(`${repoDir} \u770B\u8D77\u6765\u4E0D\u662F PIC \u76EE\u5F55\uFF08\u6CA1\u6709 inbox/ \u6216 system/schema/rules.json\uFF09`);
  }
  return { repoDir, inboxDir, ready: true, reason: "", origin };
}
function safeInboxName(raw) {
  const cleaned = raw.replace(/[\\/:*?"<>|]/g, "-").replace(/[\u0000-\u001f\u007f]/g, "").replace(/\s+/g, " ").trim().replace(/^\.+/, "");
  const base = cleaned.replace(/\.md$/i, "").trim().slice(0, 120) || "\u4F1A\u8BAE\u8BB0\u5F55";
  return `${base}.md`;
}
function sameBytes(path, bytes) {
  try {
    if ((0, import_node_fs4.statSync)(path).size !== bytes.length) return false;
    return (0, import_node_fs4.readFileSync)(path).equals(bytes);
  } catch {
    return false;
  }
}
function removeOlderCopies(dir, keep, meetingId) {
  if (!meetingId) return;
  const suffix = `-${meetingId}.md`;
  for (const entry of (0, import_node_fs4.readdirSync)(dir)) {
    if (entry === keep || !entry.endsWith(suffix)) continue;
    removeFileQuietly((0, import_node_path3.join)(dir, entry));
  }
}
function writeConversation(target, name, bytes, meetingId) {
  if (!target.ready) throw new Error(target.reason);
  (0, import_node_fs4.mkdirSync)(target.inboxDir, { recursive: true });
  const path = (0, import_node_path3.join)(target.inboxDir, safeInboxName(name));
  const file = (0, import_node_path3.basename)(path);
  if ((0, import_node_fs4.existsSync)(path) && sameBytes(path, bytes)) {
    removeOlderCopies(target.inboxDir, file, meetingId);
    return { name: file, path, written: false, bytes: bytes.length };
  }
  const tmp = (0, import_node_path3.join)(target.inboxDir, `${file}.tmp`);
  try {
    (0, import_node_fs4.writeFileSync)(tmp, bytes);
    (0, import_node_fs4.renameSync)(tmp, path);
  } catch (error) {
    removeFileQuietly(tmp);
    throw error;
  }
  removeOlderCopies(target.inboxDir, file, meetingId);
  return { name: file, path, written: true, bytes: bytes.length };
}
var lastDelivery = null;
var rememberDelivery = (record) => lastDelivery = record;
var lastPicDelivery = () => lastDelivery;
var picStatus = (ctx) => ({
  autoDeliver: ctx.settings.pic.autoDeliver,
  repoDir: ctx.settings.pic.repoDir,
  resolved: resolveTarget(ctx.settings.pic),
  last: lastPicDelivery()
});

// service/exports.ts
var MAX_CHUNK_BYTES = 4e4;
var TTL_MS = 10 * 60 * 1e3;
var tickets = /* @__PURE__ */ new Map();
var uploads = /* @__PURE__ */ new Map();
var exportsDir = (ctx) => (0, import_node_path4.join)(ctx.env.dataDir, "data", "exports");
function sweep() {
  const now = Date.now();
  for (const [id, entry] of tickets) {
    if (entry.expiresAt > now) continue;
    tickets.delete(id);
    if (entry.temporary) removeFileQuietly(entry.path);
  }
}
var serviceOrigin = (ctx) => `http://127.0.0.1:${ctx.localPortBound ? ctx.env.localPort : ctx.env.port}`;
function issue(ctx, entry) {
  sweep();
  const id = (0, import_node_crypto3.randomBytes)(16).toString("hex");
  tickets.set(id, { ...entry, expiresAt: Date.now() + TTL_MS });
  return { url: `${serviceOrigin(ctx)}/exports/${id}` };
}
function openUpload(ctx, name, mime, sink, meetingId) {
  const id = (0, import_node_crypto3.randomBytes)(12).toString("hex");
  const suffix = sink === "pic-inbox" ? "pic" : "export";
  const tmpPath = assertInside(ctx.env.tmpDir, (0, import_node_path4.join)(ctx.env.tmpDir, `${id}.${suffix}.part`));
  (0, import_node_fs5.mkdirSync)((0, import_node_path4.dirname)(tmpPath), { recursive: true });
  uploads.set(id, { name, mime, tmpPath, received: 0, nextSeq: 0, sink, meetingId });
  return { id, chunkBytes: MAX_CHUNK_BYTES };
}
function startExportUpload(ctx, name, mime) {
  return openUpload(ctx, name, mime, "download", "");
}
function startPicDelivery(ctx, name, meetingId) {
  return openUpload(ctx, name, "text/markdown; charset=utf-8", "pic-inbox", meetingId);
}
function appendUploadChunk(id, seq, base64) {
  const upload = uploads.get(id);
  if (!upload) throw HttpError.notFound("\u4E0A\u4F20\u4F1A\u8BDD\u4E0D\u5B58\u5728\u6216\u5DF2\u7ED3\u675F\uFF0C\u8BF7\u91CD\u65B0\u64CD\u4F5C", "UPLOAD_NOT_FOUND");
  if (seq !== upload.nextSeq) {
    throw HttpError.conflict(`\u5206\u7247\u987A\u5E8F\u4E0D\u6B63\u786E\uFF1A\u671F\u671B ${upload.nextSeq}\uFF0C\u6536\u5230 ${seq}`, "SEQ_MISMATCH");
  }
  const data = Buffer.from(base64, "base64");
  if (!data.length) throw HttpError.badRequest("\u5206\u7247\u5185\u5BB9\u4E3A\u7A7A");
  if (data.length > MAX_CHUNK_BYTES) {
    throw HttpError.badRequest(`\u5206\u7247\u8D85\u8FC7\u4E0A\u9650 ${MAX_CHUNK_BYTES} \u5B57\u8282`, "CHUNK_TOO_LARGE");
  }
  (0, import_node_fs5.appendFileSync)(upload.tmpPath, data);
  upload.received += data.length;
  upload.nextSeq += 1;
  return { received: upload.received, nextSeq: upload.nextSeq };
}
function finishExportUpload(ctx, id) {
  const upload = uploads.get(id);
  if (!upload) throw HttpError.notFound("\u5BFC\u51FA\u4E0A\u4F20\u4F1A\u8BDD\u4E0D\u5B58\u5728\u6216\u5DF2\u7ED3\u675F\uFF0C\u8BF7\u91CD\u65B0\u70B9\u51FB\u4E0B\u8F7D", "UPLOAD_NOT_FOUND");
  if (upload.sink !== "download") throw HttpError.conflict("\u8FD9\u6B21\u4E0A\u4F20\u4E0D\u662F\u5BFC\u51FA\u4E0B\u8F7D", "SINK_MISMATCH");
  if (upload.received === 0) {
    uploads.delete(id);
    removeFileQuietly(upload.tmpPath);
    throw HttpError.badRequest("\u5BFC\u51FA\u5185\u5BB9\u4E3A\u7A7A\uFF0C\u6CA1\u6709\u53EF\u4E0B\u8F7D\u7684\u5185\u5BB9");
  }
  uploads.delete(id);
  const dir = exportsDir(ctx);
  (0, import_node_fs5.mkdirSync)(dir, { recursive: true });
  const finalPath = assertInside(dir, (0, import_node_path4.join)(dir, id));
  (0, import_node_fs5.renameSync)(upload.tmpPath, finalPath);
  return issue(ctx, { path: finalPath, name: upload.name, mime: upload.mime, size: upload.received, temporary: true });
}
function finishPicDelivery(ctx, id) {
  const upload = uploads.get(id);
  if (!upload) throw HttpError.notFound("\u6295\u9012\u4F1A\u8BDD\u4E0D\u5B58\u5728\u6216\u5DF2\u7ED3\u675F\uFF0C\u8BF7\u91CD\u65B0\u70B9\u51FB\u6295\u9012", "UPLOAD_NOT_FOUND");
  if (upload.sink !== "pic-inbox") throw HttpError.conflict("\u8FD9\u6B21\u4E0A\u4F20\u4E0D\u662F PIC \u6295\u9012", "SINK_MISMATCH");
  uploads.delete(id);
  if (upload.received === 0) {
    removeFileQuietly(upload.tmpPath);
    throw HttpError.badRequest("\u6295\u9012\u5185\u5BB9\u4E3A\u7A7A\uFF0C\u6CA1\u6709\u53EF\u6295\u9012\u7684\u5185\u5BB9");
  }
  try {
    const target = resolveTarget(ctx.settings.pic);
    if (!target.ready) throw new HttpError(409, "PIC_TARGET_UNAVAILABLE", target.reason);
    const written = writeConversation(target, upload.name, (0, import_node_fs5.readFileSync)(upload.tmpPath), upload.meetingId);
    return rememberDelivery({ at: (/* @__PURE__ */ new Date()).toISOString(), meetingId: upload.meetingId, ...written });
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(500, "PIC_WRITE_FAILED", `\u5199\u5165 PIC \u6536\u4EF6\u7BB1\u5931\u8D25\uFF1A${error instanceof Error ? error.message : String(error)}`);
  } finally {
    removeFileQuietly(upload.tmpPath);
  }
}
function registerStoredFile(ctx, name, mime, path, size) {
  return issue(ctx, { path, name, mime, size, temporary: false });
}
function serveExportDownload(ctx, pathname, response) {
  const id = pathname.slice("/exports/".length);
  const entry = tickets.get(id);
  if (!entry) {
    sendJson(response, 404, { code: "NOT_FOUND", error: "\u4E0B\u8F7D\u94FE\u63A5\u5DF2\u5931\u6548\uFF0C\u8BF7\u56DE\u5230\u4F1A\u8BAE\u6587\u4EF6\u91CD\u65B0\u70B9\u51FB\u4E0B\u8F7D" });
    return;
  }
  tickets.delete(id);
  let data;
  try {
    data = (0, import_node_fs5.readFileSync)(entry.path);
  } catch {
    sendJson(response, 404, { code: "NOT_FOUND", error: "\u5BFC\u51FA\u6587\u4EF6\u5DF2\u4E0D\u5B58\u5728" });
    return;
  }
  response.writeHead(200, {
    "content-type": entry.mime || "application/octet-stream",
    "content-length": data.length,
    // filename* 走 UTF-8 百分比编码：中文文件名在系统浏览器里不会乱码
    "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(entry.name)}`,
    "cache-control": "no-store"
  });
  response.end(data);
  if (entry.temporary) removeFileQuietly(entry.path);
}

// service/panel.ts
var import_node_fs6 = require("node:fs");
var import_node_path5 = require("node:path");
var PANEL_DIR = (0, import_node_path5.join)(PACKAGE_ROOT, "panel");
var ACCESS_GLOBAL = "__CM_SERVICE_ACCESS__";
var CONTENT_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".json": "application/json; charset=utf-8"
};
var standalonePanelUrl = (env) => `http://127.0.0.1:${env.port}/panel/index.html`;
function send(response, status2, type, body) {
  response.writeHead(status2, {
    "content-type": type,
    "content-length": Buffer.byteLength(body),
    "cache-control": "no-store",
    "x-content-type-options": "nosniff"
  });
  response.end(body);
}
function injectAccess(html) {
  const script = `<script>window.${ACCESS_GLOBAL}={panel:true};</script>`;
  return html.includes("</head>") ? html.replace("</head>", `${script}</head>`) : `${script}${html}`;
}
function readPanelFile(pathname) {
  const relative = decodeURIComponent(pathname).replace(/^\/panel\/?/, "");
  if (!relative) throw HttpError.notFound("\u8BF7\u6307\u5B9A\u9762\u677F\u6587\u4EF6\uFF0C\u4F8B\u5982 /panel/index.html");
  const target = assertInside(PANEL_DIR, (0, import_node_path5.join)(PANEL_DIR, relative));
  const dot = target.lastIndexOf(".");
  const type = dot < 0 ? void 0 : CONTENT_TYPES[target.slice(dot).toLowerCase()];
  if (!type) throw HttpError.badRequest(`\u4E0D\u5141\u8BB8\u6258\u7BA1\u7684\u6587\u4EF6\u7C7B\u578B\uFF1A${relative}`, "BAD_TYPE");
  try {
    if (!(0, import_node_fs6.statSync)(target).isFile()) throw new Error("\u4E0D\u662F\u6587\u4EF6");
    return { body: (0, import_node_fs6.readFileSync)(target), type };
  } catch {
    throw HttpError.notFound(`\u627E\u4E0D\u5230\u9762\u677F\u6587\u4EF6 ${relative}`);
  }
}
var COOKIE_NAME = "cm_service";
function servePanelFile(response, pathname, env) {
  const file = readPanelFile(pathname);
  if (file.type.startsWith("text/html")) {
    response.setHeader(
      "set-cookie",
      `${COOKIE_NAME}=${encodeURIComponent(env.token)}; Path=/; HttpOnly; SameSite=Strict; Max-Age=31536000`
    );
    send(response, 200, file.type, injectAccess(file.body.toString("utf8")));
    return;
  }
  send(response, 200, file.type, file.body);
}
function serveRootPage(response, env) {
  const html = `<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>\u4F1A\u8BAE\u52A9\u624B \xB7 \u672C\u5730\u670D\u52A1</title>
  </head>
  <body style="margin:0;padding:32px;font-family:system-ui,-apple-system,'Microsoft YaHei',sans-serif;line-height:1.8;color:#16181d">
    <h1 style="font-size:18px;margin:0 0 12px">\u4F1A\u8BAE\u52A9\u624B\u672C\u5730\u670D\u52A1\u6B63\u5728\u8FD0\u884C</h1>
    <p style="margin:0 0 6px">\u76D1\u542C\u7AEF\u53E3\uFF1A${env.port}\uFF08\u4EC5 127.0.0.1\uFF09</p>
    <p style="margin:0 0 6px">\u6570\u636E\u5E93\uFF1A${env.dbPath}</p>
    <p style="margin:0 0 6px">\u5F55\u97F3\u76EE\u5F55\uFF1A${env.audioDir}</p>
    <p style="margin:16px 0 0">
      \u72EC\u7ACB\u8BBF\u95EE\u9762\u677F\uFF1A<a href="/panel/index.html">/panel/index.html</a>\uFF08\u53EF\u76F4\u63A5\u8BFB\u5199\u672C\u5730\u6570\u636E\u5E93\uFF09
    </p>
  </body>
</html>`;
  send(response, 200, "text/html; charset=utf-8", html);
}

// service/openchamber-stt.ts
var import_node_fs7 = require("node:fs");
var import_node_os = require("node:os");
var import_node_path6 = require("node:path");
var envText = (name) => process.env[name]?.trim() ?? "";
function settingsCandidates() {
  const list = [];
  const explicit = envText("OPENCHAMBER_SETTINGS");
  if (explicit) list.push(explicit);
  const dirs = [];
  for (const name of ["OPENCHAMBER_HOME", "OPENCHAMBER_CONFIG_DIR"]) {
    const dir = envText(name);
    if (dir) dirs.push(dir);
  }
  const xdg = envText("XDG_CONFIG_HOME");
  if (xdg) dirs.push((0, import_node_path6.join)(xdg, "openchamber"));
  dirs.push((0, import_node_path6.join)((0, import_node_os.homedir)(), ".config", "openchamber"));
  for (const name of ["APPDATA", "LOCALAPPDATA"]) {
    const base = envText(name);
    if (base) dirs.push((0, import_node_path6.join)(base, "openchamber"), (0, import_node_path6.join)(base, "OpenChamber"));
  }
  for (const dir of dirs) list.push((0, import_node_path6.join)(dir, "settings.json"));
  return [...new Set(list)];
}
var firstExisting = (candidates) => candidates.find((path) => (0, import_node_fs7.existsSync)(path)) ?? "";
function readSettingsFile(path) {
  if (!path) return null;
  try {
    const raw = (0, import_node_fs7.readFileSync)(path, "utf8").replace(/^\uFEFF/, "");
    const parsed = JSON.parse(raw);
    return typeof parsed === "object" && parsed !== null ? parsed : null;
  } catch {
    return null;
  }
}
function baseUrlFromSettings(settings) {
  const explicit = envText("OPENCHAMBER_BASE_URL") || envText("OPENCHAMBER_URL");
  if (explicit) return normalizeBase(explicit);
  const port = Number(settings?.desktopLocalPort ?? envText("OPENCHAMBER_PORT"));
  if (Number.isInteger(port) && port > 0 && port < 65536) return `http://127.0.0.1:${port}`;
  return "";
}
var normalizeBase = (raw) => {
  const text = raw.trim();
  if (!text) return "";
  const withScheme = /^https?:\/\//i.test(text) ? text : `http://${text}`;
  return withScheme.replace(/\/+$/, "");
};
var wsUrlOf = (baseUrl, path) => {
  if (!baseUrl) return "";
  const scheme = baseUrl.replace(/^http/i, "ws");
  return `${scheme}${path}`;
};
async function fetchJson(url, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) return null;
    return await response.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
var asText = (value) => typeof value === "string" ? value.trim() : "";
var asRecord2 = (value) => typeof value === "object" && value !== null && !Array.isArray(value) ? value : null;
function providerOf(raw) {
  const text = asText(raw).toLowerCase();
  if (text === "openai-compatible" || text === "server") return "openai-compatible";
  return "local";
}
function localModelsOf(status2) {
  const list = Array.isArray(status2?.models) ? status2?.models : [];
  const models = [];
  for (const item of list) {
    const record = asRecord2(item);
    const id = asText(record?.id);
    if (!id) continue;
    const installed = record?.installed === true;
    models.push({
      id,
      // 模型 id 才是用户要选的东西；说明文字放到 hint 里，不拿它冒充名称
      label: id,
      installed,
      downloading: record?.downloading === true,
      description: asText(record?.description)
    });
  }
  return models;
}
async function serverModels(serverUrl, configured) {
  const base = normalizeBase(serverUrl);
  if (!base) return configured ? [{ id: configured, label: configured, installed: true, downloading: false, description: "" }] : [];
  const candidates = [`${base}/models`, `${base}/v1/models`];
  for (const url of candidates) {
    const payload = await fetchJson(url, 2e3);
    const list = Array.isArray(payload?.data) ? payload?.data : [];
    const models = [];
    for (const item of list) {
      const record = asRecord2(item);
      const id = asText(record?.id);
      if (id) models.push({ id, label: id, installed: true, downloading: false, description: "" });
    }
    if (models.length) {
      if (configured && !models.some((model) => model.id === configured)) {
        models.unshift({ id: configured, label: configured, installed: true, downloading: false, description: "" });
      }
      return models;
    }
  }
  return configured ? [{ id: configured, label: configured, installed: true, downloading: false, description: "" }] : [];
}
var cache = null;
var CACHE_MS = 2e3;
async function readSnapshot() {
  const settingsPath2 = firstExisting(settingsCandidates());
  const fileSettings = readSettingsFile(settingsPath2);
  const baseUrl = baseUrlFromSettings(fileSettings);
  const notes = [];
  if (!settingsPath2) {
    notes.push("\u6CA1\u6709\u627E\u5230 OpenChamber \u7684 settings.json\uFF1A\u8BF7\u5148\u5728 OpenChamber \u7684\u300C\u8BBE\u7F6E \u2192 \u8BED\u97F3\u300D\u91CC\u542F\u7528\u8BED\u97F3\u5F55\u5165\u3002");
  }
  const remote = baseUrl ? await fetchJson(`${baseUrl}/api/config/settings`, 2e3) : null;
  const settings = remote ?? fileSettings;
  if (baseUrl && !remote) notes.push("\u8BFB\u53D6 OpenChamber \u8FD0\u884C\u65F6\u8BBE\u7F6E\u5931\u8D25\uFF0C\u5DF2\u9000\u56DE\u78C1\u76D8\u914D\u7F6E\u3002");
  const rawProvider = asText(settings?.sttProvider).toLowerCase();
  const provider = providerOf(settings?.sttProvider);
  const browserOnly = rawProvider === "browser" || rawProvider === "wasm";
  const serverUrl = asText(settings?.sttServerUrl) || "http://localhost:8001/v1";
  const endpointPath = asText(settings?.sttEndpointPath);
  const configuredModel = asText(settings?.sttModel) || "deepdml/faster-whisper-large-v3-turbo-ct2";
  const localModelSetting = asText(settings?.sttLocalModel);
  const language = asText(settings?.sttLanguage);
  const correct = settings?.sttCorrectTranscript === true;
  const dictationEnabled = settings?.dictationEnabled !== false;
  const status2 = baseUrl ? await fetchJson(`${baseUrl}/api/dictation/status?provider=${encodeURIComponent(provider)}`, 2500) : null;
  const statusModels = localModelsOf(status2);
  const activeModel = asText(status2?.activeModel);
  const localModel = localModelSetting || activeModel || statusModels.find((model2) => model2.installed)?.id || "";
  const models = provider === "openai-compatible" && baseUrl ? await serverModels(serverUrl, configuredModel) : provider === "openai-compatible" ? [{ id: configuredModel, label: configuredModel, installed: true, downloading: false, description: "" }] : statusModels;
  const model = provider === "openai-compatible" ? configuredModel : localModel;
  const available = Boolean(baseUrl) && Boolean(settings) && status2 !== null && !browserOnly;
  const wsUrl = wsUrlOf(baseUrl, "/api/dictation/ws");
  if (!dictationEnabled) notes.push("OpenChamber \u7684\u8BED\u97F3\u5F55\u5165\u5F53\u524D\u662F\u5173\u95ED\u72B6\u6001\uFF1A\u8BF7\u5148\u5728\u7CFB\u7EDF\u300C\u8BBE\u7F6E \u2192 \u8BED\u97F3\u300D\u91CC\u6253\u5F00\uFF0C\u5426\u5219\u901A\u8BDD\u53EF\u80FD\u62FF\u4E0D\u5230\u8F6C\u5199\u3002");
  if (browserOnly) {
    notes.push("OpenChamber \u5F53\u524D\u7528\u7684\u662F\u6D4F\u89C8\u5668\u7AEF\u8BED\u97F3\u6A21\u578B\uFF1A\u6269\u5C55\u7684\u5F55\u97F3\u5728\u672C\u5730\u670D\u52A1\u91CC\uFF0C\u8C03\u7528\u4E0D\u5230\u5B83\uFF1B\u8BF7\u5728\u300C\u8BBE\u7F6E \u2192 \u8BED\u97F3\u300D\u91CC\u6539\u7528\u672C\u5730\u6A21\u578B\u6216 OpenAI \u517C\u5BB9\u670D\u52A1\u3002");
  }
  if (!baseUrl) notes.push("\u6CA1\u6709\u8BFB\u5230 OpenChamber \u7684\u672C\u673A\u670D\u52A1\u7AEF\u53E3\uFF1A\u8BF7\u5728\u684C\u9762\u7248\u91CC\u6253\u5F00\u4E00\u6B21\uFF0C\u6216\u8BBE\u7F6E OPENCHAMBER_BASE_URL\u3002");
  if (available && !status2) notes.push("\u542C\u5199\u670D\u52A1\u6CA1\u6709\u54CD\u5E94\uFF1A\u8BF7\u786E\u8BA4 OpenChamber \u6B63\u5728\u8FD0\u884C\uFF08\u8BED\u97F3\u5F55\u5165\u53EF\u7528\uFF09\u3002");
  if (status2 && provider === "local" && !models.length) {
    notes.push("\u672C\u5730\u8BED\u97F3\u6A21\u578B\u6E05\u5355\u4E3A\u7A7A\uFF1A\u8BF7\u5148\u5728 OpenChamber \u7684\u300C\u8BBE\u7F6E \u2192 \u8BED\u97F3\u300D\u91CC\u4E0B\u8F7D\u4E00\u4E2A\u6A21\u578B\u3002");
  }
  if (provider === "local" && model && models.length && !models.some((item) => item.id === model)) {
    notes.push(`\u5F53\u524D\u672C\u5730\u6A21\u578B\u300C${model}\u300D\u4E0D\u5728\u53EF\u9009\u6E05\u5355\u91CC\uFF0C\u901A\u8BDD\u65F6\u53EF\u80FD\u9000\u56DE\u9996\u8F6E\u53EF\u7528\u6A21\u578B\u3002`);
  }
  return {
    available,
    baseUrl,
    wsUrl,
    settingsPath: settingsPath2,
    provider,
    dictationEnabled,
    model,
    localModel,
    serverUrl: provider === "openai-compatible" ? serverUrl : "",
    endpointPath,
    language,
    correct,
    models,
    notes
  };
}
async function systemSttSnapshot(force = false) {
  if (!force && cache && Date.now() - cache.at < CACHE_MS) return cache.value;
  const value = await readSnapshot();
  cache = { at: Date.now(), value };
  return value;
}
var invalidateSystemStt = () => {
  cache = null;
};
function dictationTargetOf(snapshot2, model = "", language = "") {
  if (!snapshot2.available || !snapshot2.wsUrl) return null;
  const picked = model.trim() || snapshot2.model;
  return {
    wsUrl: snapshot2.wsUrl,
    provider: snapshot2.provider,
    model: picked,
    localModel: snapshot2.provider === "local" ? picked || snapshot2.localModel : snapshot2.localModel,
    serverUrl: snapshot2.serverUrl,
    endpointPath: snapshot2.endpointPath,
    language: language.trim() || snapshot2.language,
    correct: snapshot2.correct
  };
}

// service/settings.ts
var import_node_fs8 = require("node:fs");
var import_node_path7 = require("node:path");
var LLM_SOURCES = ["openchamber", "host", "custom"];
var PROMPT_KINDS = ["participants", "minutes", "process", "todos"];
var DEFAULT_LLM_CONFIG = {
  source: "openchamber",
  providerId: "",
  baseUrl: "http://192.168.71.70:11434/v1",
  model: "frob/qwen3.5-instruct:9b",
  apiKey: "",
  temperature: 0.2,
  maxOutputTokens: 2e3,
  timeoutMs: 12e4
};
var DEFAULT_PROMPTS = {
  participants: {
    system: "\u4F60\u662F\u4F1A\u8BAE\u7EAA\u8981\u52A9\u624B\uFF0C\u53EA\u4F9D\u636E\u7ED9\u5B9A\u8F6C\u5199\u8F93\u51FA\u4E25\u683C JSON\uFF0C\u4E0D\u8F93\u51FA\u4EFB\u4F55\u89E3\u91CA\u3002",
    user: [
      "\u4E0B\u9762\u662F\u4E00\u573A\u4F1A\u8BAE\u7684\u9010\u5B57\u8F6C\u5199\u3002\u8BF7\u53EA\u4F9D\u636E\u8F6C\u5199\u91CC\u771F\u5B9E\u51FA\u73B0\u7684\u4FE1\u606F\uFF0C\u6574\u7406\u51FA\u53EF\u4EE5\u786E\u8BA4\u771F\u5B9E\u5728\u573A\u7684\u53D1\u8A00\u4EBA\u3002",
      "{{context}}",
      "",
      "\u89C4\u5219\uFF1A",
      "1. \u53EA\u8F93\u51FA\u8F6C\u5199\u4E2D\u80FD\u786E\u8BA4\u51FA\u73B0\u7684\u4EBA\uFF0C\u7981\u6B62\u7F16\u9020\u59D3\u540D\u3002",
      "2. {{speakerRule}}",
      "3. role \u53EA\u80FD\u662F\uFF1A\u4E3B\u6301\u4EBA\u3001\u8BB0\u5F55\u5458\u3001\u53C2\u4E0E\u8005\u3001\u5BA2\u6237 \u4E4B\u4E00\uFF1B\u65E0\u6CD5\u5224\u65AD\u65F6\u586B\u300C\u53C2\u4E0E\u8005\u300D\u3002",
      "4. title \u662F\u804C\u4F4D\u6216\u6240\u5C5E\uFF0C\u8F6C\u5199\u91CC\u6CA1\u6709\u63D0\u5230\u5C31\u586B\u7A7A\u5B57\u7B26\u4E32\u3002",
      // 示例里给带说明的占位值而不是空字符串：小模型会照抄示例，
      // 空字符串会让它交回一份「有字段没内容」的结果，等于没识别
      '5. \u53EA\u8F93\u51FA JSON\uFF1A{"speakers":[{"name":"\u59D3\u540D","title":"\u804C\u4F4D\u6216\u6240\u5C5E\uFF0C\u672A\u63D0\u5230\u5C31\u586B\u7A7A\u5B57\u7B26\u4E32","role":"\u4E3B\u6301\u4EBA/\u8BB0\u5F55\u5458/\u53C2\u4E0E\u8005/\u5BA2\u6237"}]}',
      "",
      "\u9010\u5B57\u8F6C\u5199\uFF1A",
      "{{transcript}}"
    ].join("\n")
  },
  minutes: {
    system: "\u4F60\u662F\u4E13\u4E1A\u7684\u4F1A\u8BAE\u7EAA\u8981\u52A9\u624B\uFF0C\u53EA\u8F93\u51FA\u4E25\u683C JSON\uFF0C\u4E0D\u8F93\u51FA\u4EFB\u4F55\u89E3\u91CA\u3002",
    user: [
      "\u6839\u636E\u4E0B\u9762\u7684\u4F1A\u8BAE\u9010\u5B57\u8F6C\u5199\uFF0C\u6574\u7406\u8FD9\u573A\u4F1A\u8BAE\u7684\u57FA\u672C\u4FE1\u606F\u3002",
      "{{context}}",
      "",
      "\u53EA\u8F93\u51FA JSON\uFF1A",
      '{"title":"20 \u5B57\u4EE5\u5185\u7684\u4F1A\u8BAE\u6807\u9898","summary":"150 \u5B57\u4EE5\u5185\u7684\u4F1A\u8BAE\u6458\u8981\uFF0C\u8BF4\u660E\u8BA8\u8BBA\u4E86\u4EC0\u4E48\u3001\u5F97\u51FA\u4EC0\u4E48\u7ED3\u8BBA","process":"\u4F1A\u8BAE\u8FC7\u7A0B\uFF1A\u6309\u65F6\u95F4\u5148\u540E\u5206\u6210 3~7 \u4E2A\u5927\u7684\u8FC7\u7A0B\u6B65\u9AA4\uFF0C\u4E00\u884C\u4E00\u6B65\uFF0C\u5199\u6210\u300C1. \u73AF\u8282\u8BF4\u660E\u300D\uFF0C\u6BCF\u6B65 40 \u5B57\u4EE5\u5185","conclusion":"\u5173\u952E\u7ED3\u8BBA\uFF0C\u4E00\u884C\u4E00\u6761\uFF0C\u6700\u591A 4 \u6761\uFF1B\u5FC5\u987B\u662F\u5B57\u7B26\u4E32\uFF0C\u4E0D\u8981\u7528\u6570\u7EC4"}',
      "",
      "\u8981\u6C42\uFF1A\u5185\u5BB9\u5FC5\u987B\u6765\u81EA\u8F6C\u5199\uFF1B\u4E0D\u786E\u5B9A\u7684\u4E0D\u8981\u7F16\u9020\uFF1B\u4F7F\u7528\u7B80\u4F53\u4E2D\u6587\uFF1B\u56DB\u4E2A\u5B57\u6BB5\u90FD\u5FC5\u987B\u662F\u5B57\u7B26\u4E32\u3002",
      // 会议过程是纪要的骨架：明确要求必须写出来，模型才不会省略这一项
      "summary \u4E0E process \u5FC5\u987B\u5199\u51FA\u6765\uFF1B\u5173\u952E\u7ED3\u8BBA\u786E\u5B9E\u6CA1\u6709\u5185\u5BB9\u65F6\u586B\u7A7A\u5B57\u7B26\u4E32\uFF0C\u4E0D\u8981\u7F16\u9020\u3002",
      "",
      "\u9010\u5B57\u8F6C\u5199\uFF1A",
      "{{transcript}}"
    ].join("\n")
  },
  process: {
    system: "\u4F60\u662F\u4E13\u4E1A\u7684\u4F1A\u8BAE\u7EAA\u8981\u52A9\u624B\uFF0C\u53EA\u8F93\u51FA\u4E25\u683C JSON\uFF0C\u4E0D\u8F93\u51FA\u4EFB\u4F55\u89E3\u91CA\u3002",
    user: [
      "\u6839\u636E\u4E0B\u9762\u7684\u4F1A\u8BAE\u9010\u5B57\u8F6C\u5199\uFF0C\u6309\u65F6\u95F4\u5148\u540E\u628A\u8FD9\u573A\u4F1A\u8BAE\u5206\u6210 3~7 \u4E2A\u5927\u7684\u8FC7\u7A0B\u6B65\u9AA4\u3002",
      "{{context}}",
      "",
      "\u53EA\u8F93\u51FA JSON\uFF1A",
      '{"process":"\u4F1A\u8BAE\u8FC7\u7A0B\uFF1A\u4E00\u884C\u4E00\u6B65\uFF0C\u5199\u6210\u300C1. \u73AF\u8282\u8BF4\u660E\u300D\uFF0C3~7 \u6B65\uFF0C\u6BCF\u6B65 40 \u5B57\u4EE5\u5185"}',
      "",
      "\u8981\u6C42\uFF1A\u6B65\u9AA4\u8981\u8986\u76D6\u6574\u573A\u4F1A\u8BAE\u4ECE\u5934\u5230\u5C3E\u7684\u65F6\u95F4\u5148\u540E\u987A\u5E8F\uFF1B\u5185\u5BB9\u5FC5\u987B\u6765\u81EA\u8F6C\u5199\uFF0C\u4E0D\u8981\u7F16\u9020\uFF1B\u4F7F\u7528\u7B80\u4F53\u4E2D\u6587\u3002",
      "\u6709\u8F6C\u5199\u5185\u5BB9\u65F6 process \u4E0D\u80FD\u4E3A\u7A7A\u3002",
      "",
      "\u9010\u5B57\u8F6C\u5199\uFF1A",
      "{{transcript}}"
    ].join("\n")
  },
  todos: {
    system: "\u4F60\u662F\u4F1A\u8BAE\u7EAA\u8981\u52A9\u624B\uFF0C\u53EA\u4F9D\u636E\u7ED9\u5B9A\u8F6C\u5199\u8F93\u51FA\u4E25\u683C JSON\uFF0C\u4E0D\u8F93\u51FA\u4EFB\u4F55\u89E3\u91CA\u3002",
    user: [
      "\u6839\u636E\u4E0B\u9762\u7684\u4F1A\u8BAE\u9010\u5B57\u8F6C\u5199\uFF0C\u5217\u51FA\u4F1A\u4E0A\u9700\u8981\u540E\u7EED\u5904\u7406\u7684\u4E8B\u9879\uFF08\u5F85\u529E\uFF09\u3002",
      "{{context}}",
      "",
      "\u53EA\u8F93\u51FA JSON\uFF1A",
      '{"todos":[{"title":"\u5F85\u529E\u4E8B\u9879\u5185\u5BB9","owner":"\u5F85\u529E\u4EBA\u59D3\u540D\uFF0C\u672A\u63D0\u5230\u5219\u586B\u7A7A\u5B57\u7B26\u4E32","dueAt":"\u9884\u671F\u5B8C\u6210\u65F6\u95F4\uFF0C\u672A\u63D0\u5230\u5219\u586B\u7A7A\u5B57\u7B26\u4E32"}]}',
      "",
      "\u8981\u6C42\uFF1A\u6700\u591A 8 \u6761\uFF1Bowner \u65E0\u6CD5\u786E\u5B9A\u5C31\u7559\u7A7A\uFF1BdueAt \u7528\u8F6C\u5199\u91CC\u7684\u8BF4\u6CD5\uFF08\u5982\u300C\u672C\u5468\u4E94\u300D\u300C\u4E0B\u5468\u4E00\u300D\uFF09\uFF0C\u6CA1\u63D0\u5230\u5C31\u7559\u7A7A\uFF1B\u4F7F\u7528\u7B80\u4F53\u4E2D\u6587\u3002",
      // 待办本来就可能一条都没有：明确允许空数组，模型才不会为了凑数编造事项
      '\u4F1A\u4E0A\u6CA1\u6709\u9700\u8981\u540E\u7EED\u5904\u7406\u7684\u4E8B\u9879\u65F6\uFF0Ctodos \u76F4\u63A5\u8FD4\u56DE\u7A7A\u6570\u7EC4\uFF1A{"todos":[]}',
      "{{ownerRule}}",
      "",
      "\u9010\u5B57\u8F6C\u5199\uFF1A",
      "{{transcript}}"
    ].join("\n")
  }
};
var DEFAULT_PIC_CONFIG = {
  autoDeliver: true,
  repoDir: ""
};
var DEFAULT_SETTINGS = {
  allowLocalOrigins: false,
  micRecorder: "",
  micDevice: "",
  llm: DEFAULT_LLM_CONFIG,
  prompts: DEFAULT_PROMPTS,
  pic: DEFAULT_PIC_CONFIG
};
var settingsPath = (dataDir) => (0, import_node_path7.join)(dataDir, "service-config.json");
var readText = (value, fallback) => typeof value === "string" ? value.trim() : fallback;
var readNumber = (value, fallback, min, max) => typeof value === "number" && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
function readLlm(raw) {
  const source = typeof raw === "object" && raw !== null ? raw : {};
  const llmSource = source.source;
  return {
    source: typeof llmSource === "string" && LLM_SOURCES.includes(llmSource) ? llmSource : DEFAULT_LLM_CONFIG.source,
    providerId: readText(source.providerId, DEFAULT_LLM_CONFIG.providerId),
    baseUrl: readText(source.baseUrl, DEFAULT_LLM_CONFIG.baseUrl),
    model: readText(source.model, DEFAULT_LLM_CONFIG.model),
    apiKey: readText(source.apiKey, DEFAULT_LLM_CONFIG.apiKey),
    temperature: readNumber(source.temperature, DEFAULT_LLM_CONFIG.temperature, 0, 2),
    maxOutputTokens: Math.round(readNumber(source.maxOutputTokens, DEFAULT_LLM_CONFIG.maxOutputTokens, 1, 32e3)),
    timeoutMs: Math.round(readNumber(source.timeoutMs, DEFAULT_LLM_CONFIG.timeoutMs, 1e3, 6e5))
  };
}
function readPic(raw) {
  const source = typeof raw === "object" && raw !== null ? raw : {};
  return {
    // 默认开启：目标目录不存在时服务会如实报错，而不是安静地什么都不做
    autoDeliver: source.autoDeliver !== false,
    repoDir: readText(source.repoDir, DEFAULT_PIC_CONFIG.repoDir).slice(0, 500)
  };
}
var isLegacyMinutesPrompt = (user) => user.trim().length > 0 && !/process|过程/i.test(user);
function readPrompts(raw) {
  const source = typeof raw === "object" && raw !== null ? raw : {};
  const pick2 = (kind) => {
    const pair = source[kind];
    const entry = typeof pair === "object" && pair !== null ? pair : {};
    const fallback = DEFAULT_PROMPTS[kind];
    const user = typeof entry.user === "string" ? entry.user : fallback.user;
    return {
      system: typeof entry.system === "string" ? entry.system : fallback.system,
      user: kind === "minutes" && isLegacyMinutesPrompt(user) ? fallback.user : user
    };
  };
  return {
    participants: pick2("participants"),
    minutes: pick2("minutes"),
    process: pick2("process"),
    todos: pick2("todos")
  };
}
function readSettings(dataDir) {
  const path = settingsPath(dataDir);
  if (!(0, import_node_fs8.existsSync)(path)) {
    return {
      ...DEFAULT_SETTINGS,
      llm: { ...DEFAULT_LLM_CONFIG },
      prompts: { ...DEFAULT_PROMPTS },
      pic: { ...DEFAULT_PIC_CONFIG }
    };
  }
  try {
    const raw = JSON.parse((0, import_node_fs8.readFileSync)(path, "utf8"));
    return {
      allowLocalOrigins: raw?.allowLocalOrigins === true,
      micRecorder: readText(raw?.micRecorder, ""),
      micDevice: readText(raw?.micDevice, ""),
      llm: readLlm(raw?.llm),
      prompts: readPrompts(raw?.prompts),
      pic: readPic(raw?.pic)
    };
  } catch {
    return {
      ...DEFAULT_SETTINGS,
      llm: { ...DEFAULT_LLM_CONFIG },
      prompts: { ...DEFAULT_PROMPTS },
      pic: { ...DEFAULT_PIC_CONFIG }
    };
  }
}
function writeSettings(dataDir, settings) {
  (0, import_node_fs8.writeFileSync)(settingsPath(dataDir), `${JSON.stringify(settings, null, 2)}
`, "utf8");
}

// service/uploads.ts
var import_node_fs9 = require("node:fs");
var import_node_path8 = require("node:path");
var MAX_CHUNK_BYTES2 = 4e4;
var sessions = /* @__PURE__ */ new Map();
function fileExtension(mimeType, name) {
  const byMime = {
    "audio/webm": ".webm",
    "audio/ogg": ".ogg",
    "audio/wav": ".wav",
    "audio/wave": ".wav",
    "audio/x-wav": ".wav",
    "audio/mpeg": ".mp3",
    "audio/mp4": ".m4a",
    "audio/aac": ".aac",
    "audio/flac": ".flac"
  };
  const fromMime = byMime[mimeType.split(";")[0].trim().toLowerCase()];
  if (fromMime) return fromMime;
  const fromName = (0, import_node_path8.extname)(name).toLowerCase();
  if (/^\.[a-z0-9]{1,5}$/.test(fromName)) return fromName;
  return ".bin";
}
function createSession(env, input) {
  const meetingId = assertId(input.meetingId, "\u4F1A\u8BAE id");
  const recordingId = assertId(input.recordingId, "\u5F55\u97F3 id");
  const id = newId("up");
  const extension = fileExtension(input.mimeType, input.name);
  const relativePath = ["data", "audio", meetingId, `${recordingId}${extension}`].join("/");
  const finalPath = assertInside(env.dataDir, (0, import_node_path8.join)(env.dataDir, relativePath));
  const tmpPath = assertInside(env.tmpDir, (0, import_node_path8.join)(env.tmpDir, `${id}.part`));
  const session2 = {
    id,
    meetingId,
    recordingId,
    tmpPath,
    finalPath,
    relativePath,
    received: 0,
    nextSeq: 0,
    startedAt: Date.now()
  };
  sessions.set(id, session2);
  return session2;
}
function getSession(id) {
  const session2 = sessions.get(id);
  if (!session2) throw HttpError.notFound("\u4E0A\u4F20\u4F1A\u8BDD\u4E0D\u5B58\u5728\u6216\u5DF2\u7ED3\u675F\uFF0C\u8BF7\u91CD\u65B0\u5F00\u59CB\u4E0A\u4F20", "UPLOAD_NOT_FOUND");
  return session2;
}
function appendChunk(session2, seq, base64) {
  if (seq !== session2.nextSeq) {
    throw HttpError.conflict(`\u5206\u7247\u987A\u5E8F\u4E0D\u6B63\u786E\uFF1A\u671F\u671B ${session2.nextSeq}\uFF0C\u6536\u5230 ${seq}`, "SEQ_MISMATCH");
  }
  const data = Buffer.from(base64, "base64");
  if (data.length === 0) throw HttpError.badRequest("\u5206\u7247\u5185\u5BB9\u4E3A\u7A7A");
  if (data.length > MAX_CHUNK_BYTES2) {
    throw HttpError.badRequest(`\u5206\u7247\u8D85\u8FC7\u4E0A\u9650 ${MAX_CHUNK_BYTES2} \u5B57\u8282`, "CHUNK_TOO_LARGE");
  }
  (0, import_node_fs9.mkdirSync)((0, import_node_path8.dirname)(session2.tmpPath), { recursive: true });
  (0, import_node_fs9.appendFileSync)(session2.tmpPath, data);
  session2.received += data.length;
  session2.nextSeq += 1;
  return session2;
}
function finishSession(session2) {
  (0, import_node_fs9.mkdirSync)((0, import_node_path8.dirname)(session2.finalPath), { recursive: true });
  (0, import_node_fs9.renameSync)(session2.tmpPath, session2.finalPath);
  sessions.delete(session2.id);
  return session2.received;
}
function abortSession(session2) {
  sessions.delete(session2.id);
  try {
    (0, import_node_fs9.rmSync)(session2.tmpPath, { force: true });
  } catch {
  }
}
var activeUploads = () => sessions.size;
function removeStoredFile(env, relativePath) {
  const target = assertInside(env.dataDir, (0, import_node_path8.join)(env.dataDir, relativePath));
  try {
    (0, import_node_fs9.rmSync)(target, { force: true });
    return true;
  } catch {
    return false;
  }
}

// service/handlers/system.ts
var health = () => ({ ok: true });
function access(ctx) {
  const origin = `http://127.0.0.1:${ctx.env.port}`;
  return {
    port: ctx.env.port,
    origin,
    panelUrl: standalonePanelUrl(ctx.env),
    dataDir: ctx.env.dataDir,
    dbPath: ctx.env.dbPath,
    sqliteAvailable: ctx.db !== null,
    /**
     * 用户用自建 web 服务（如 `python -m http.server 8000`）托管 panel/ 目录时，
     * 把这段参数拼到面板地址后面打开一次即可完成接入。
     * 该接口本身需要已授权通道，因此令牌不会泄漏给未授权的调用者。
     */
    attachQuery: `?base=${encodeURIComponent(origin)}&token=${encodeURIComponent(ctx.env.token)}`,
    /** 固定端口上的地址与是否监听成功：面板可以长期用这个地址。 */
    localPanelUrl: localPanelUrl(ctx),
    localPortBound: ctx.localPortBound
  };
}
var localPanelUrl = (ctx) => `http://127.0.0.1:${ctx.env.localPort}/panel/index.html`;
function getSettings(ctx) {
  return {
    allowLocalOrigins: ctx.settings.allowLocalOrigins,
    micRecorder: ctx.settings.micRecorder,
    micDevice: ctx.settings.micDevice,
    // 纪要模型与提示词是「后台初始化参数」：面板读它做可视化调整，服务调用时用它。
    // 提示词分段按 PROMPT_KINDS 整体摊开：以后再加一段（如「会议过程」）不必回来改这里
    llm: { ...ctx.settings.llm },
    prompts: Object.fromEntries(PROMPT_KINDS.map((kind) => [kind, { ...ctx.settings.prompts[kind] }])),
    // 会议材料的去向：配置值（autoDeliver / repoDir）与解析后的实际目录一起给，
    // 面板既能看到「填的是什么」，也能看到「最终会写到哪」
    pic: picStatus(ctx),
    localPort: ctx.env.localPort,
    localPortBound: ctx.localPortBound,
    localPanelUrl: localPanelUrl(ctx)
  };
}
async function getSystemAsr(query) {
  if (query.get("refresh") === "1") invalidateSystemStt();
  return { stt: await systemSttSnapshot(query.get("refresh") === "1") };
}
function readText2(record, key, label) {
  if (!(key in record)) return null;
  const value = record[key];
  if (typeof value !== "string") throw HttpError.badRequest(`${label} \u5FC5\u987B\u662F\u5B57\u7B26\u4E32`);
  return value.trim().slice(0, 300);
}
function readLongText(value) {
  if (typeof value !== "string") throw HttpError.badRequest("\u8BE5\u5B57\u6BB5\u5FC5\u987B\u662F\u5B57\u7B26\u4E32");
  return value.trim().slice(0, 500);
}
function readBoundedNumber(value, key, min, max) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw HttpError.badRequest(`${key} \u5FC5\u987B\u662F\u6570\u5B57`);
  }
  return Math.min(max, Math.max(min, value));
}
function mergeLlm(current, raw) {
  if (typeof raw !== "object" || raw === null) throw HttpError.badRequest("llm \u5FC5\u987B\u662F\u5BF9\u8C61");
  const record = raw;
  const next = { ...current };
  if ("source" in record) {
    const source = record.source;
    if (typeof source !== "string" || !LLM_SOURCES.includes(source)) {
      throw HttpError.badRequest(`llm.source \u53EA\u80FD\u662F ${LLM_SOURCES.join(" / ")} \u4E4B\u4E00`);
    }
    next.source = source;
  }
  if ("providerId" in record) next.providerId = readLongText(record.providerId);
  if ("baseUrl" in record) next.baseUrl = readLongText(record.baseUrl);
  if ("model" in record) next.model = readLongText(record.model);
  if ("apiKey" in record) next.apiKey = readLongText(record.apiKey);
  if ("temperature" in record) next.temperature = readBoundedNumber(record.temperature, "temperature", 0, 2);
  if ("maxOutputTokens" in record) {
    next.maxOutputTokens = Math.round(readBoundedNumber(record.maxOutputTokens, "maxOutputTokens", 1, 32e3));
  }
  if ("timeoutMs" in record) {
    next.timeoutMs = Math.round(readBoundedNumber(record.timeoutMs, "timeoutMs", 1e3, 6e5));
  }
  return next;
}
function mergePrompts(current, raw) {
  if (typeof raw !== "object" || raw === null) throw HttpError.badRequest("prompts \u5FC5\u987B\u662F\u5BF9\u8C61");
  const record = raw;
  const next = {
    participants: { ...current.participants },
    minutes: { ...current.minutes },
    process: { ...current.process },
    todos: { ...current.todos }
  };
  for (const kind of PROMPT_KINDS) {
    if (!(kind in record)) continue;
    const pair = record[kind];
    if (typeof pair !== "object" || pair === null) throw HttpError.badRequest(`prompts.${kind} \u5FC5\u987B\u662F\u5BF9\u8C61`);
    const entry = pair;
    if ("system" in entry) next[kind].system = readPromptText(entry.system, `prompts.${kind}.system`);
    if ("user" in entry) next[kind].user = readPromptText(entry.user, `prompts.${kind}.user`);
  }
  return next;
}
function readPromptText(value, key) {
  if (typeof value !== "string") throw HttpError.badRequest(`${key} \u5FC5\u987B\u662F\u5B57\u7B26\u4E32`);
  return value.slice(0, 4e4);
}
function mergePic(current, raw) {
  if (typeof raw !== "object" || raw === null) throw HttpError.badRequest("pic \u5FC5\u987B\u662F\u5BF9\u8C61");
  const record = raw;
  const next = { ...current };
  if ("autoDeliver" in record) {
    if (typeof record.autoDeliver !== "boolean") throw HttpError.badRequest("pic.autoDeliver \u5FC5\u987B\u662F\u5E03\u5C14\u503C");
    next.autoDeliver = record.autoDeliver;
  }
  if ("repoDir" in record) {
    if (typeof record.repoDir !== "string") throw HttpError.badRequest("pic.repoDir \u5FC5\u987B\u662F\u5B57\u7B26\u4E32");
    next.repoDir = record.repoDir.trim().slice(0, 500);
  }
  return next;
}
function putSettings(ctx, body) {
  const record = typeof body === "object" && body !== null ? body : {};
  const next = { ...ctx.settings };
  let changed = false;
  if ("allowLocalOrigins" in record) {
    if (typeof record.allowLocalOrigins !== "boolean") {
      throw HttpError.badRequest("allowLocalOrigins \u5FC5\u987B\u662F\u5E03\u5C14\u503C");
    }
    next.allowLocalOrigins = record.allowLocalOrigins;
    changed = true;
  }
  const recorder = readText2(record, "micRecorder", "micRecorder");
  if (recorder !== null) {
    next.micRecorder = recorder;
    changed = true;
  }
  const device = readText2(record, "micDevice", "micDevice");
  if (device !== null) {
    next.micDevice = device;
    changed = true;
  }
  if ("llm" in record) {
    next.llm = mergeLlm(ctx.settings.llm, record.llm);
    changed = true;
  }
  if ("prompts" in record) {
    next.prompts = mergePrompts(ctx.settings.prompts, record.prompts);
    changed = true;
  }
  if ("pic" in record) {
    next.pic = mergePic(ctx.settings.pic, record.pic);
    changed = true;
  }
  if (!changed) throw HttpError.badRequest("\u6CA1\u6709\u9700\u8981\u66F4\u65B0\u7684\u914D\u7F6E\u9879");
  try {
    ctx.saveSettings(next);
  } catch (error) {
    throw new HttpError(500, "SETTINGS_WRITE_FAILED", `\u5199\u5165\u670D\u52A1\u914D\u7F6E\u5931\u8D25\uFF1A${error instanceof Error ? error.message : String(error)}`);
  }
  return getSettings(ctx);
}
function status(ctx) {
  const db = ctx.db;
  return {
    ok: true,
    version: ctx.version,
    startedAt: ctx.startedAt,
    activeUploads: activeUploads(),
    sqlite: db ? { available: true, version: db.info().version } : { available: false, reason: ctx.sqliteReason ?? "\u672C\u5730\u6570\u636E\u5E93\u4E0D\u53EF\u7528" },
    data: {
      dir: ctx.env.dataDir,
      dbPath: ctx.env.dbPath,
      dbBytes: fileSize(ctx.env.dbPath) ?? 0,
      audioDir: ctx.env.audioDir,
      audioBytes: directorySize(ctx.env.audioDir),
      counts: db ? counts(db) : null
    }
  };
}

// service/context.ts
function requireDb(ctx) {
  if (!ctx.db) {
    throw new HttpError(503, "DB_UNAVAILABLE", ctx.sqliteReason ?? "\u672C\u5730\u6570\u636E\u5E93\u4E0D\u53EF\u7528");
  }
  return ctx.db;
}

// service/handlers/common.ts
function meetingOr404(db, id) {
  const meeting = getMeeting(db, id);
  if (!meeting) throw HttpError.notFound(`\u4F1A\u8BAE ${id} \u4E0D\u5B58\u5728`);
  return meeting;
}
var writableMeeting = (db, id) => ensureMeeting(db, id);
function recordingOr404(db, id) {
  const recording = getRecording(db, id);
  if (!recording) throw HttpError.notFound(`\u5F55\u97F3 ${id} \u4E0D\u5B58\u5728`);
  return recording;
}

// service/handlers/meetings.ts
function listMeetingsHandler(ctx, query) {
  const db = requireDb(ctx);
  const limit = Math.max(1, Math.min(200, asInt(query.get("limit"), 20)));
  return { meetings: listMeetings(db, limit) };
}
function getMeetingHandler(ctx, rawId) {
  const db = requireDb(ctx);
  const id = assertId(rawId, "\u4F1A\u8BAE id");
  const row = meetingOr404(db, id);
  const run2 = latestRun(db, id);
  return {
    meeting: toMeeting(row),
    participants: listParticipants(db, id).map(toParticipant),
    todos: listTodos(db, id).map(({ row: todo, ownerName }) => toTodo(todo, ownerName)),
    recordings: listRecordings(db, id).map(toRecording),
    segmentTotal: countSegments(db, id),
    latestRun: run2 ? toRun(run2.run, run2.steps) : null
  };
}
function putMeetingHandler(ctx, rawId, body) {
  const db = requireDb(ctx);
  const id = assertId(rawId, "\u4F1A\u8BAE id");
  const existing = getMeeting(db, id);
  const input = readMeetingInput(body, existing ? meetingInputFromRow(existing) : {});
  return { meeting: toMeeting(upsertMeeting(db, id, input)) };
}
function deleteMeetingHandler(ctx, rawId) {
  const db = requireDb(ctx);
  const id = assertId(rawId, "\u4F1A\u8BAE id");
  meetingOr404(db, id);
  const files = deleteMeeting(db, id);
  let removedFiles = 0;
  for (const relative of files) {
    if (removeStoredFile(ctx.env, relative)) removedFiles += 1;
  }
  return { deleted: true, removedFiles };
}

// service/handlers/participants.ts
function getParticipantsHandler(ctx, rawId) {
  const db = requireDb(ctx);
  const id = assertId(rawId, "\u4F1A\u8BAE id");
  meetingOr404(db, id);
  return { participants: listParticipants(db, id).map(toParticipant) };
}
function putParticipantsHandler(ctx, rawId, body) {
  const db = requireDb(ctx);
  const id = assertId(rawId, "\u4F1A\u8BAE id");
  writableMeeting(db, id);
  const list = asArray(asRecord(body)?.participants);
  const inputs = [];
  list.forEach((item, index) => {
    const input = readParticipantInput(item);
    if (input) inputs.push({ input, seq: index });
  });
  return { participants: replaceParticipants(db, id, inputs).map(toParticipant) };
}

// service/handlers/transcript.ts
var SEGMENT_BATCH_MAX = 200;
function getSegmentsHandler(ctx, rawId, query) {
  const db = requireDb(ctx);
  const id = assertId(rawId, "\u4F1A\u8BAE id");
  meetingOr404(db, id);
  const offset = Math.max(0, asInt(query.get("offset"), 0));
  const limit = Math.max(1, Math.min(500, asInt(query.get("limit"), 200)));
  return {
    total: countSegments(db, id),
    offset,
    limit,
    segments: listSegments(db, id, offset, limit).map(toSegment)
  };
}
function deleteSegmentsHandler(ctx, rawId) {
  const db = requireDb(ctx);
  const id = assertId(rawId, "\u4F1A\u8BAE id");
  writableMeeting(db, id);
  return { removed: deleteSegments(db, id) };
}
function postSegmentsHandler(ctx, rawId, body) {
  const db = requireDb(ctx);
  const id = assertId(rawId, "\u4F1A\u8BAE id");
  writableMeeting(db, id);
  const record = asRecord(body) ?? {};
  const list = asArray(record.segments);
  if (list.length > SEGMENT_BATCH_MAX) {
    throw HttpError.badRequest(`\u5355\u6279\u6700\u591A ${SEGMENT_BATCH_MAX} \u6BB5\uFF0C\u8BF7\u5206\u6279\u63D0\u4EA4`, "BATCH_TOO_LARGE");
  }
  if (asBool(record.reset)) deleteSegments(db, id);
  const inputs = list.map(readSegmentInput).filter((input) => input !== null);
  const startSeq = Math.max(0, asInt(record.startSeq, 0));
  return { inserted: inputs.length, total: insertSegments(db, id, inputs, startSeq) };
}

// service/handlers/todos.ts
function putTodosHandler(ctx, rawId, body) {
  const db = requireDb(ctx);
  const id = assertId(rawId, "\u4F1A\u8BAE id");
  writableMeeting(db, id);
  const inputs = asArray(asRecord(body)?.todos).map(readTodoInput).filter((input) => input !== null);
  replaceTodos(db, id, inputs);
  return { todos: listTodos(db, id).map(({ row, ownerName }) => toTodo(row, ownerName)) };
}

// service/handlers/processing.ts
function postRunHandler(ctx, rawId, body) {
  const db = requireDb(ctx);
  const id = assertId(rawId, "\u4F1A\u8BAE id");
  writableMeeting(db, id);
  const record = asRecord(body) ?? {};
  const runId = asString(record.runId).trim() || newId("run");
  const startedAt = asString(record.startedAt).trim() || (/* @__PURE__ */ new Date()).toISOString();
  const finishedAt = asString(record.finishedAt).trim() || null;
  const steps = asArray(record.steps).map(readStepInput).filter((step) => step !== null);
  insertRun(
    db,
    id,
    {
      id: assertId(runId, "\u8FD0\u884C id"),
      status: pick(record.status, RUN_STATUS, "done"),
      engine: asString(record.engine).slice(0, 120),
      elapsedMs: Math.max(0, asInt(record.elapsedMs, 0)),
      startedAt,
      finishedAt
    },
    steps
  );
  const run2 = latestRun(db, id);
  return { run: run2 ? toRun(run2.run, run2.steps) : null };
}

// service/handlers/recordings.ts
function listRecordingsHandler(ctx, rawId) {
  const db = requireDb(ctx);
  const id = assertId(rawId, "\u4F1A\u8BAE id");
  meetingOr404(db, id);
  return { recordings: listRecordings(db, id).map(toRecording) };
}
function startRecordingHandler(ctx, rawId, body) {
  const db = requireDb(ctx);
  const meetingId = assertId(rawId, "\u4F1A\u8BAE id");
  writableMeeting(db, meetingId);
  const record = asRecord(body) ?? {};
  const recordingId = assertId(asString(record.recordingId).trim(), "\u5F55\u97F3 id");
  const name = asString(record.name).trim() || "\u4F1A\u8BAE\u5F55\u97F3";
  const input = {
    id: recordingId,
    name: name.slice(0, 200),
    kind: pick(record.kind, RECORDING_KIND, "recorded"),
    mimeType: asString(record.mimeType).trim() || "audio/webm",
    durationMs: Math.max(0, asInt(record.durationMs, 0)),
    sizeBytes: Math.max(0, asInt(record.sizeBytes, 0))
  };
  createRecording(db, meetingId, input);
  const session2 = createSession(ctx.env, {
    meetingId,
    recordingId,
    mimeType: input.mimeType,
    name: input.name
  });
  return {
    recording: toRecording(recordingOr404(db, recordingId)),
    upload: { uploadId: session2.id, chunkBytes: MAX_CHUNK_BYTES2, nextSeq: session2.nextSeq }
  };
}
function putChunkHandler(ctx, rawUploadId, body) {
  requireDb(ctx);
  const uploadId = assertId(rawUploadId, "\u4E0A\u4F20 id");
  const record = asRecord(body) ?? {};
  const seq = asInt(record.seq, -1);
  if (seq < 0) throw HttpError.badRequest("\u7F3A\u5C11\u5206\u7247\u5E8F\u53F7 seq");
  const data = asString(record.data);
  if (!data) throw HttpError.badRequest("\u7F3A\u5C11\u5206\u7247\u5185\u5BB9 data");
  const session2 = appendChunk(getSession(uploadId), seq, data);
  return { received: session2.received, nextSeq: session2.nextSeq };
}
function finishUploadHandler(ctx, rawUploadId) {
  const db = requireDb(ctx);
  const uploadId = assertId(rawUploadId, "\u4E0A\u4F20 id");
  const session2 = getSession(uploadId);
  const bytes = finishSession(session2);
  updateRecording(db, session2.recordingId, {
    filePath: session2.relativePath,
    sizeBytes: bytes,
    status: "ready",
    error: ""
  });
  return { recording: toRecording(recordingOr404(db, session2.recordingId)) };
}
function abortUploadHandler(ctx, rawUploadId, body) {
  const db = requireDb(ctx);
  const uploadId = assertId(rawUploadId, "\u4E0A\u4F20 id");
  const session2 = getSession(uploadId);
  abortSession(session2);
  const record = asRecord(body) ?? {};
  updateRecording(db, session2.recordingId, {
    status: "failed",
    error: asString(record.reason).trim() || "\u4E0A\u4F20\u5DF2\u4E2D\u6B62"
  });
  return { aborted: true };
}
function deleteRecordingHandler(ctx, rawRecordingId) {
  const db = requireDb(ctx);
  const recordingId = assertId(rawRecordingId, "\u5F55\u97F3 id");
  const recording = recordingOr404(db, recordingId);
  if (recording.file_path) removeStoredFile(ctx.env, recording.file_path);
  deleteRecording(db, recordingId);
  return { deleted: true };
}

// service/handlers/capture.ts
var AUDIO_DEFAULT_BYTES = 32 * 1024;
var AUDIO_MAX_BYTES = 96 * 1024;
var POLL_WAIT_DEFAULT_MS = 1500;
var POLL_WAIT_MAX_MS = 5e3;
function captureStatusHandler(ctx) {
  return {
    capture: captureState(),
    asr: liveAsrSnapshot(),
    environment: captureEnvironment(ctx.settings)
  };
}
async function startCaptureHandler(ctx, body) {
  const db = requireDb(ctx);
  const record = asRecord(body) ?? {};
  const meetingId = assertId(asString(record.meetingId), "\u4F1A\u8BAE id");
  writableMeeting(db, meetingId);
  const asr = asRecord(record.asr);
  const target = await resolveAsrTarget(asr);
  return {
    capture: startCapture(ctx, {
      meetingId,
      recordingId: assertId(asString(record.recordingId), "\u5F55\u97F3 id"),
      name: asString(record.name),
      // 音频在服务内部直达识别服务，不再经过面板
      onPcm: target ? appendLivePcm : void 0
    }),
    asr: target ? startLiveAsr(target) : liveAsrSnapshot()
  };
}
async function resolveAsrTarget(asr) {
  const source = asString(asr?.source).trim() || "custom";
  if (source === "system") {
    const snapshot2 = await systemSttSnapshot(true);
    return dictationTargetOf(snapshot2, asString(asr?.modelName), asString(asr?.language));
  }
  const endpoint = asString(asr?.endpoint).trim();
  return endpoint || null;
}
async function pollCaptureHandler(ctx, query) {
  requireDb(ctx);
  const after = Math.max(0, asInt(query.get("after"), 0));
  const wait = Math.min(POLL_WAIT_MAX_MS, Math.max(0, asInt(query.get("wait"), POLL_WAIT_DEFAULT_MS)));
  const transcript = await pollTranscript(after, wait);
  return { capture: captureState(), asr: liveAsrSnapshot(), transcript };
}
function pauseCaptureHandler(ctx) {
  requireDb(ctx);
  commitLiveTurn();
  return { capture: pauseCapture(), asr: liveAsrSnapshot() };
}
function resumeCaptureHandler(ctx) {
  requireDb(ctx);
  return { capture: resumeCapture(), asr: liveAsrSnapshot() };
}
function stopCaptureHandler(ctx) {
  requireDb(ctx);
  const result = stopCapture(ctx);
  stopLiveAsr();
  return { ...result, asr: liveAsrSnapshot() };
}
function requireStoredAudio(ctx, db, rawId) {
  const recordingId = assertId(rawId, "\u5F55\u97F3 id");
  const recording = recordingOr404(db, recordingId);
  if (!recording.file_path) {
    throw new HttpError(404, "AUDIO_MISSING", `\u5F55\u97F3\u300C${recording.name}\u300D\u8FD8\u6CA1\u6709\u53EF\u7528\u7684\u97F3\u9891\u6587\u4EF6`);
  }
  const path = resolveStoredPath(ctx.env, recording.file_path);
  const size = storedFileSize(path);
  if (size === null) {
    throw new HttpError(404, "AUDIO_MISSING", `\u5F55\u97F3\u6587\u4EF6\u5DF2\u4E0D\u5B58\u5728\uFF1A${recording.file_path}`);
  }
  return {
    id: recordingId,
    name: recording.name,
    mimeType: recording.mime_type || "audio/wav",
    path,
    size
  };
}
function recordingAudioHandler(ctx, rawId, query) {
  const db = requireDb(ctx);
  const audio = requireStoredAudio(ctx, db, rawId);
  const offset = Math.min(Math.max(0, asInt(query.get("offset"), 0)), audio.size);
  const length = Math.min(AUDIO_MAX_BYTES, Math.max(1, asInt(query.get("length"), AUDIO_DEFAULT_BYTES)));
  const chunk = readFileChunk(audio.path, offset, Math.min(length, audio.size - offset));
  return {
    recordingId: audio.id,
    mimeType: audio.mimeType,
    offset,
    total: audio.size,
    next: offset + chunk.length,
    eof: offset + chunk.length >= audio.size,
    data: chunk.toString("base64")
  };
}

// service/handlers/asr.ts
function asrStopHandler(ctx) {
  requireDb(ctx);
  stopLiveAsr();
  return { stopped: true };
}
async function transcribeStartHandler(ctx, body) {
  const db = requireDb(ctx);
  const record = asRecord(body) ?? {};
  const target = await resolveAsrTarget(record) ?? "";
  const recordings = asArray(record.recordings).map((item) => {
    const id = assertId(asString(asRecord(item)?.recordingId), "\u5F55\u97F3 id");
    const audio = requireStoredAudio(ctx, db, id);
    return { recordingId: audio.id, name: audio.name, path: audio.path };
  });
  return { transcription: startTranscription({ recordings, target }, ctx.settings.micRecorder) };
}
function transcribeStatusHandler() {
  return { transcription: transcriptionStatus() };
}
function transcribeCancelHandler() {
  return { transcription: cancelTranscription() };
}

// service/diarize.ts
var import_node_fs10 = require("node:fs");
var import_node_path9 = require("node:path");

// service/embed.ts
var REQUEST_TIMEOUT_MS = 5 * 6e4;
var WAV_HEADER_BYTES2 = 44;
function embeddingUrl(endpoint) {
  const raw = endpoint.trim();
  if (!raw) return "";
  const withScheme = /^https?:\/\//i.test(raw) ? raw : `http://${raw}`;
  try {
    const url = new URL(withScheme);
    if (!url.pathname || url.pathname === "/") url.pathname = "/v1/audio/embeddings";
    return url.toString();
  } catch {
    return "";
  }
}
async function requestEmbedding(url, input, signal) {
  const form = new FormData();
  form.append("file", new Blob([new Uint8Array(input.file)], { type: "audio/wav" }), input.filename);
  const started = Date.now();
  const response = await fetch(url, { method: "POST", body: form, signal });
  const text = await response.text();
  if (!response.ok) {
    throw new HttpError(
      502,
      "EMBED_FAILED",
      `\u58F0\u7EB9\u5411\u91CF\u5316\u8BF7\u6C42\u5931\u8D25\uFF08HTTP ${response.status}\uFF09\uFF1A${detailOf(text) || "\u670D\u52A1\u6CA1\u6709\u8FD4\u56DE\u5185\u5BB9"}`
    );
  }
  let payload;
  try {
    payload = JSON.parse(text);
  } catch {
    throw new HttpError(502, "EMBED_BAD_RESPONSE", `\u58F0\u7EB9\u5411\u91CF\u5316\u8FD4\u56DE\u7684\u4E0D\u662F JSON\uFF1A${text.slice(0, 200)}`);
  }
  const result = parseEmbedding(payload);
  return { ...result, elapsedMs: result.elapsedMs || Date.now() - started };
}
var asRecord3 = (value) => typeof value === "object" && value !== null && !Array.isArray(value) ? value : null;
var asText2 = (value) => typeof value === "string" ? value : "";
var asNumber = (value) => {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim()) {
    const num = Number(value);
    return Number.isFinite(num) ? num : null;
  }
  return null;
};
function vectorOf(value) {
  const list = Array.isArray(value) ? value : Array.isArray(asRecord3(value)?.values) ? asRecord3(value)?.values : null;
  if (!list || !list.length) return null;
  const vector = [];
  for (const item of list) {
    const num = asNumber(item);
    if (num === null) return null;
    vector.push(num);
  }
  return vector;
}
function parseEmbedding(payload) {
  const root = asRecord3(payload);
  if (!root) throw new HttpError(502, "EMBED_BAD_RESPONSE", "\u58F0\u7EB9\u5411\u91CF\u5316\u8FD4\u56DE\u7684\u7ED3\u6784\u65E0\u6CD5\u8BC6\u522B");
  const vector = vectorOf(root.embedding ?? root.embedding_values ?? root.vector);
  if (!vector) {
    throw new HttpError(
      502,
      "EMBED_NO_VECTOR",
      `\u58F0\u7EB9\u5411\u91CF\u5316\u670D\u52A1\u6CA1\u6709\u8FD4\u56DE\u5411\u91CF${Object.keys(root).length ? `\uFF08\u8FD4\u56DE\u5B57\u6BB5\uFF1A${Object.keys(root).join(" / ")}\uFF09` : ""}`
    );
  }
  return {
    embedding: vector,
    model: asText2(root.model).trim(),
    dim: asNumber(root.dim) ?? vector.length,
    durationMs: Math.round(asNumber(root.duration_ms) ?? 0),
    speechMs: Math.round(asNumber(root.speech_ms) ?? 0),
    segmentCount: Math.round(asNumber(root.segment_count) ?? 0),
    elapsedMs: Math.round(asNumber(root.elapsed_ms) ?? 0)
  };
}
function detailOf(text) {
  try {
    const parsed = JSON.parse(text);
    const detail = asRecord3(parsed)?.detail;
    if (typeof detail === "string" && detail.trim()) return detail.trim().slice(0, 300);
  } catch {
  }
  return text.trim().slice(0, 300);
}
function slicePcm(pcm, startMs, endMs) {
  const from = Math.max(0, Math.min(Math.round(startMs * SAMPLES_PER_MS) * PCM_BYTES_PER_SAMPLE, pcm.length));
  const to = Math.max(from, Math.min(Math.round(endMs * SAMPLES_PER_MS) * PCM_BYTES_PER_SAMPLE, pcm.length));
  return pcm.subarray(from, to);
}
function concatPcm(pcm, spans) {
  const parts = spans.map((span) => slicePcm(pcm, span.startMs, span.endMs)).filter((part) => part.length > 0);
  return parts.length ? Buffer.concat(parts) : Buffer.alloc(0);
}
function wrapWav(pcm) {
  const header = Buffer.alloc(WAV_HEADER_BYTES2);
  const byteRate = PCM_SAMPLE_RATE * PCM_CHANNELS * PCM_BYTES_PER_SAMPLE;
  header.write("RIFF", 0, "ascii");
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write("WAVE", 8, "ascii");
  header.write("fmt ", 12, "ascii");
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(PCM_CHANNELS, 22);
  header.writeUInt32LE(PCM_SAMPLE_RATE, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(PCM_CHANNELS * PCM_BYTES_PER_SAMPLE, 32);
  header.writeUInt16LE(PCM_BYTES_PER_SAMPLE * 8, 34);
  header.write("data", 36, "ascii");
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

// service/voiceprint.ts
var VOICEPRINT_MATCH_THRESHOLD = 0.5;
var VOICEPRINT_POSSIBLE_THRESHOLD = 0.25;
function matchThreshold(value) {
  return clampRatio(value, VOICEPRINT_MATCH_THRESHOLD);
}
function matchPossible(value) {
  return clampRatio(value, VOICEPRINT_POSSIBLE_THRESHOLD);
}
function clampRatio(value, fallback) {
  const parsed = typeof value === "number" ? value : typeof value === "string" && value.trim() ? Number(value) : Number.NaN;
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(1, Math.max(0, parsed));
}
function encodeEmbedding(values) {
  const vector = new Float32Array(values);
  return Buffer.from(vector.buffer, vector.byteOffset, vector.byteLength);
}
function decodeEmbedding(blob, dim) {
  if (!blob || blob.byteLength === 0 || blob.byteLength % 4 !== 0) return null;
  const length = blob.byteLength / 4;
  if (dim > 0 && length !== dim) return null;
  const copy = Buffer.from(blob);
  const vector = new Float32Array(copy.buffer, copy.byteOffset, length);
  return vector.some((value) => Number.isFinite(value) && value !== 0) ? vector : null;
}
function normalizeEmbedding(values) {
  let sum = 0;
  for (const value of values) sum += value * value;
  const norm = Math.sqrt(sum);
  if (!Number.isFinite(norm) || norm <= 0) return null;
  const result = new Float32Array(values.length);
  for (let index = 0; index < values.length; index += 1) result[index] = values[index] / norm;
  return result;
}
function cosineSimilarity(a, b) {
  const length = Math.min(a.length, b.length);
  let sum = 0;
  for (let index = 0; index < length; index += 1) sum += a[index] * b[index];
  return Number.isFinite(sum) ? sum : 0;
}
function mergeEmbedding(base, baseSamples, sample) {
  const usable = normalizeEmbedding(sample);
  if (!usable) return base;
  if (!base || base.length !== usable.length || baseSamples <= 0) return usable;
  const weight = baseSamples;
  const merged = new Float32Array(usable.length);
  for (let index = 0; index < usable.length; index += 1) {
    merged[index] = (base[index] * weight + usable[index]) / (weight + 1);
  }
  return normalizeEmbedding(merged);
}
function matchVoiceprint(probe, library, threshold = VOICEPRINT_MATCH_THRESHOLD, limit = 3) {
  const scored = [];
  for (const candidate of library) {
    if (candidate.embedding.length !== probe.length) continue;
    scored.push({ voiceprint: candidate, similarity: cosineSimilarity(probe, candidate.embedding) });
  }
  scored.sort((a, b) => b.similarity - a.similarity);
  const best = scored[0] ?? null;
  return {
    voiceprint: best && best.similarity >= threshold ? best.voiceprint : null,
    similarity: best ? best.similarity : 0,
    alternatives: scored.slice(0, Math.max(1, limit))
  };
}

// service/diarize-local.ts
var WINDOW_MS = 4e3;
var HOP_MS = 2e3;
var MIN_SPEECH_IN_WINDOW_MS = 800;
var WINDOWS_PER_REQUEST = 32;
var MIN_SPEAKER_MS = 3e3;
var MAX_SPEAKERS = 8;
var SNAP_MS = 600;
var MAX_CLUSTER_WINDOWS = 2400;
var FRAME_MS = 20;
var MIN_RMS = 5e-3;
var SILENCE_RMS = 4e-3;
var clamp2 = (value, min, max) => Math.min(max, Math.max(min, value));
var safeUnit = (vector) => normalizeEmbedding(vector) ?? vector;
var durationMsOf = (pcm) => Math.round(pcm.length / PCM_BYTES_PER_SAMPLE / (PCM_SAMPLE_RATE / 1e3));
async function diarizeLocally(input) {
  const durationMs = durationMsOf(input.pcm);
  const nothing = {
    turns: [],
    speakers: [],
    windowCount: 0,
    threshold: input.threshold,
    failedTurns: 0,
    model: ""
  };
  if (durationMs < WINDOW_MS) return nothing;
  const energies = frameEnergies(input.pcm);
  const gate = speechGate(energies);
  if (!Number.isFinite(gate)) return nothing;
  const windows = [];
  for (let start = 0; start + WINDOW_MS <= durationMs; start += HOP_MS) {
    windows.push({ startMs: start, endMs: start + WINDOW_MS, speechMs: speechMsOf(energies, gate, start, start + WINDOW_MS) });
  }
  const voiced = windows.map((_window, index) => index).filter((index) => windows[index].speechMs >= MIN_SPEECH_IN_WINDOW_MS);
  if (!voiced.length) return nothing;
  const stride = Math.max(1, Math.ceil(voiced.length / MAX_CLUSTER_WINDOWS));
  const sampled = voiced.filter((_index, position) => position % stride === 0);
  input.onProgress(`\u6B63\u5728\u8BA1\u7B97\u58F0\u7EB9\u5411\u91CF \xB7 ${sampled.length} \u4E2A\u7A97\u53E3`);
  const embedded = await embedWindows(
    input.embedEndpoint,
    sampled.map((index) => windows[index]),
    input.pcm,
    input.signal,
    input.onProgress
  );
  if (input.signal.aborted) throw new HttpError(499, "DIARIZE_CANCELLED", "\u8BF4\u8BDD\u4EBA\u5206\u79BB\u5DF2\u4E2D\u6B62");
  const usable = embedded.vectors.map((vector, position) => ({ windowIndex: sampled[position], vector })).filter((item) => item.vector !== null).map((item) => ({ windowIndex: item.windowIndex, vector: safeUnit(item.vector) }));
  if (!usable.length) throw new HttpError(502, "DIARIZE_NO_EMBEDDING", "\u58F0\u7EB9\u5411\u91CF\u5316\u670D\u52A1\u6CA1\u6709\u8FD4\u56DE\u53EF\u7528\u7684\u5411\u91CF");
  input.onProgress("\u6B63\u5728\u6309\u58F0\u7EB9\u805A\u7C7B\u2026");
  const clustered = mergeSmallGroups(
    clusterWindows(usable.map((item) => item.vector), input.threshold, MAX_SPEAKERS),
    usable.map((item) => item.vector)
  );
  const sampledLabels = /* @__PURE__ */ new Map();
  usable.forEach((item, position) => sampledLabels.set(item.windowIndex, clustered[position]));
  const labels = fillLabels(windows.length, sampledLabels);
  if (!labels.length) return nothing;
  smooth(labels);
  const runs = snapRuns(energies, buildRuns(windows, labels), durationMs);
  const names = nameSpeakers(runs);
  const turns = [];
  let failedTurns = 0;
  for (const [position, run2] of runs.entries()) {
    if (input.signal.aborted) throw new HttpError(499, "DIARIZE_CANCELLED", "\u8BF4\u8BDD\u4EBA\u5206\u79BB\u5DF2\u4E2D\u6B62");
    input.onProgress(`\u6B63\u5728\u8F6C\u5199\u7B2C ${position + 1} / ${runs.length} \u8F6E\u53D1\u8A00\u2026`);
    let text = "";
    try {
      text = (await input.transcribe(slicePcm(input.pcm, run2.startMs, run2.endMs), `turn-${position + 1}.wav`)).trim();
    } catch (error) {
      failedTurns += 1;
      input.onProgress(`\u7B2C ${position + 1} \u8F6E\u8F6C\u5199\u5931\u8D25\uFF1A${error instanceof Error ? error.message : String(error)}`);
    }
    turns.push({ startMs: run2.startMs, endMs: run2.endMs, label: names.get(run2.cluster) ?? "\u53D1\u8A00\u4EBA 1", text });
  }
  return {
    turns,
    speakers: summarize(turns, runs, usable, clustered, names),
    windowCount: sampled.length,
    threshold: input.threshold,
    failedTurns,
    model: embedded.model
  };
}
function frameEnergies(pcm) {
  const samplesPerFrame = Math.round(PCM_SAMPLE_RATE * FRAME_MS / 1e3);
  const frames = Math.floor(pcm.length / PCM_BYTES_PER_SAMPLE / samplesPerFrame);
  const energies = new Float32Array(Math.max(0, frames));
  for (let frame = 0; frame < frames; frame += 1) {
    const base = frame * samplesPerFrame * PCM_BYTES_PER_SAMPLE;
    let sum = 0;
    for (let index = 0; index < samplesPerFrame; index += 1) {
      const sample = pcm.readInt16LE(base + index * PCM_BYTES_PER_SAMPLE) / 32768;
      sum += sample * sample;
    }
    energies[frame] = Math.sqrt(sum / samplesPerFrame);
  }
  return energies;
}
function speechGate(energies) {
  if (!energies.length) return Number.POSITIVE_INFINITY;
  const sorted = Float32Array.from(energies).sort();
  const noiseFloor = sorted[Math.floor(sorted.length * 0.2)] ?? 0;
  const loudest = sorted[sorted.length - 1] ?? 0;
  if (loudest < SILENCE_RMS) return Number.POSITIVE_INFINITY;
  let sum = 0;
  for (const value of energies) sum += value * value;
  const mean = Math.sqrt(sum / energies.length);
  return clamp2(Math.max(noiseFloor * 3, mean * 0.25, MIN_RMS), 0, loudest * 0.6);
}
function speechMsOf(energies, gate, startMs, endMs) {
  const from = Math.max(0, Math.floor(startMs / FRAME_MS));
  const to = Math.min(energies.length, Math.floor(endMs / FRAME_MS));
  let frames = 0;
  for (let frame = from; frame < to; frame += 1) if (energies[frame] >= gate) frames += 1;
  return frames * FRAME_MS;
}
var batchUrl = (endpoint) => `${embeddingUrl(endpoint)}/batch`;
async function embedWindows(endpoint, windows, pcm, signal, onProgress) {
  const vectors = new Array(windows.length).fill(null);
  const single = embeddingUrl(endpoint);
  let model = "";
  let batch = true;
  for (let from = 0; from < windows.length; from += WINDOWS_PER_REQUEST) {
    if (signal.aborted) break;
    const slice = windows.slice(from, from + WINDOWS_PER_REQUEST);
    onProgress(`\u6B63\u5728\u8BA1\u7B97\u58F0\u7EB9\u5411\u91CF \xB7 ${Math.min(windows.length, from + slice.length)} / ${windows.length} \u4E2A\u7A97\u53E3`);
    const files = slice.map((window, offset) => ({
      name: `window-${from + offset}.wav`,
      wav: wrapWav(slicePcm(pcm, window.startMs, window.endMs))
    }));
    let payloads;
    if (batch) {
      try {
        payloads = await requestBatch(batchUrl(endpoint), files, signal);
      } catch (error) {
        if (error instanceof HttpError && (error.status === 404 || error.status === 405)) {
          batch = false;
          from -= WINDOWS_PER_REQUEST;
          continue;
        }
        throw error;
      }
    } else {
      payloads = [];
      for (const file of files) payloads.push(await requestSingle(single, file, signal));
    }
    payloads.forEach((payload, offset) => {
      if (!payload) return;
      try {
        const parsed = parseEmbedding(payload);
        vectors[from + offset] = Float32Array.from(parsed.embedding);
        if (!model) model = parsed.model;
      } catch {
      }
    });
  }
  return { vectors, model };
}
async function requestBatch(url, files, signal) {
  const form = new FormData();
  for (const file of files) form.append("files", new Blob([new Uint8Array(file.wav)], { type: "audio/wav" }), file.name);
  form.append("vad", "false");
  const response = await fetch(url, { method: "POST", body: form, signal });
  const text = await response.text();
  if (!response.ok) {
    throw new HttpError(
      502,
      "EMBED_FAILED",
      `\u58F0\u7EB9\u5411\u91CF\u5316\u8BF7\u6C42\u5931\u8D25\uFF08HTTP ${response.status}\uFF09\uFF1A${text.slice(0, 200) || "\u670D\u52A1\u6CA1\u6709\u8FD4\u56DE\u5185\u5BB9"}`
    );
  }
  const payload = parseJson(text, "\u58F0\u7EB9\u5411\u91CF\u5316");
  const root = typeof payload === "object" && payload !== null ? payload : {};
  const data = Array.isArray(root.data) ? root.data : [];
  const out = files.map(() => null);
  for (const item of data) {
    const entry = typeof item === "object" && item !== null ? item : {};
    const index = Number(entry.index);
    if (!Number.isInteger(index) || index < 0 || index >= out.length) continue;
    if (entry.error) continue;
    out[index] = entry;
  }
  return out;
}
async function requestSingle(url, file, signal) {
  const form = new FormData();
  form.append("file", new Blob([new Uint8Array(file.wav)], { type: "audio/wav" }), file.name);
  form.append("vad", "false");
  const response = await fetch(url, { method: "POST", body: form, signal });
  const text = await response.text();
  if (!response.ok) {
    throw new HttpError(
      502,
      "EMBED_FAILED",
      `\u58F0\u7EB9\u5411\u91CF\u5316\u8BF7\u6C42\u5931\u8D25\uFF08HTTP ${response.status}\uFF09\uFF1A${text.slice(0, 200) || "\u670D\u52A1\u6CA1\u6709\u8FD4\u56DE\u5185\u5BB9"}`
    );
  }
  return parseJson(text, "\u58F0\u7EB9\u5411\u91CF\u5316");
}
function parseJson(text, what) {
  try {
    return JSON.parse(text);
  } catch {
    throw new HttpError(502, "EMBED_BAD_RESPONSE", `${what}\u8FD4\u56DE\u7684\u4E0D\u662F JSON\uFF1A${text.slice(0, 200)}`);
  }
}
function nearest(vector, centroids) {
  let index = -1;
  let similarity = -Number.MAX_VALUE;
  centroids.forEach((centroid, position) => {
    const score = cosineSimilarity(vector, centroid);
    if (score > similarity) {
      similarity = score;
      index = position;
    }
  });
  return { index, similarity };
}
function centroidOf(members) {
  const dim = members[0]?.length ?? 0;
  if (!dim || !members.length) return new Float32Array(0);
  const sum = new Float32Array(dim);
  let counted = 0;
  for (const vector of members) {
    if (vector.length !== dim) continue;
    for (let index = 0; index < dim; index += 1) sum[index] += vector[index];
    counted += 1;
  }
  if (!counted) return new Float32Array(0);
  for (let index = 0; index < dim; index += 1) sum[index] /= counted;
  return safeUnit(sum);
}
function clusterWindows(vectors, threshold, maxSpeakers) {
  const groups = [];
  let centroids = [];
  vectors.forEach((vector, position) => {
    const unit = safeUnit(vector);
    if (!groups.length) {
      groups.push([position]);
      centroids = [unit];
      return;
    }
    const best = nearest(unit, centroids);
    if (best.similarity >= threshold || groups.length >= maxSpeakers) {
      groups[best.index].push(position);
      centroids[best.index] = centroidOf(groups[best.index].map((member) => vectors[member]));
    } else {
      groups.push([position]);
      centroids.push(unit);
    }
  });
  let labels = assignAll(vectors, centroids);
  for (let pass = 0; pass < 2; pass += 1) {
    const next = centroidsOf(labels, vectors);
    if (next.length <= 1) break;
    labels = assignAll(vectors, next);
  }
  return labels;
}
function assignAll(vectors, centroids) {
  if (!centroids.length) return vectors.map(() => 0);
  return vectors.map((vector) => nearest(safeUnit(vector), centroids).index);
}
function centroidsOf(labels, vectors) {
  const groups = groupBy(labels);
  return [...groups.keys()].sort((a, b) => a - b).map((label) => centroidOf((groups.get(label) ?? []).map((member) => vectors[member])));
}
function groupBy(labels) {
  const groups = /* @__PURE__ */ new Map();
  labels.forEach((label, position) => {
    const members = groups.get(label) ?? [];
    members.push(position);
    groups.set(label, members);
  });
  return groups;
}
function mergeSmallGroups(labels, vectors) {
  let current = [...labels];
  for (let round = 0; round < MAX_SPEAKERS; round += 1) {
    const groups = groupBy(current);
    if (groups.size <= 1) break;
    const keys = [...groups.keys()];
    const small = keys.find((key) => (groups.get(key) ?? []).length * HOP_MS < MIN_SPEAKER_MS);
    if (small === void 0) break;
    const centroids = keys.map((key) => centroidOf((groups.get(key) ?? []).map((member) => vectors[member])));
    const mine = keys.indexOf(small);
    let into = small;
    let best = -Number.MAX_VALUE;
    centroids.forEach((centroid, index) => {
      if (index === mine) return;
      const score = cosineSimilarity(centroids[mine], centroid);
      if (score > best) {
        best = score;
        into = keys[index];
      }
    });
    if (into === small) break;
    current = current.map((label) => label === small ? into : label);
  }
  return renumber(current);
}
function renumber(labels) {
  const groups = groupBy(labels);
  const order = [...groups.keys()].sort(
    (a, b) => (groups.get(b) ?? []).length - (groups.get(a) ?? []).length || a - b
  );
  const remap = new Map(order.map((label, index) => [label, index]));
  return labels.map((label) => remap.get(label) ?? 0);
}
function fillLabels(total, sampled) {
  if (!sampled.size) return [];
  const labels = new Array(total).fill(-1);
  for (const [index, label] of sampled) labels[index] = label;
  let previous = -1;
  for (let index = 0; index < total; index += 1) {
    if (labels[index] >= 0) previous = labels[index];
    else labels[index] = previous;
  }
  const first = labels.find((label) => label >= 0) ?? 0;
  for (let index = 0; index < total && labels[index] < 0; index += 1) labels[index] = first;
  return labels.map((label) => label < 0 ? 0 : label);
}
function smooth(labels) {
  for (let index = 1; index < labels.length - 1; index += 1) {
    if (labels[index - 1] === labels[index + 1] && labels[index] !== labels[index - 1]) {
      labels[index] = labels[index - 1];
    }
  }
}
function buildRuns(windows, labels) {
  const runs = [];
  labels.forEach((label, index) => {
    const { startMs, endMs } = windows[index];
    const previous = runs[runs.length - 1];
    if (previous && previous.cluster === label) {
      previous.endMs = endMs;
      return;
    }
    if (previous) previous.endMs = startMs;
    runs.push({ startMs, endMs, cluster: label });
  });
  return runs.filter((run2) => run2.endMs - run2.startMs > 0);
}
function snapRuns(energies, runs, durationMs) {
  if (!runs.length) return [];
  const bounds = [0];
  for (let index = 1; index < runs.length; index += 1) {
    const target = runs[index].startMs;
    const snapped = quietestFrame(energies, target);
    bounds.push(clamp2(snapped, bounds[index - 1] + FRAME_MS, target));
  }
  bounds.push(durationMs);
  const out = [];
  for (let index = 0; index < runs.length; index += 1) {
    const startMs = bounds[index];
    const endMs = Math.max(startMs, Math.min(durationMs, bounds[index + 1]));
    if (endMs - startMs > 0) out.push({ startMs, endMs, cluster: runs[index].cluster });
  }
  return out;
}
function quietestFrame(energies, targetMs) {
  const radius = Math.max(1, Math.round(SNAP_MS / FRAME_MS));
  const center = Math.round(targetMs / FRAME_MS);
  const from = Math.max(0, center - radius);
  const to = Math.min(energies.length - 1, center + radius);
  let bestFrame = center;
  let bestValue = Number.MAX_VALUE;
  for (let frame = from; frame <= to; frame += 1) {
    if (energies[frame] < bestValue) {
      bestValue = energies[frame];
      bestFrame = frame;
    }
  }
  return bestFrame * FRAME_MS;
}
function nameSpeakers(runs) {
  const totals = /* @__PURE__ */ new Map();
  for (const run2 of runs) totals.set(run2.cluster, (totals.get(run2.cluster) ?? 0) + (run2.endMs - run2.startMs));
  const order = [...totals.keys()].sort((a, b) => (totals.get(b) ?? 0) - (totals.get(a) ?? 0) || a - b);
  return new Map(order.map((cluster, index) => [cluster, `\u53D1\u8A00\u4EBA ${index + 1}`]));
}
function summarize(turns, runs, usable, clustered, names) {
  const byCluster = /* @__PURE__ */ new Map();
  usable.forEach((item, position) => {
    const cluster = clustered[position];
    const list = byCluster.get(cluster) ?? [];
    list.push(item.vector);
    byCluster.set(cluster, list);
  });
  return [...names.entries()].map(([cluster, label]) => {
    const mine = turns.filter((turn, position) => runs[position]?.cluster === cluster);
    return {
      label,
      embedding: Array.from(centroidOf(byCluster.get(cluster) ?? [])),
      segmentCount: mine.length,
      durationMs: mine.reduce((sum, turn) => sum + (turn.endMs - turn.startMs), 0)
    };
  });
}

// service/diarize.ts
var REQUEST_TIMEOUT_MS2 = 30 * 6e4;
var SAMPLE_LIMIT = 2e5;
var MAX_EMBEDDINGS_PER_SPEAKER = 8;
var MAX_SPEECH_SPANS = 24;
var MAX_SPEECH_MS = 12e4;
var EMBED_BUDGET_MS = 20 * 6e4;
function transcriptionUrl(endpoint) {
  const raw = endpoint.trim();
  if (!raw) return "";
  const withScheme = /^https?:\/\//i.test(raw) ? raw : `http://${raw}`;
  try {
    const url = new URL(withScheme);
    if (!url.pathname || url.pathname === "/") url.pathname = "/v1/audio/transcriptions";
    return url.toString();
  } catch {
    return "";
  }
}
async function requestTranscription(url, input, signal) {
  const send2 = async (withModel) => {
    const form = new FormData();
    form.append("file", new Blob([new Uint8Array(input.file)], { type: "audio/wav" }), input.filename);
    form.append("response_format", "verbose_json");
    if (input.language) form.append("language", input.language);
    if (withModel && input.model) form.append("model", input.model);
    return fetch(url, { method: "POST", body: form, signal });
  };
  const started = Date.now();
  let response = await send2(true);
  if (response.status === 400 && input.model) {
    const detail = await response.text();
    if (/model/i.test(detail)) response = await send2(false);
  }
  const text = await response.text();
  if (!response.ok) {
    const hint = response.status === 404 || response.status === 405 ? "\uFF1B\u8FD9\u4E2A\u5730\u5740\u4E0A\u6CA1\u6709\u8F6C\u5199\u63A5\u53E3\uFF0C\u786E\u8BA4\u5B83\u4E0D\u662F\u300C\u58F0\u7EB9\u5411\u91CF\u5316\u63A5\u53E3\u300D\uFF08\u5F62\u5982 :8090\uFF09\uFF0C\u800C\u662F\u5206\u79BB/\u8F6C\u5199\u670D\u52A1\u7684\u5730\u5740" : "";
    throw new HttpError(
      502,
      "DIARIZE_FAILED",
      `\u8BF4\u8BDD\u4EBA\u5206\u79BB\u8BF7\u6C42\u5931\u8D25\uFF08HTTP ${response.status}\uFF09\uFF1A${text.slice(0, 300) || "\u8BC6\u522B\u670D\u52A1\u6CA1\u6709\u8FD4\u56DE\u5185\u5BB9"}${hint}`
    );
  }
  let payload;
  try {
    payload = JSON.parse(text);
  } catch {
    throw new HttpError(502, "DIARIZE_BAD_RESPONSE", `\u8BF4\u8BDD\u4EBA\u5206\u79BB\u8FD4\u56DE\u7684\u4E0D\u662F JSON\uFF1A${text.slice(0, 200)}`);
  }
  return { payload, text, elapsedMs: Date.now() - started };
}
var asRecord4 = (value) => typeof value === "object" && value !== null && !Array.isArray(value) ? value : null;
var asArray2 = (value) => Array.isArray(value) ? value : [];
var asText3 = (value) => typeof value === "string" ? value : "";
var asNumber2 = (value) => {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim()) {
    const num = Number(value);
    return Number.isFinite(num) ? num : null;
  }
  return null;
};
function pickField(record, keys) {
  for (const key of keys) {
    if (record[key] !== void 0 && record[key] !== null) return record[key];
  }
  return void 0;
}
function speakerLabel(value) {
  if (typeof value === "number" && Number.isFinite(value)) return `SPEAKER_${String(value).padStart(2, "0")}`;
  const text = asText3(value).trim();
  return text;
}
function embeddingVector(value) {
  const list = Array.isArray(value) ? value : Array.isArray(asRecord4(value)?.values) ? asRecord4(value)?.values : null;
  if (!list || !list.length) return null;
  const vector = [];
  for (const item of list) {
    const num = asNumber2(item);
    if (num === null) return null;
    vector.push(num);
  }
  return vector;
}
var SPEAKER_KEYS = ["speaker", "speaker_id", "speakerId", "speaker_label", "speakerLabel", "spk", "label"];
var EMBEDDING_KEYS = ["embedding", "speaker_embedding", "speakerEmbedding", "voiceprint", "vector", "embedding_values"];
var SPEAKER_CONTAINER_KEYS = ["speakers", "speaker_embeddings", "speakerEmbeddings", "diarization", "voiceprints"];
function parseDiarization(payload, fallbackDurationMs) {
  const root = asRecord4(payload);
  if (!root) throw new HttpError(502, "DIARIZE_BAD_RESPONSE", "\u8BF4\u8BDD\u4EBA\u5206\u79BB\u8FD4\u56DE\u7684\u7ED3\u6784\u65E0\u6CD5\u8BC6\u522B");
  const topKeys = Object.keys(root);
  const rawSegments = asArray2(pickField(root, ["segments", "results", "chunks"]));
  const used = [];
  const segments2 = [];
  let maxEnd = 0;
  let msLike = false;
  for (const item of rawSegments) {
    const record = asRecord4(item);
    if (!record) continue;
    const startMsRaw = asNumber2(pickField(record, ["start_ms", "startMs"]));
    const endMsRaw = asNumber2(pickField(record, ["end_ms", "endMs"]));
    const start = asNumber2(pickField(record, ["start", "start_s", "start_seconds"])) ?? 0;
    const end = asNumber2(pickField(record, ["end", "end_s", "end_seconds"])) ?? start;
    const isMs = startMsRaw !== null || endMsRaw !== null;
    if (isMs) msLike = true;
    const startMs = startMsRaw ?? start * 1e3;
    const endMs = endMsRaw ?? end * 1e3;
    maxEnd = Math.max(maxEnd, endMs);
    const speaker = speakerLabel(pickField(record, SPEAKER_KEYS));
    if (speaker) used.push("segments[].speaker");
    const embedding = embeddingVector(pickField(record, EMBEDDING_KEYS));
    if (embedding) used.push("segments[].embedding");
    segments2.push({
      record,
      startMs: Math.max(0, startMs),
      endMs: Math.max(0, endMs),
      text: asText3(pickField(record, ["text", "content", "transcript"])).trim(),
      speaker,
      embedding
    });
  }
  const durationMs = fallbackDurationMs > 0 ? fallbackDurationMs : maxEnd;
  if (!msLike && fallbackDurationMs > 0 && maxEnd > fallbackDurationMs * 1.5 + 3e3) {
    for (const segment of segments2) {
      segment.startMs /= 1e3;
      segment.endMs /= 1e3;
    }
    used.push("\u65F6\u95F4\u8F74\u6309\u6BEB\u79D2\u6821\u51C6");
  }
  const byLabel = /* @__PURE__ */ new Map();
  const ensure = (label) => {
    const found = byLabel.get(label);
    if (found) return found;
    const created = { vectors: [], segmentCount: 0, durationMs: 0 };
    byLabel.set(label, created);
    return created;
  };
  for (const key of SPEAKER_CONTAINER_KEYS) {
    const list = asArray2(root[key]);
    if (!list.length) continue;
    for (const item of list) {
      const record = asRecord4(item);
      if (!record) continue;
      const label = speakerLabel(pickField(record, ["speaker", "id", "label", "name", ...SPEAKER_KEYS]));
      if (!label) continue;
      const vector = embeddingVector(pickField(record, EMBEDDING_KEYS));
      if (vector) {
        const entry = ensure(label);
        if (entry.vectors.length < MAX_EMBEDDINGS_PER_SPEAKER) entry.vectors.push(vector);
        used.push(`${key}[].embedding`);
      }
    }
  }
  for (const segment of segments2) {
    const label = segment.speaker || (byLabel.size === 1 ? [...byLabel.keys()][0] : "");
    if (!label) continue;
    const entry = ensure(label);
    entry.segmentCount += 1;
    entry.durationMs += Math.max(0, segment.endMs - segment.startMs);
    if (segment.embedding && entry.vectors.length < MAX_EMBEDDINGS_PER_SPEAKER) {
      entry.vectors.push(segment.embedding);
    }
  }
  const speakers = [...byLabel.entries()].map(([label, entry]) => ({
    label,
    embedding: average(entry.vectors),
    segmentCount: entry.segmentCount,
    durationMs: Math.round(entry.durationMs)
  }));
  const shape = [
    `\u54CD\u5E94\u5B57\u6BB5\uFF1A${topKeys.join(" / ") || "\u7A7A"}`,
    used.length ? `\u8BC6\u522B\u5230\uFF1A${[...new Set(used)].join("\u3001")}` : "\u672A\u8BC6\u522B\u5230\u8BF4\u8BDD\u4EBA/\u58F0\u7EB9\u5B57\u6BB5"
  ].join(" \xB7 ");
  return {
    durationMs: Math.round(durationMs),
    shape,
    segments: segments2.map((segment) => ({
      startMs: Math.round(segment.startMs),
      durationMs: Math.max(0, Math.round(segment.endMs - segment.startMs)),
      text: segment.text,
      speaker: segment.speaker
    })),
    speakers
  };
}
function average(vectors) {
  const usable = vectors.filter((vector) => vector.length > 0);
  if (!usable.length) return null;
  const dim = usable[0].length;
  const sum = new Array(dim).fill(0);
  let counted = 0;
  for (const vector of usable) {
    if (vector.length !== dim) continue;
    for (let index = 0; index < dim; index += 1) sum[index] += vector[index];
    counted += 1;
  }
  if (!counted) return null;
  let norm = 0;
  for (let index = 0; index < dim; index += 1) {
    sum[index] /= counted;
    norm += sum[index] * sum[index];
  }
  norm = Math.sqrt(norm);
  if (!(norm > 0)) return null;
  return sum.map((value) => value / norm);
}
var job2 = null;
var idleJob2 = () => ({
  state: "idle",
  progress: 0,
  detail: "",
  error: "",
  meetingId: "",
  model: "",
  embedModel: "",
  segments: [],
  speakers: [],
  shape: "",
  durationMs: 0,
  cancelled: false,
  controller: null
});
function diarizationStatus() {
  if (!job2) return idleJob2();
  const { cancelled: _cancelled, controller: _controller, ...status2 } = job2;
  return status2;
}
function cancelDiarization() {
  if (job2 && job2.state === "running") {
    job2.cancelled = true;
    job2.detail = "\u6B63\u5728\u4E2D\u6B62\u2026";
    job2.controller?.abort();
  }
  return diarizationStatus();
}
function startDiarization(input, env) {
  if (job2 && job2.state === "running") {
    throw HttpError.conflict("\u5DF2\u6709\u4E00\u4E2A\u8BF4\u8BDD\u4EBA\u5206\u79BB\u4EFB\u52A1\u5728\u8FDB\u884C\u4E2D\uFF0C\u8BF7\u5148\u7B49\u5B83\u7ED3\u675F\u6216\u4E2D\u6B62\u5B83", "DIARIZE_BUSY");
  }
  const url = transcriptionUrl(input.endpoint);
  if (!url) throw HttpError.badRequest("\u8BF4\u8BDD\u4EBA\u5206\u79BB\u63A5\u53E3\u5730\u5740\u4E0D\u6B63\u786E\uFF0C\u8BF7\u586B\u5199\u5F62\u5982 http://host:8080 \u7684\u5730\u5740", "DIARIZE_BAD_ENDPOINT");
  if (input.embedEndpoint.trim() && !embeddingUrl(input.embedEndpoint)) {
    throw HttpError.badRequest("\u58F0\u7EB9\u5411\u91CF\u5316\u63A5\u53E3\u5730\u5740\u4E0D\u6B63\u786E\uFF0C\u8BF7\u586B\u5199\u5F62\u5982 http://host:8090 \u7684\u5730\u5740", "EMBED_BAD_ENDPOINT");
  }
  if (!input.recordings.length) throw HttpError.badRequest("\u6CA1\u6709\u53EF\u5206\u79BB\u8BF4\u8BDD\u4EBA\u7684\u97F3\u9891\u6587\u4EF6");
  job2 = {
    ...idleJob2(),
    state: "running",
    detail: "\u6B63\u5728\u8BFB\u53D6\u97F3\u9891",
    meetingId: input.meetingId,
    model: input.model
  };
  const current = job2;
  void run(current, input, env, url);
  return diarizationStatus();
}
async function run(current, input, env, url) {
  if (embeddingUrl(input.embedEndpoint)) {
    await runLocal(current, input, url);
    return;
  }
  await runAsrLabels(current, input, env, url);
}
async function runAsrLabels(current, input, env, url) {
  const segments2 = [];
  const speakers = /* @__PURE__ */ new Map();
  const clips = /* @__PURE__ */ new Map();
  const sourceBytes = input.recordings.reduce((sum, item) => sum + (item.durationMs || 0), 0);
  let doneMs = 0;
  let offsetMs = 0;
  try {
    for (const [recordingIndex, recording] of input.recordings.entries()) {
      if (current.cancelled) break;
      current.detail = `\u6B63\u5728\u5206\u79BB\u8BF4\u8BDD\u4EBA \xB7 ${recording.name}\uFF08${Math.round(doneMs / 1e3)} / ${Math.round(sourceBytes / 1e3)} \u79D2\uFF09`;
      current.controller = new AbortController();
      const timeout = setTimeout(() => current.controller?.abort(), REQUEST_TIMEOUT_MS2);
      let parsed;
      try {
        const file = (0, import_node_fs10.readFileSync)(recording.path);
        const fileDurationMs = Math.round((file.length - 44) / (32 / 1e3) / 1e3);
        const response = await requestTranscription(
          url,
          { model: input.model, language: input.language, file, filename: recording.name || "audio.wav" },
          current.controller.signal
        );
        parsed = parseDiarization(response.payload, fileDurationMs || recording.durationMs);
        dumpSample(env, recording.name, response.text, parsed.shape);
      } catch (error) {
        if (current.cancelled) break;
        throw error;
      } finally {
        clearTimeout(timeout);
        current.controller = null;
      }
      current.shape = parsed.shape;
      current.durationMs = Math.round(current.durationMs + parsed.durationMs);
      for (const segment of parsed.segments) {
        segments2.push({ ...segment, startMs: segment.startMs + offsetMs });
        if (!segment.speaker) continue;
        const list = clips.get(segment.speaker) ?? [];
        list.push({ recordingIndex, startMs: segment.startMs, endMs: segment.startMs + segment.durationMs });
        clips.set(segment.speaker, list);
      }
      for (const speaker of parsed.speakers) {
        const existing = speakers.get(speaker.label);
        if (!existing) {
          speakers.set(speaker.label, { ...speaker });
          continue;
        }
        existing.segmentCount += speaker.segmentCount;
        existing.durationMs += speaker.durationMs;
        if (!existing.embedding) existing.embedding = speaker.embedding;
      }
      const spanMs = recording.durationMs || parsed.durationMs;
      offsetMs += spanMs;
      doneMs += spanMs;
      current.progress = sourceBytes > 0 ? Math.min(1, doneMs / sourceBytes) : 0;
      current.segments = segments2;
      current.speakers = [...speakers.values()];
    }
    if (current.cancelled) {
      current.state = "cancelled";
      current.detail = "\u5DF2\u4E2D\u6B62\uFF08\u5DF2\u8BC6\u522B\u7684\u5185\u5BB9\u4FDD\u7559\uFF09";
      current.error = "";
      return;
    }
    const embedded = await attachEmbeddings(input, current, speakers, clips);
    current.embedModel = embedded.model;
    if (embedded.note) current.shape = current.shape ? `${current.shape} \xB7 ${embedded.note}` : embedded.note;
    current.progress = 1;
    current.segments = segments2;
    current.speakers = [...speakers.values()].sort((a, b) => b.durationMs - a.durationMs);
    if (current.cancelled) {
      current.state = "cancelled";
      current.detail = "\u5DF2\u4E2D\u6B62\uFF08\u5DF2\u8BC6\u522B\u7684\u53D1\u8A00\u4EBA\u4FDD\u7559\uFF09";
      current.error = "";
      return;
    }
    const withVoiceprint = current.speakers.filter((item) => item.embedding).length;
    const missing = current.speakers.length - withVoiceprint;
    current.state = "done";
    current.detail = `\u8BC6\u522B\u5230 ${current.speakers.length} \u4F4D\u53D1\u8A00\u4EBA\uFF08${withVoiceprint} \u4F4D\u5E26\u58F0\u7EB9\uFF09${missing ? ` \xB7 ${missing} \u4F4D\u6CA1\u6709\u5411\u91CF` : ""}`;
    current.error = withVoiceprint ? "" : embedded.reason ? `\u58F0\u7EB9\u5411\u91CF\u5316\u6CA1\u6709\u62FF\u5230\u5411\u91CF\uFF1A${embedded.reason}\uFF1B\u81EA\u52A8\u5339\u914D\u65E0\u6CD5\u8FDB\u884C\uFF0C\u53EF\u5148\u4EBA\u5DE5\u6307\u5B9A` : "\u8BC6\u522B\u670D\u52A1\u6CA1\u6709\u8FD4\u56DE\u58F0\u7EB9\u5411\u91CF\uFF1A\u81EA\u52A8\u5339\u914D\u65E0\u6CD5\u8FDB\u884C\uFF0C\u53EF\u5148\u4EBA\u5DE5\u6307\u5B9A";
  } catch (error) {
    if (current.cancelled) {
      current.state = "cancelled";
      current.detail = "\u5DF2\u4E2D\u6B62";
      return;
    }
    current.state = "failed";
    current.error = error instanceof Error ? error.message : String(error);
    current.detail = current.error;
  } finally {
    current.controller = null;
  }
}
var LOCAL_BUDGET_MS = 90 * 6e4;
var TURN_TIMEOUT_MS2 = 3 * 6e4;
async function runLocal(current, input, url) {
  const segments2 = [];
  const speakers = /* @__PURE__ */ new Map();
  const sourceBytes = input.recordings.reduce((sum, item) => sum + (item.durationMs || 0), 0);
  let doneMs = 0;
  let offsetMs = 0;
  let windows = 0;
  let failedTurns = 0;
  try {
    for (const [recordingIndex, recording] of input.recordings.entries()) {
      if (current.cancelled) break;
      current.detail = `\u6B63\u5728\u89E3\u7801 ${recording.name}\uFF08\u58F0\u7EB9\u5206\u79BB\uFF09`;
      const clip = await decodeRecording(recording, input.ffmpeg);
      const prefix = input.recordings.length > 1 ? `${recordingIndex + 1}-` : "";
      current.controller = new AbortController();
      const timeout = setTimeout(() => current.controller?.abort(), LOCAL_BUDGET_MS);
      let result;
      try {
        result = await diarizeLocally({
          pcm: clip.pcm,
          embedEndpoint: input.embedEndpoint,
          threshold: input.clusterThreshold,
          signal: current.controller.signal,
          onProgress: (detail) => {
            current.detail = detail;
          },
          transcribe: (pcm, name) => transcribeTurn(url, input, pcm, name)
        });
      } finally {
        clearTimeout(timeout);
        current.controller = null;
      }
      if (current.cancelled) break;
      if (result.model) current.embedModel = result.model;
      windows += result.windowCount;
      failedTurns += result.failedTurns;
      for (const turn of result.turns) {
        segments2.push({
          startMs: turn.startMs + offsetMs,
          durationMs: turn.endMs - turn.startMs,
          text: turn.text,
          speaker: `${prefix}${turn.label}`
        });
      }
      for (const speaker of result.speakers) {
        if (!speaker.embedding.length) continue;
        const label = `${prefix}${speaker.label}`;
        const existing = speakers.get(label);
        if (!existing) {
          speakers.set(label, {
            label,
            embedding: speaker.embedding,
            segmentCount: speaker.segmentCount,
            durationMs: speaker.durationMs
          });
          continue;
        }
        existing.segmentCount += speaker.segmentCount;
        existing.durationMs += speaker.durationMs;
        existing.embedding = existing.embedding && speaker.embedding ? average([existing.embedding, speaker.embedding]) : existing.embedding ?? speaker.embedding;
      }
      const spanMs = recording.durationMs || Math.round(clip.durationMs);
      offsetMs += spanMs;
      doneMs += spanMs;
      current.durationMs = Math.round(current.durationMs + clip.durationMs);
      current.progress = sourceBytes > 0 ? Math.min(1, doneMs / sourceBytes) : 0;
      current.segments = segments2;
      current.speakers = [...speakers.values()].sort((a, b) => b.durationMs - a.durationMs);
    }
    if (current.cancelled) {
      current.state = "cancelled";
      current.detail = "\u5DF2\u4E2D\u6B62\uFF08\u5DF2\u8BC6\u522B\u7684\u53D1\u8A00\u4EBA\u4FDD\u7559\uFF09";
      current.error = "";
      return;
    }
    if (!current.speakers.length) {
      current.state = "failed";
      current.error = "\u672C\u5730\u58F0\u7EB9\u5206\u79BB\u6CA1\u6709\u5F97\u5230\u4EFB\u4F55\u53D1\u8A00\u4EBA\uFF1A\u8FD9\u6BB5\u97F3\u9891\u53EF\u80FD\u6CA1\u6709\u53EF\u7528\u7684\u8BED\u97F3";
      current.detail = current.error;
      return;
    }
    if (!segments2.length) {
      current.state = "failed";
      current.error = "\u9010\u8F6E\u8F6C\u5199\u6CA1\u6709\u62FF\u5230\u4EFB\u4F55\u6587\u5B57\uFF1A\u786E\u8BA4\u8BC6\u522B\u670D\u52A1\u7684\u8F6C\u5199\u63A5\u53E3\u53EF\u7528";
      current.detail = current.error;
      return;
    }
    current.progress = 1;
    current.state = "done";
    current.error = "";
    current.speakers = [...speakers.values()].sort((a, b) => b.durationMs - a.durationMs);
    current.detail = `\u672C\u5730\u58F0\u7EB9\u5206\u79BB\uFF1A${current.speakers.length} \u4F4D\u53D1\u8A00\u4EBA \xB7 ${segments2.length} \u8F6E\u53D1\u8A00`;
    current.shape = [
      `\u672C\u5730\u58F0\u7EB9\u805A\u7C7B\uFF08CAM++\uFF09\uFF1A${windows} \u4E2A\u7A97\u53E3 \u2192 ${current.speakers.length} \u4F4D\u53D1\u8A00\u4EBA`,
      `\u95E8\u9650 ${input.clusterThreshold.toFixed(2)}`,
      failedTurns ? `${failedTurns} \u8F6E\u8F6C\u5199\u5931\u8D25` : ""
    ].filter(Boolean).join(" \xB7 ");
  } catch (error) {
    if (current.cancelled) {
      current.state = "cancelled";
      current.detail = "\u5DF2\u4E2D\u6B62";
      return;
    }
    current.state = "failed";
    current.error = error instanceof Error ? error.message : String(error);
    current.detail = current.error;
  } finally {
    current.controller = null;
  }
}
async function transcribeTurn(url, input, pcm, filename) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), TURN_TIMEOUT_MS2);
  try {
    const response = await requestTranscription(
      url,
      { model: input.model, language: input.language, file: wrapWav(pcm), filename },
      controller.signal
    );
    return transcriptText(response.payload);
  } finally {
    clearTimeout(timeout);
  }
}
function transcriptText(payload) {
  const root = asRecord4(payload);
  if (!root) return "";
  const text = asText3(pickField(root, ["text", "transcript"]));
  if (text.trim()) return text;
  return asArray2(pickField(root, ["segments", "results", "chunks"])).map((item) => asText3(pickField(asRecord4(item) ?? {}, ["text", "content", "transcript"]))).join("");
}
function dumpSample(env, name, text, shape) {
  try {
    const target = (0, import_node_path9.join)(env.tmpDir, "diarize-sample.json");
    (0, import_node_fs10.writeFileSync)(target, `${shape}
${text.slice(0, SAMPLE_LIMIT)}`, "utf8");
  } catch {
  }
}
async function attachEmbeddings(input, current, speakers, clips) {
  const url = embeddingUrl(input.embedEndpoint);
  if (!url) return { model: "", note: "", reason: "" };
  for (const speaker of speakers.values()) speaker.embedding = null;
  const decoded = /* @__PURE__ */ new Map();
  const failures = [];
  let model = "";
  let attached = 0;
  let index = 0;
  current.controller = new AbortController();
  const timeout = setTimeout(() => current.controller?.abort(), EMBED_BUDGET_MS);
  const signal = current.controller.signal;
  try {
    const pcmOf = async (recordingIndex) => {
      const cached2 = decoded.get(recordingIndex);
      if (cached2) return cached2;
      const recording = input.recordings[recordingIndex];
      if (!recording) return Buffer.alloc(0);
      current.detail = `\u6B63\u5728\u89E3\u7801 ${recording.name} \u7528\u4E8E\u58F0\u7EB9\u63D0\u53D6`;
      try {
        const clip = await decodeRecording(recording, input.ffmpeg);
        decoded.set(recordingIndex, clip.pcm);
        return clip.pcm;
      } catch (error) {
        push(failures, `${recording.name} \u89E3\u7801\u5931\u8D25\uFF1A${messageOf(error)}`);
        decoded.set(recordingIndex, Buffer.alloc(0));
        return Buffer.alloc(0);
      }
    };
    for (const [label, speaker] of speakers) {
      if (current.cancelled) break;
      index += 1;
      const spans = pickSpans(clips.get(label) ?? []);
      if (!spans.length) continue;
      current.detail = `\u6B63\u5728\u8BA1\u7B97\u58F0\u7EB9\u5411\u91CF \xB7 ${index} / ${speakers.size}`;
      try {
        const byRecording = /* @__PURE__ */ new Map();
        for (const span of spans) {
          const list = byRecording.get(span.recordingIndex) ?? [];
          list.push({ startMs: span.startMs, endMs: span.endMs });
          byRecording.set(span.recordingIndex, list);
        }
        const parts = [];
        for (const [recordingIndex, ranges] of byRecording) {
          const pcm = await pcmOf(recordingIndex);
          if (!pcm.length) continue;
          const piece = concatPcm(pcm, ranges);
          if (piece.length) parts.push(piece);
        }
        if (!parts.length) continue;
        const merged = Buffer.concat(parts);
        const result = await requestEmbedding(url, { file: wrapWav(merged), filename: `${label}.wav` }, signal);
        const unit = normalizeEmbedding(result.embedding);
        if (!unit) {
          push(failures, `${label}\uFF1A\u8FD4\u56DE\u7684\u5411\u91CF\u4E0D\u53EF\u7528`);
          continue;
        }
        speaker.embedding = [...unit];
        if (!model) model = result.model;
        attached += 1;
      } catch (error) {
        if (current.cancelled) break;
        push(failures, `${label}\uFF1A${messageOf(error)}`);
      }
    }
  } finally {
    clearTimeout(timeout);
    current.controller = null;
  }
  const note = model ? `\u58F0\u7EB9\uFF1A\u5411\u91CF\u5316\u670D\u52A1 ${model}\uFF08${attached} \u4F4D\uFF09` : `\u58F0\u7EB9\uFF1A\u5411\u91CF\u5316\u670D\u52A1\u6CA1\u6709\u8FD4\u56DE\u5411\u91CF\uFF08${failures[0] ?? "\u539F\u56E0\u672A\u77E5"}\uFF09`;
  return { model, note, reason: attached ? "" : failures[0] ?? "" };
}
function pickSpans(spans) {
  if (!spans.length) return [];
  const step = Math.max(1, Math.ceil(spans.length / MAX_SPEECH_SPANS));
  const picked = [];
  let total = 0;
  for (let index = 0; index < spans.length; index += step) {
    const span = spans[index];
    const width = Math.max(0, span.endMs - span.startMs);
    if (picked.length && total + width > MAX_SPEECH_MS) break;
    picked.push(span);
    total += width;
  }
  return picked;
}
function push(list, message2) {
  if (list.length >= 3 || list.includes(message2)) return;
  list.push(message2);
}
function messageOf(error) {
  return error instanceof Error ? error.message : String(error);
}

// service/handlers/speakers.ts
var UNKNOWN_MODEL = "unknown";
function candidatesOf(rows, model) {
  const list = [];
  for (const row of rows) {
    if (row.model !== model) continue;
    const vector = decodeEmbedding(row.embedding, row.dim);
    const normalized = vector ? normalizeEmbedding(vector) : null;
    if (!normalized) continue;
    list.push({ id: row.id, participantId: row.participant_id, name: row.name, model: row.model, embedding: normalized });
  }
  return list;
}
function decideSpeaker(ctx, meetingId, speaker, index, library, threshold, possible) {
  const db = requireDb(ctx);
  const vector = speaker.embedding ? normalizeEmbedding(speaker.embedding) : null;
  const placeholder = speaker.displayName.trim() || `\u53D1\u8A00\u4EBA ${index + 1}`;
  if (vector) {
    const match = matchVoiceprint(vector, library, threshold);
    const similarity = library.length ? Math.round(match.similarity * 1e3) / 1e3 : null;
    if (match.voiceprint) {
      const person3 = attachParticipant(db, meetingId, {
        name: match.voiceprint.name,
        source: "\u5F55\u97F3\u8BC6\u522B"
      });
      return {
        participantId: person3.participantId,
        similarity,
        matchedBy: "auto",
        displayName: match.voiceprint.name,
        tier: "strong"
      };
    }
    const near = match.alternatives[0];
    if (near && near.similarity >= possible) {
      const person3 = attachParticipant(db, meetingId, { name: near.voiceprint.name, source: "\u5F55\u97F3\u8BC6\u522B" });
      return {
        participantId: person3.participantId,
        similarity,
        matchedBy: "auto",
        displayName: near.voiceprint.name,
        tier: "weak"
      };
    }
    const person2 = attachParticipant(db, meetingId, { name: placeholder, source: "\u5F55\u97F3\u8BC6\u522B" });
    return { participantId: person2.participantId, similarity, matchedBy: "none", displayName: placeholder, tier: "none" };
  }
  const person = attachParticipant(db, meetingId, { name: placeholder, source: "\u5F55\u97F3\u8BC6\u522B" });
  return { participantId: person.participantId, similarity: null, matchedBy: "none", displayName: placeholder, tier: "none" };
}
function weakClaimsToDrop(decisions) {
  const taken = /* @__PURE__ */ new Set();
  for (const decision of decisions.values()) {
    if (decision.tier === "strong" && decision.participantId) taken.add(decision.participantId);
  }
  const weak = [...decisions.entries()].filter(([, decision]) => decision.tier === "weak" && decision.participantId).sort((a, b) => (b[1].similarity ?? 0) - (a[1].similarity ?? 0));
  const dropped = [];
  for (const [label, decision] of weak) {
    const participantId = decision.participantId;
    if (taken.has(participantId)) {
      dropped.push(label);
      continue;
    }
    taken.add(participantId);
  }
  return dropped;
}
function listSpeakersHandler(ctx, rawId) {
  const db = requireDb(ctx);
  const id = assertId(rawId, "\u4F1A\u8BAE id");
  meetingOr404(db, id);
  return { speakers: listMeetingSpeakers(db, id).map(toMeetingSpeaker) };
}
function putSpeakersHandler(ctx, rawId, body) {
  const db = requireDb(ctx);
  const id = assertId(rawId, "\u4F1A\u8BAE id");
  writableMeeting(db, id);
  const record = asRecord(body) ?? {};
  const fromDiarization = asBool(record.fromDiarization);
  const model = asString(record.model).trim() || UNKNOWN_MODEL;
  let inputs = [];
  if (fromDiarization) {
    const status2 = diarizationStatus();
    if (status2.meetingId && status2.meetingId !== id) {
      throw new Error("\u8BF4\u8BDD\u4EBA\u5206\u79BB\u7684\u7ED3\u679C\u4E0D\u5C5E\u4E8E\u8FD9\u573A\u4F1A\u8BAE");
    }
    if (status2.state !== "done") throw new Error("\u8BF4\u8BDD\u4EBA\u5206\u79BB\u8FD8\u6CA1\u6709\u5B8C\u6210\uFF0C\u7A0D\u540E\u518D\u8BD5");
    const voiceprintModel = status2.embedModel || status2.model || model;
    inputs = status2.speakers.map((speaker) => ({
      id: "",
      label: speaker.label,
      displayName: "",
      participantId: null,
      similarity: null,
      matchedBy: null,
      model: voiceprintModel,
      embedding: speaker.embedding,
      segmentCount: speaker.segmentCount,
      durationMs: speaker.durationMs
    }));
    if (!inputs.length) throw new Error("\u8BF4\u8BDD\u4EBA\u5206\u79BB\u6CA1\u6709\u8FD4\u56DE\u4EFB\u4F55\u53D1\u8A00\u4EBA");
  } else {
    inputs = asArray(record.speakers).map((item) => readSpeakerInput(item)).filter((item) => item !== null);
    if (!inputs.length) throw new Error("\u6CA1\u6709\u53EF\u5199\u5165\u7684\u53D1\u8A00\u4EBA\u6570\u636E");
  }
  const threshold = matchThreshold(record.threshold);
  const possible = matchPossible(record.possible);
  const libraryModel = inputs.find((speaker) => speaker.model)?.model || model;
  const library = candidatesOf(listVoiceprints(db), libraryModel);
  const decisions = /* @__PURE__ */ new Map();
  inputs.forEach((speaker, index) => {
    decisions.set(speaker.label, decideSpeaker(ctx, id, speaker, index, library, threshold, possible));
  });
  for (const label of weakClaimsToDrop(decisions)) {
    const index = inputs.findIndex((item) => item.label === label);
    const fallback = inputs[index]?.displayName.trim() || `\u53D1\u8A00\u4EBA ${index + 1}`;
    const person = attachParticipant(db, id, { name: fallback, source: "\u5F55\u97F3\u8BC6\u522B" });
    const dropped = decisions.get(label);
    decisions.set(label, {
      participantId: person.participantId,
      similarity: dropped.similarity,
      matchedBy: "none",
      displayName: fallback,
      tier: "none"
    });
  }
  const names = new Map([...decisions].map(([label, decision]) => [label, decision.displayName]));
  if (fromDiarization) {
    dropMeetingSpeakers(
      db,
      id,
      inputs.map((speaker) => speaker.label)
    );
  }
  const rows = upsertMeetingSpeakers(
    db,
    id,
    inputs.map((speaker) => ({ ...speaker, displayName: names.get(speaker.label) ?? speaker.displayName })),
    (label) => decisions.get(label) ?? null
  );
  const matched = rows.filter((row) => row.matched_by === "auto").length;
  return {
    speakers: rows.map(toMeetingSpeaker),
    matched,
    // 回报实际生效的阈值：面板拿它和配置里的值对照，能立刻看出「谁在认人」
    threshold,
    possible
  };
}
function rematchSpeakersHandler(ctx, rawId, body) {
  const db = requireDb(ctx);
  const id = assertId(rawId, "\u4F1A\u8BAE id");
  meetingOr404(db, id);
  const record = asRecord(body) ?? {};
  const threshold = matchThreshold(record.threshold);
  const possible = matchPossible(record.possible);
  const rows = listMeetingSpeakers(db, id);
  const model = rows.find((row) => row.model)?.model || UNKNOWN_MODEL;
  const library = candidatesOf(listVoiceprints(db), model);
  let matched = 0;
  let withVoiceprint = 0;
  const decisions = /* @__PURE__ */ new Map();
  const pending = [];
  for (const row of rows) {
    if (row.matched_by === "manual") continue;
    const vector = row.embedding ? decodeEmbedding(row.embedding, row.dim) : null;
    const probe = vector ? normalizeEmbedding(vector) : null;
    if (!probe) continue;
    withVoiceprint += 1;
    const match = matchVoiceprint(probe, library, threshold);
    const similarity = Math.round(match.similarity * 1e3) / 1e3;
    if (match.voiceprint) {
      const person2 = attachParticipant(db, id, { name: match.voiceprint.name, source: "\u5F55\u97F3\u8BC6\u522B" });
      decisions.set(row.label, {
        participantId: person2.participantId,
        similarity,
        matchedBy: "auto",
        displayName: match.voiceprint.name,
        tier: "strong"
      });
      pending.push(row);
      continue;
    }
    const near = match.alternatives[0];
    if (near && near.similarity >= possible) {
      const person2 = attachParticipant(db, id, { name: near.voiceprint.name, source: "\u5F55\u97F3\u8BC6\u522B" });
      decisions.set(row.label, {
        participantId: person2.participantId,
        similarity,
        matchedBy: "auto",
        displayName: near.voiceprint.name,
        tier: "weak"
      });
      pending.push(row);
      continue;
    }
    const placeholder = row.display_name || row.label;
    const person = row.participant_id ? { participantId: row.participant_id } : attachParticipant(db, id, { name: placeholder, source: "\u5F55\u97F3\u8BC6\u522B" });
    decisions.set(row.label, {
      participantId: person.participantId,
      similarity,
      matchedBy: "none",
      displayName: placeholder,
      tier: "none"
    });
    pending.push(row);
  }
  for (const label of weakClaimsToDrop(decisions)) {
    const decision = decisions.get(label);
    const placeholder = rows.find((row) => row.label === label)?.display_name || label;
    const person = attachParticipant(db, id, { name: placeholder, source: "\u5F55\u97F3\u8BC6\u522B" });
    decisions.set(label, {
      participantId: person.participantId,
      similarity: decision.similarity,
      matchedBy: "none",
      displayName: placeholder,
      tier: "none"
    });
  }
  for (const row of pending) {
    const decision = decisions.get(row.label);
    if (!decision) continue;
    assignMeetingSpeaker(db, row.id, {
      participantId: decision.participantId,
      displayName: decision.displayName,
      similarity: decision.similarity
    });
    if (decision.matchedBy === "auto") matched += 1;
  }
  return {
    speakers: listMeetingSpeakers(db, id).map(toMeetingSpeaker),
    matched,
    withVoiceprint,
    threshold,
    possible
  };
}
function listVoiceprintsHandler(ctx) {
  const db = requireDb(ctx);
  return {
    voiceprints: listVoiceprints(db).map(toVoiceprint),
    /** 只是兜底值：真正认人用的阈值由面板在匹配请求里给出。 */
    fallbackThreshold: VOICEPRINT_MATCH_THRESHOLD,
    /** 兜底的可能值：过了它默认按「最像的人」认下，同样由面板下发。 */
    fallbackPossible: VOICEPRINT_POSSIBLE_THRESHOLD
  };
}
function learnVoiceprintHandler(ctx, body) {
  const db = requireDb(ctx);
  const record = asRecord(body) ?? {};
  const speakerId = assertId(asString(record.speakerId), "\u53D1\u8A00\u4EBA id");
  const row = getMeetingSpeaker(db, speakerId);
  if (!row) throw new Error("\u627E\u4E0D\u5230\u8FD9\u4E2A\u53D1\u8A00\u4EBA");
  const vector = row.embedding ? decodeEmbedding(row.embedding, row.dim) : null;
  if (!vector) throw new Error("\u8FD9\u6761\u53D1\u8A00\u4EBA\u6CA1\u6709\u58F0\u7EB9\u6570\u636E\uFF1A\u8BC6\u522B\u670D\u52A1\u672A\u63D0\u4F9B\uFF0C\u6216\u8BE5\u6BB5\u97F3\u9891\u592A\u77ED");
  const participantId = asString(record.participantId).trim() || row.participant_id;
  if (!participantId) throw new Error("\u8BF7\u5148\u628A\u8FD9\u4E2A\u53D1\u8A00\u4EBA\u6307\u5B9A\u7ED9\u67D0\u4F4D\u53C2\u4F1A\u4EBA\uFF0C\u518D\u5F55\u5165\u58F0\u7EB9");
  const person = db.get("SELECT name FROM participants WHERE id = ?", [participantId]);
  const name = asString(record.name).trim() || person?.name || row.display_name || "\u672A\u547D\u540D";
  const model = asString(record.model).trim() || row.model || UNKNOWN_MODEL;
  const existing = listVoiceprints(db).find((item) => item.participant_id === participantId && item.model === model) ?? null;
  const base = existing ? decodeEmbedding(existing.embedding, existing.dim) : null;
  const merged = mergeEmbedding(base ? normalizeEmbedding(base) : null, existing?.samples ?? 0, vector);
  if (!merged) throw new Error("\u58F0\u7EB9\u5411\u91CF\u4E0D\u53EF\u7528\uFF08\u5168\u96F6\u6216\u7EF4\u5EA6\u4E0D\u4E00\u81F4\uFF09");
  const samples = (existing?.samples ?? 0) + 1;
  const saved = upsertVoiceprint(db, {
    id: existing?.id ?? "",
    participantId,
    name,
    model,
    embedding: Array.from(merged),
    samples,
    sourceMeetingId: row.meeting_id
  });
  return { voiceprint: toVoiceprint(saved), samples, merged: Boolean(existing) };
}
function deleteVoiceprintHandler(ctx, rawId) {
  const db = requireDb(ctx);
  const id = assertId(rawId, "\u58F0\u7EB9 id");
  const removed = deleteVoiceprint(db, id);
  if (!removed) throw new Error("\u627E\u4E0D\u5230\u8FD9\u4EFD\u58F0\u7EB9");
  return { deleted: true };
}
function voiceprintStatsHandler(ctx) {
  const db = requireDb(ctx);
  const rows = listVoiceprints(db);
  const byModel = /* @__PURE__ */ new Map();
  for (const row of rows) byModel.set(row.model, (byModel.get(row.model) ?? 0) + 1);
  return {
    voiceprints: rows.map(toVoiceprint),
    fallbackThreshold: VOICEPRINT_MATCH_THRESHOLD,
    models: [...byModel.entries()].map(([model, count]) => ({ model, count })),
    /** 库里条目是否都规范：用于排查「为什么匹配不上」。 */
    normalized: rows.every((row) => {
      const vector = decodeEmbedding(row.embedding, row.dim);
      const unit = vector ? normalizeEmbedding(vector) : null;
      return Boolean(unit);
    }),
    embeddingBytes: rows.reduce((sum, row) => sum + (row.embedding?.byteLength ?? 0), 0),
    encodedProbe: encodeEmbedding([0]).byteLength
  };
}

// service/handlers/diarize.ts
function readRecordings(ctx, body) {
  const db = requireDb(ctx);
  const meetingId = assertId(asString(body.meetingId), "\u4F1A\u8BAE id");
  writableMeeting(db, meetingId);
  const ids = asArray(body.recordings).map((item) => {
    const record = asRecord(item);
    return assertId(asString(record?.recordingId ?? item), "\u5F55\u97F3 id");
  }).filter((id, index, list) => list.indexOf(id) === index);
  if (!ids.length) throw new Error("\u6CA1\u6709\u53EF\u5206\u79BB\u8BF4\u8BDD\u4EBA\u7684\u5F55\u97F3");
  return { meetingId, recordingIds: ids };
}
function diarizeStartHandler(ctx, body) {
  const record = asRecord(body) ?? {};
  const { meetingId, recordingIds } = readRecordings(ctx, record);
  const db = requireDb(ctx);
  const endpoint = asString(record.endpoint).trim();
  if (!endpoint) throw new Error("\u6CA1\u6709\u914D\u7F6E\u8BF4\u8BDD\u4EBA\u5206\u79BB\u63A5\u53E3\u5730\u5740\uFF08\u5F55\u97F3\u5927\u6A21\u578B\u914D\u7F6E \u2192 \u8BF4\u8BDD\u4EBA\u5206\u79BB\uFF09");
  if (!transcriptionUrl(endpoint)) throw new Error(`\u8BF4\u8BDD\u4EBA\u5206\u79BB\u63A5\u53E3\u5730\u5740\u4E0D\u6B63\u786E\uFF1A${endpoint}`);
  const embedEndpoint = asString(record.embedEndpoint).trim();
  if (embedEndpoint && !embeddingUrl(embedEndpoint)) throw new Error(`\u58F0\u7EB9\u5411\u91CF\u5316\u63A5\u53E3\u5730\u5740\u4E0D\u6B63\u786E\uFF1A${embedEndpoint}`);
  const recordings = recordingIds.map((id) => {
    const audio = requireStoredAudio(ctx, db, id);
    const row = db.get("SELECT duration_ms FROM recordings WHERE id = ?", [id]);
    return { recordingId: audio.id, name: audio.name, path: audio.path, durationMs: row?.duration_ms ?? 0 };
  });
  return {
    diarization: startDiarization(
      {
        meetingId,
        endpoint,
        embedEndpoint,
        // 本地声纹聚类的门限：与认人共用「声纹规范值」，面板没传就用兜底值
        clusterThreshold: matchThreshold(record.threshold),
        model: asString(record.model).trim(),
        language: asString(record.language).trim(),
        // 非 WAV 音频要解码成 PCM 才能剪出发言人的语音，用的还是「录音程序」里那个 ffmpeg
        ffmpeg: ctx.settings.micRecorder,
        recordings
      },
      ctx.env
    ),
    meetingId
  };
}
function diarizeStatusHandler() {
  return { diarization: diarizationStatus() };
}
function diarizeCancelHandler() {
  return { diarization: cancelDiarization() };
}

// service/openchamber-providers.ts
var import_node_fs11 = require("node:fs");
var import_node_os2 = require("node:os");
var import_node_path10 = require("node:path");
var BUILTIN = {
  openai: { name: "OpenAI", baseUrl: "https://api.openai.com/v1", protocol: "openai" },
  anthropic: { name: "Anthropic", baseUrl: "https://api.anthropic.com", protocol: "anthropic" },
  openrouter: { name: "OpenRouter", baseUrl: "https://openrouter.ai/api/v1", protocol: "openai" },
  deepseek: { name: "DeepSeek", baseUrl: "https://api.deepseek.com/v1", protocol: "openai" },
  groq: { name: "Groq", baseUrl: "https://api.groq.com/openai/v1", protocol: "openai" },
  mistral: { name: "Mistral", baseUrl: "https://api.mistral.ai/v1", protocol: "openai" },
  xai: { name: "xAI", baseUrl: "https://api.x.ai/v1", protocol: "openai" },
  cerebras: { name: "Cerebras", baseUrl: "https://api.cerebras.ai/v1", protocol: "openai" },
  ollama: { name: "Ollama", baseUrl: "http://127.0.0.1:11434/v1", protocol: "openai" },
  lmstudio: { name: "LM Studio", baseUrl: "http://127.0.0.1:1234/v1", protocol: "openai" }
};
var anthropicBase = (raw) => raw.trim().replace(/\/+$/, "").replace(/\/v1$/, "");
var envPath = (name) => process.env[name]?.trim() ?? "";
function configCandidates() {
  const list = [];
  const explicit = envPath("OPENCODE_CONFIG");
  if (explicit) list.push(explicit);
  const dirs = [];
  const explicitDir = envPath("OPENCODE_CONFIG_DIR");
  if (explicitDir) dirs.push(explicitDir);
  const xdg = envPath("XDG_CONFIG_HOME");
  if (xdg) dirs.push((0, import_node_path10.join)(xdg, "opencode"));
  dirs.push((0, import_node_path10.join)((0, import_node_os2.homedir)(), ".config", "opencode"), (0, import_node_path10.join)((0, import_node_os2.homedir)(), ".opencode"));
  for (const name of ["APPDATA", "LOCALAPPDATA"]) {
    const base = envPath(name);
    if (base) dirs.push((0, import_node_path10.join)(base, "opencode"));
  }
  for (const dir of dirs) {
    list.push((0, import_node_path10.join)(dir, "opencode.json"), (0, import_node_path10.join)(dir, "opencode.jsonc"), (0, import_node_path10.join)(dir, "config.json"));
  }
  return list;
}
function authCandidates() {
  const list = [];
  const dirs = [];
  const xdg = envPath("XDG_DATA_HOME");
  if (xdg) dirs.push((0, import_node_path10.join)(xdg, "opencode"));
  dirs.push((0, import_node_path10.join)((0, import_node_os2.homedir)(), ".local", "share", "opencode"));
  for (const name of ["APPDATA", "LOCALAPPDATA"]) {
    const base = envPath(name);
    if (base) dirs.push((0, import_node_path10.join)(base, "opencode"));
  }
  for (const dir of dirs) list.push((0, import_node_path10.join)(dir, "auth.json"));
  return list;
}
var firstExisting2 = (candidates) => candidates.find((path) => (0, import_node_fs11.existsSync)(path)) ?? "";
function stripComments(text) {
  let out = "";
  let inString = false;
  let inLine = false;
  let inBlock = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    const next = text[index + 1];
    if (inLine) {
      if (char === "\n") {
        inLine = false;
        out += char;
      }
      continue;
    }
    if (inBlock) {
      if (char === "*" && next === "/") {
        inBlock = false;
        index += 1;
      }
      continue;
    }
    if (inString) {
      out += char;
      if (char === "\\") {
        out += next ?? "";
        index += 1;
        continue;
      }
      if (char === '"') inString = false;
      continue;
    }
    if (char === '"') {
      inString = true;
      out += char;
      continue;
    }
    if (char === "/" && next === "/") {
      inLine = true;
      index += 1;
      continue;
    }
    if (char === "/" && next === "*") {
      inBlock = true;
      index += 1;
      continue;
    }
    out += char;
  }
  return out;
}
function readJsonFile(path) {
  if (!path) return null;
  try {
    const text = (0, import_node_fs11.readFileSync)(path, "utf8");
    try {
      return JSON.parse(text);
    } catch {
      return JSON.parse(stripComments(text).replace(/,(\s*[}\]])/g, "$1"));
    }
  } catch {
    return null;
  }
}
var asRecord5 = (value) => typeof value === "object" && value !== null && !Array.isArray(value) ? value : null;
var asText4 = (value) => typeof value === "string" ? value.trim() : "";
function resolveEnvRef(value) {
  const matched = /^\{env:([A-Za-z_][A-Za-z0-9_]*)\}$/.exec(value.trim());
  if (!matched) return null;
  return envPath(matched[1]) || null;
}
function authKey(entry) {
  if (typeof entry === "string") return entry.trim();
  const record = asRecord5(entry);
  if (!record) return "";
  for (const key of ["key", "access", "apiKey", "token"]) {
    const value = record[key];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return "";
}
function protocolOf(id, pkg) {
  const lower = pkg.toLowerCase();
  if (lower.includes("anthropic") || lower.includes("claude")) return "anthropic";
  if (lower.includes("openai-compatible") || lower.includes("openai")) return "openai";
  if (id.toLowerCase().includes("anthropic") || id.toLowerCase().includes("claude")) return "anthropic";
  return "openai";
}
function modelsOf(entry) {
  const value = entry.models;
  if (Array.isArray(value)) {
    return value.map((item) => {
      const record2 = asRecord5(item);
      return typeof item === "string" ? item.trim() : asText4(record2?.modelID) || asText4(record2?.id) || asText4(record2?.name);
    }).filter(Boolean);
  }
  const record = asRecord5(value);
  if (!record) return [];
  const ids = [];
  for (const [key, item] of Object.entries(record)) {
    const itemRecord = asRecord5(item);
    const id = asText4(itemRecord?.modelID) || asText4(itemRecord?.id) || key.trim();
    if (id) ids.push(id);
  }
  return ids;
}
function baseUrlOf(entry, options) {
  const raw = asText4(options.baseURL) || asText4(options.baseUrl) || asText4(options.base_url) || asText4(entry.baseURL) || asText4(entry.baseUrl) || asText4(entry.base_url);
  return raw.replace(/\/+$/, "");
}
function configuredKey(options, entry) {
  const raw = asText4(options.apiKey) || asText4(options.apikey) || asText4(entry.apiKey) || asText4(entry.apikey);
  if (!raw) return { key: "", from: "" };
  const fromEnv = resolveEnvRef(raw);
  if (fromEnv) return { key: fromEnv, from: "env" };
  if (raw.startsWith("{")) return { key: "", from: "" };
  return { key: raw, from: "config" };
}
var cache2 = null;
var CACHE_MS2 = 3e3;
function snapshot(force = false) {
  if (!force && cache2 && Date.now() - cache2.at < CACHE_MS2) return cache2.value;
  const value = readSnapshot2();
  cache2 = { at: Date.now(), value };
  return value;
}
function discoverProviders(force = false) {
  return snapshot(force).discovery;
}
function providerTable(config) {
  return { ...asRecord5(config?.providers) ?? {}, ...asRecord5(config?.provider) ?? {} };
}
function readSnapshot2() {
  const configPath = firstExisting2(configCandidates());
  const authPath = firstExisting2(authCandidates());
  const config = readJsonFile(configPath);
  const auth = readJsonFile(authPath);
  const notes = [];
  if (!configPath && !authPath) {
    notes.push("\u6CA1\u6709\u627E\u5230 OpenCode \u7684\u914D\u7F6E\u6216\u9274\u6743\u6587\u4EF6\uFF1A\u8BF7\u5148\u5728 OpenChamber \u7684\u300C\u8BBE\u7F6E \u2192 \u670D\u52A1\u5546\u300D\u91CC\u6DFB\u52A0\u670D\u52A1\u5546\u3002");
  }
  const providerConfig = providerTable(config);
  const authMap = auth ?? {};
  const ids = /* @__PURE__ */ new Set([...Object.keys(providerConfig), ...Object.keys(authMap)]);
  const providers = [];
  const keys = /* @__PURE__ */ new Map();
  for (const id of ids) {
    const entry = asRecord5(providerConfig[id]) ?? {};
    const options = asRecord5(entry.settings) ?? asRecord5(entry.options) ?? {};
    const pkg = asText4(entry.npm) || asText4(entry.package);
    const builtin = BUILTIN[id];
    const protocol = protocolOf(id, pkg);
    if (protocol !== "openai" && protocol !== "anthropic") {
      notes.push(`\u670D\u52A1\u5546\u300C${asText4(entry.name) || id}\u300D\u7684\u534F\u8BAE\u6682\u4E0D\u652F\u6301\uFF08${pkg || "\u672A\u77E5"}\uFF09\uFF0C\u5DF2\u8DF3\u8FC7\u3002`);
      continue;
    }
    const baseUrl = baseUrlOf(entry, options) || (builtin?.protocol === protocol ? builtin.baseUrl : "");
    const name = asText4(entry.name) || builtin?.name || id;
    const direct = configuredKey(options, entry);
    let key = direct.key;
    let keyFrom = direct.from;
    if (!key && keyFrom !== "env") {
      const fromAuth = authKey(authMap[id]);
      if (fromAuth) {
        key = fromAuth;
        keyFrom = "auth";
      }
    }
    if (!baseUrl) {
      notes.push(`\u670D\u52A1\u5546\u300C${name}\u300D\u6CA1\u6709\u53EF\u7528\u7684\u63A5\u53E3\u5730\u5740\uFF0C\u5DF2\u8DF3\u8FC7\u3002`);
      continue;
    }
    if (key) keys.set(id, key);
    providers.push({
      id,
      name,
      baseUrl,
      protocol,
      hasKey: Boolean(key),
      models: modelsOf(entry),
      keyFrom
    });
  }
  providers.sort((left, right) => {
    if (left.hasKey !== right.hasKey) return left.hasKey ? -1 : 1;
    if (left.models.length !== right.models.length) return right.models.length - left.models.length;
    return left.name.localeCompare(right.name);
  });
  if (configPath && ids.size === 0) {
    notes.push("OpenCode \u914D\u7F6E\u91CC\u8FD8\u6CA1\u6709\u4EFB\u4F55\u670D\u52A1\u5546\uFF1A\u8BF7\u5148\u5728 OpenChamber \u7684\u300C\u8BBE\u7F6E \u2192 \u670D\u52A1\u5546\u300D\u91CC\u6DFB\u52A0\u3002");
  }
  const defaultModel = asText4(config?.model) || asText4(config?.small_model);
  return { discovery: { providers, defaultModel, configPath, authPath, notes }, keys };
}
function resolveProviderEndpoint(id) {
  const target = id.trim();
  if (!target) return null;
  const current = snapshot(true);
  const provider = current.discovery.providers.find((item) => item.id === target);
  if (!provider) return null;
  return {
    name: provider.name,
    baseUrl: provider.baseUrl,
    apiKey: current.keys.get(target) ?? "",
    protocol: provider.protocol
  };
}
function declaredModels(id) {
  const { providers } = discoverProviders();
  return providers.find((item) => item.id === id.trim())?.models ?? [];
}

// service/llm.ts
function normalizeBaseUrl(raw) {
  return raw.trim().replace(/\/+$/, "").replace(/\/chat\/completions$/, "").replace(/\/models$/, "").replace(/\/+$/, "");
}
function resolveEndpoint(llm) {
  if (llm.source === "host") {
    throw HttpError.badRequest("\u5F53\u524D\u7EAA\u8981\u6A21\u578B\u6765\u6E90\u662F OpenChamber \u5185\u7F6E\u6A21\u578B\uFF0C\u7531\u9762\u677F\u76F4\u63A5\u8BF7\u6C42\u5BBF\u4E3B\uFF0C\u4E0D\u7ECF\u672C\u5730\u670D\u52A1");
  }
  if (llm.source === "openchamber") {
    const providerId = llm.providerId.trim();
    if (!providerId) throw HttpError.badRequest("\u8FD8\u6CA1\u6709\u9009\u62E9 OpenChamber \u670D\u52A1\u5546\uFF0C\u8BF7\u5728\u300C\u7EAA\u8981\u6574\u7406\u8BBE\u7F6E\u300D\u91CC\u9009\u62E9");
    const provider = resolveProviderEndpoint(providerId);
    if (!provider) {
      throw HttpError.badRequest(
        `OpenChamber \u670D\u52A1\u5546\u300C${providerId}\u300D\u4E0D\u53EF\u7528\uFF1A\u8BF7\u786E\u8BA4\u5DF2\u5728 OpenChamber \u7684\u300C\u8BBE\u7F6E \u2192 \u670D\u52A1\u5546\u300D\u91CC\u914D\u7F6E\u597D\u5730\u5740\u4E0E\u5BC6\u94A5`
      );
    }
    const model2 = llm.model.trim();
    if (!model2) throw HttpError.badRequest(`\u8FD8\u6CA1\u6709\u4E3A\u670D\u52A1\u5546\u300C${provider.name}\u300D\u9009\u62E9\u6A21\u578B`);
    return {
      label: `OpenChamber \xB7 ${provider.name}`,
      baseUrl: provider.baseUrl,
      apiKey: provider.apiKey,
      protocol: provider.protocol,
      model: model2,
      temperature: llm.temperature,
      maxOutputTokens: llm.maxOutputTokens,
      timeoutMs: llm.timeoutMs
    };
  }
  const baseUrl = normalizeBaseUrl(llm.baseUrl);
  if (!baseUrl) throw HttpError.badRequest("\u8FD8\u6CA1\u6709\u914D\u7F6E\u7EAA\u8981\u6A21\u578B\u7684\u63A5\u53E3\u5730\u5740");
  const model = llm.model.trim();
  if (!model) throw HttpError.badRequest("\u8FD8\u6CA1\u6709\u914D\u7F6E\u7EAA\u8981\u6A21\u578B\u7684\u540D\u79F0");
  return {
    label: "\u81EA\u5B9A\u4E49\u7AEF\u70B9",
    baseUrl,
    apiKey: llm.apiKey.trim(),
    protocol: "openai",
    model,
    temperature: llm.temperature,
    maxOutputTokens: llm.maxOutputTokens,
    timeoutMs: llm.timeoutMs
  };
}
var chatUrl = (endpoint) => endpoint.protocol === "anthropic" ? `${anthropicBase(endpoint.baseUrl)}/v1/messages` : `${endpoint.baseUrl}/chat/completions`;
var modelsUrl = (endpoint) => endpoint.protocol === "anthropic" ? `${anthropicBase(endpoint.baseUrl)}/v1/models` : `${endpoint.baseUrl}/models`;
function headers(endpoint) {
  const result = { "content-type": "application/json" };
  const key = endpoint.apiKey.trim();
  if (!key) return result;
  if (endpoint.protocol === "anthropic") {
    result["x-api-key"] = key;
    result["anthropic-version"] = "2023-06-01";
    return result;
  }
  result.authorization = `Bearer ${key}`;
  return result;
}
async function request(endpoint, url, init, label) {
  let response;
  try {
    response = await fetch(url, {
      ...init,
      headers: { ...headers(endpoint), ...init.headers },
      signal: AbortSignal.timeout(Math.min(6e5, Math.max(5e3, endpoint.timeoutMs)))
    });
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new HttpError(502, "LLM_UNREACHABLE", `${label}\u5931\u8D25\uFF1A\u8FDE\u4E0D\u4E0A ${url}\uFF08${detail}\uFF09`);
  }
  const text = await response.text();
  if (!response.ok) {
    const detail = text.replace(/\s+/g, " ").trim().slice(0, 300);
    throw new HttpError(502, "LLM_HTTP_ERROR", `${label}\u5931\u8D25\uFF1A${url} \u8FD4\u56DE ${response.status}${detail ? ` \xB7 ${detail}` : ""}`);
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new HttpError(502, "LLM_BAD_RESPONSE", `${label}\u5931\u8D25\uFF1A${url} \u8FD4\u56DE\u4E86\u65E0\u6CD5\u89E3\u6790\u7684\u54CD\u5E94`);
  }
}
var asRecord6 = (value) => typeof value === "object" && value !== null ? value : null;
function anthropicText(payload) {
  const content = asRecord6(payload)?.content;
  if (!Array.isArray(content)) return "";
  return content.map((block) => {
    const record = asRecord6(block);
    return record && record.type === "text" && typeof record.text === "string" ? record.text : "";
  }).join("").trim();
}
async function chat(endpoint, messages, maxOutputTokens) {
  const maxTokens = maxOutputTokens ?? endpoint.maxOutputTokens;
  if (endpoint.protocol === "anthropic") {
    const system = messages.filter((item) => item.role === "system").map((item) => item.content).join("\n\n");
    const turns = messages.filter((item) => item.role !== "system").map((item) => ({ role: "user", content: item.content }));
    if (!turns.length) turns.push({ role: "user", content: " " });
    const payload2 = await request(
      endpoint,
      chatUrl(endpoint),
      {
        method: "POST",
        body: JSON.stringify({
          model: endpoint.model,
          system: system || void 0,
          messages: turns,
          temperature: endpoint.temperature,
          max_tokens: maxTokens
        })
      },
      "\u8C03\u7528\u7EAA\u8981\u6A21\u578B"
    );
    const text = anthropicText(payload2);
    if (!text) throw new HttpError(502, "LLM_EMPTY", "\u7EAA\u8981\u6A21\u578B\u8FD4\u56DE\u4E86\u7A7A\u5185\u5BB9");
    return text;
  }
  const payload = await request(
    endpoint,
    chatUrl(endpoint),
    {
      method: "POST",
      body: JSON.stringify({
        model: endpoint.model,
        messages,
        temperature: endpoint.temperature,
        max_tokens: maxTokens,
        stream: false
      })
    },
    "\u8C03\u7528\u7EAA\u8981\u6A21\u578B"
  );
  const choices = asRecord6(payload)?.choices;
  if (!Array.isArray(choices) || !choices.length) {
    throw new HttpError(502, "LLM_EMPTY", "\u7EAA\u8981\u6A21\u578B\u6CA1\u6709\u8FD4\u56DE\u4EFB\u4F55\u5019\u9009\u7ED3\u679C");
  }
  const content = asRecord6(asRecord6(choices[0])?.message)?.content;
  if (typeof content !== "string" || !content.trim()) {
    throw new HttpError(502, "LLM_EMPTY", "\u7EAA\u8981\u6A21\u578B\u8FD4\u56DE\u4E86\u7A7A\u5185\u5BB9");
  }
  return content.trim();
}
async function listEndpointModels(endpoint) {
  const payload = await request(endpoint, modelsUrl(endpoint), { method: "GET" }, "\u8BFB\u53D6\u6A21\u578B\u5217\u8868");
  const data = asRecord6(payload)?.data ?? asRecord6(payload)?.models;
  if (!Array.isArray(data)) return [];
  return data.map((item) => {
    const record = asRecord6(item);
    const id = typeof item === "string" ? item : record?.id ?? record?.name;
    return typeof id === "string" ? id.trim() : "";
  }).filter(Boolean);
}
async function listProviderModels(providerId) {
  const provider = resolveProviderEndpoint(providerId);
  if (!provider) return [];
  const endpoint = {
    label: `OpenChamber \xB7 ${provider.name}`,
    baseUrl: provider.baseUrl,
    apiKey: provider.apiKey,
    protocol: provider.protocol,
    model: "",
    temperature: 0,
    maxOutputTokens: 128,
    timeoutMs: 2e4
  };
  try {
    const models = await listEndpointModels(endpoint);
    if (models.length) return models;
  } catch {
  }
  return declaredModels(providerId);
}

// service/minutes.ts
var asText5 = (value) => typeof value === "string" ? value.trim() : "";
var asList = (value) => Array.isArray(value) ? value.map(asText5).filter(Boolean) : [];
function readVariables(raw) {
  const source = typeof raw === "object" && raw !== null ? raw : {};
  const transcript = asText5(source.transcript);
  if (!transcript) throw HttpError.badRequest("\u6CA1\u6709\u53EF\u7528\u7684\u9010\u5B57\u8BB0\u5F55\uFF0C\u65E0\u6CD5\u6574\u7406\u7EAA\u8981");
  const participants = asList(source.participants);
  return {
    transcript,
    title: asText5(source.title),
    date: asText5(source.date),
    location: asText5(source.location),
    participants,
    ownerNames: asList(source.ownerNames).length ? asList(source.ownerNames) : participants,
    separated: source.separated === true
  };
}
function contextLines(variables) {
  const lines = [`\u4F1A\u8BAE\u65F6\u95F4\uFF1A${variables.date || "\u672A\u77E5"}`];
  if (variables.location) lines.push(`\u4F1A\u8BAE\u5730\u70B9\uFF1A${variables.location}`);
  if (variables.participants.length) lines.push(`\u5DF2\u77E5\u53C2\u4F1A\u4EBA\uFF1A${variables.participants.join("\u3001")}`);
  return lines.join("\n");
}
var speakerRule = (variables) => variables.separated ? "\u8FD9\u573A\u4F1A\u8BAE\u5DF2\u7ECF\u505A\u4E86\u58F0\u7EB9\u5206\u79BB\uFF08\u53D1\u8A00\u4EBA\u7531\u58F0\u7EB9\u6807\u8BC6\uFF09\uFF0C\u8BF7\u53EA\u8F93\u51FA\u80FD\u786E\u8BA4\u59D3\u540D\u7684\u4EBA\uFF0C\u4E0D\u8981\u8F93\u51FA\u300C\u53D1\u8A00\u4EBA N\u300D\u8FD9\u7C7B\u5360\u4F4D\u540D\u3002" : "\u542C\u5230\u6709\u4EBA\u8BF4\u8BDD\u4F46\u65E0\u6CD5\u786E\u5B9A\u59D3\u540D\u65F6\uFF0C\u7528\u300C\u53D1\u8A00\u4EBA 1\u300D\u300C\u53D1\u8A00\u4EBA 2\u300D\u8FD9\u6837\u7684\u5360\u4F4D\u540D\u3002";
var ownerRule = (variables) => variables.ownerNames.length ? `\u53EF\u9009\u8D1F\u8D23\u4EBA\uFF1A${variables.ownerNames.join("\u3001")}` : "\u5F53\u524D\u6CA1\u6709\u5DF2\u77E5\u53C2\u4F1A\u4EBA\uFF0Cowner \u4E00\u5F8B\u7559\u7A7A\u3002";
function renderPrompt(template, values) {
  return template.replace(
    /\{\{\s*([a-zA-Z_][a-zA-Z0-9_]*)\s*\}\}/g,
    (match, key) => key in values ? values[key] : match
  );
}
function templateValues(variables) {
  return {
    context: contextLines(variables),
    transcript: variables.transcript,
    title: variables.title || "\u672A\u547D\u540D\u4F1A\u8BAE",
    date: variables.date,
    location: variables.location,
    participants: variables.participants.join("\u3001"),
    speakerRule: speakerRule(variables),
    ownerRule: ownerRule(variables)
  };
}
function renderMessages(prompts, kind, variables) {
  const pair = prompts[kind];
  if (!pair.user.trim()) throw HttpError.badRequest(`\u300C${kind}\u300D\u7684\u7528\u6237\u63D0\u793A\u8BCD\u4E3A\u7A7A\uFF0C\u8BF7\u5148\u5728\u8BBE\u7F6E\u91CC\u8865\u5168`);
  return { system: pair.system, user: renderPrompt(pair.user, templateValues(variables)) };
}
async function runPrompt(config, prompts, kind, variables) {
  const endpoint = resolveEndpoint(config);
  const messages = renderMessages(prompts, kind, variables);
  return chat(endpoint, [
    { role: "system", content: messages.system },
    { role: "user", content: messages.user }
  ]);
}

// service/handlers/minutes.ts
var isPromptKind = (value) => PROMPT_KINDS.includes(value);
function readKind(kind) {
  if (!isPromptKind(kind)) throw HttpError.badRequest(`kind \u53EA\u80FD\u662F ${PROMPT_KINDS.join(" / ")} \u4E4B\u4E00`);
  return kind;
}
function getLlmProviders(query) {
  const discovery = discoverProviders(query.get("refresh") === "1");
  return {
    ok: true,
    providers: discovery.providers,
    defaultModel: discovery.defaultModel,
    configPath: discovery.configPath,
    authPath: discovery.authPath,
    notes: discovery.notes
  };
}
async function postMinutesGenerate(ctx, body) {
  const record = typeof body === "object" && body !== null ? body : {};
  const kind = readKind(typeof record.kind === "string" ? record.kind : "");
  const variables = readVariables(record.variables);
  const config = ctx.settings.llm;
  const text = await runPrompt(config, ctx.settings.prompts, kind, variables);
  return { ok: true, kind, model: config.model, source: config.source, text };
}
function postMinutesRender(ctx, body) {
  const record = typeof body === "object" && body !== null ? body : {};
  const kind = readKind(typeof record.kind === "string" ? record.kind : "");
  const variables = readVariables(record.variables);
  const messages = renderMessages(ctx.settings.prompts, kind, variables);
  return { ok: true, kind, ...messages };
}
async function getLlmModels(ctx, query) {
  const providerId = (query.get("provider") ?? "").trim();
  if (providerId) {
    const models2 = await listProviderModels(providerId);
    return { ok: true, providerId, baseUrl: "", models: models2 };
  }
  const endpoint = resolveEndpoint(ctx.settings.llm);
  const models = await listEndpointModels(endpoint);
  return { ok: true, providerId: "", baseUrl: endpoint.baseUrl, models };
}
async function postLlmTest(ctx) {
  const endpoint = resolveEndpoint(ctx.settings.llm);
  const started = Date.now();
  const reply = await chat(endpoint, [{ role: "user", content: "\u8BF7\u53EA\u56DE\u590D\uFF1AOK" }], 16);
  return {
    ok: true,
    model: endpoint.model,
    baseUrl: endpoint.baseUrl,
    source: ctx.settings.llm.source,
    label: endpoint.label,
    reply: reply.slice(0, 120),
    elapsedMs: Date.now() - started
  };
}

// service/minutes-template.ts
var import_node_fs12 = require("node:fs");
var import_node_path11 = require("node:path");
var import_node_zlib = require("node:zlib");

// service/docx-layout.ts
var DEFAULT_SIZE = 10;
var TWIPS = 20;
var HALF_POINT = 2;
var EIGHTH_POINT = 8;
var SINGLE_LINE_RATIO = 1.3;
var unescapeXml = (text) => text.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#x([0-9a-fA-F]+);/g, (_match, hex) => String.fromCodePoint(Number.parseInt(hex, 16))).replace(/&#(\d+);/g, (_match, digits) => String.fromCodePoint(Number.parseInt(digits, 10))).replace(/&amp;/g, "&");
var escapeXml = (text) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
var TAG = /<(\/?)([A-Za-z0-9:._-]+)((?:"[^"]*"|[^>"])*?)(\/?)>/g;
function attrOf(attrs, name) {
  const match = new RegExp(`(?:^|\\s)${name.replace(/[:.]/g, "\\$&")}="([^"]*)"`).exec(attrs);
  return match ? match[1] : null;
}
var intOf = (value) => {
  if (!value) return null;
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : null;
};
var isOff = (value) => value === "0" || value === "false" || value === "off";
function tokenize(xml) {
  const tokens = [];
  let cursor = 0;
  for (const match of xml.matchAll(TAG)) {
    const at = match.index ?? 0;
    if (at > cursor) tokens.push({ kind: "text", text: xml.slice(cursor, at) });
    cursor = at + match[0].length;
    const name = match[2];
    if (match[1] === "/") {
      tokens.push({ kind: "close", name });
      continue;
    }
    tokens.push({ kind: "open", name, attrs: match[3] ?? "", selfClosing: match[4] === "/" });
  }
  return tokens;
}
function elementRange(tokens, start) {
  const open = tokens[start];
  if (!open || open.kind !== "open" || open.selfClosing) return { start, end: start };
  let depth = 0;
  for (let index = start; index < tokens.length; index += 1) {
    const token = tokens[index];
    if (token.kind === "open" && token.name === open.name && !token.selfClosing) depth += 1;
    else if (token.kind === "close" && token.name === open.name) {
      depth -= 1;
      if (depth === 0) return { start, end: index };
    }
  }
  return { start, end: tokens.length - 1 };
}
function findChild(tokens, range, name) {
  let depth = 0;
  for (let index = range.start + 1; index < range.end; index += 1) {
    const token = tokens[index];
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
var colorOf = (value) => !value || value === "auto" ? null : value.toLowerCase();
function readBorder(attrs) {
  const style = attrOf(attrs, "w:val");
  if (!style || style === "nil" || style === "none") return null;
  const eighths = intOf(attrOf(attrs, "w:sz")) ?? 4;
  return { width: Math.max(eighths / EIGHTH_POINT, 0.25), color: colorOf(attrOf(attrs, "w:color")) };
}
function readRunProps(tokens, range) {
  const props = {};
  for (let index = range.start + 1; index < range.end; index += 1) {
    const token = tokens[index];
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
function readParaProps(tokens, range) {
  const props = {};
  for (let index = range.start + 1; index < range.end; index += 1) {
    const token = tokens[index];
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
function readTableProps(tokens, range) {
  const props = {};
  for (let index = range.start + 1; index < range.end; index += 1) {
    const token = tokens[index];
    if (token.kind !== "open") continue;
    if (token.name === "w:tblStyle") props.styleId = attrOf(token.attrs, "w:val") ?? void 0;
    else if (token.name === "w:tblInd") {
      const value = intOf(attrOf(token.attrs, "w:w"));
      if (value !== null && attrOf(token.attrs, "w:type") !== "pct") props.indent = value / TWIPS;
    } else if (token.name === "w:tblBorders") props.borders = readBorderSet(tokens, elementRange(tokens, index));
    else if (token.name === "w:tblCellMar") props.padding = readCellMar(tokens, elementRange(tokens, index));
  }
  return props;
}
var borderName = (name) => {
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
function readBorderSet(tokens, range) {
  const set = {};
  for (let index = range.start + 1; index < range.end; index += 1) {
    const token = tokens[index];
    if (token.kind !== "open") continue;
    const name = borderName(token.name);
    if (name) set[name] = readBorder(token.attrs);
  }
  return set;
}
function readCellMar(tokens, range) {
  const mar = {};
  for (let index = range.start + 1; index < range.end; index += 1) {
    const token = tokens[index];
    if (token.kind !== "open") continue;
    const name = borderName(token.name);
    if (!name || name.startsWith("inside")) continue;
    const value = intOf(attrOf(token.attrs, "w:w"));
    if (value !== null && attrOf(token.attrs, "w:type") !== "pct") mar[name] = value / TWIPS;
  }
  return mar;
}
var emptyStyles = () => ({
  defaultRun: {},
  defaultParagraphRun: {},
  defaultParagraph: {},
  defaultTable: {},
  byId: /* @__PURE__ */ new Map()
});
function mergeProps(base, patch) {
  const out = { ...base };
  for (const [key, value] of Object.entries(patch)) {
    if (value !== void 0) out[key] = value;
  }
  return out;
}
function parseStyles(stylesXml) {
  const styles = emptyStyles();
  if (!stylesXml) return styles;
  const tokens = tokenize(stylesXml);
  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index];
    if (token.kind !== "open" || token.name !== "w:style") continue;
    const range = elementRange(tokens, index);
    const id = attrOf(token.attrs, "w:styleId");
    const type = attrOf(token.attrs, "w:type") ?? "paragraph";
    const isDefault = attrOf(token.attrs, "w:default") === "1";
    if (!id) continue;
    const def = {};
    const basedOn = findChild(tokens, range, "w:basedOn");
    if (basedOn >= 0) {
      const token2 = tokens[basedOn];
      def.basedOn = token2.kind === "open" ? attrOf(token2.attrs, "w:val") ?? void 0 : void 0;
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
function styleChain(styles, id, pick2) {
  const chain = [];
  const seen = /* @__PURE__ */ new Set();
  let current = id;
  while (current && !seen.has(current)) {
    seen.add(current);
    const def = styles.byId.get(current);
    if (!def) break;
    const value = pick2(def);
    if (value) chain.unshift(value);
    current = def.basedOn;
  }
  return chain;
}
var PAGE_FIELD = "";
var TOTAL_PAGES_FIELD = "";
var PAGE_BREAK = "";
var DEFAULT_PADDING = { top: 0, left: 5.4, bottom: 0, right: 5.4 };
function toRun2(text, props) {
  return {
    text,
    bold: props.bold === true,
    italic: props.italic === true,
    underline: props.underline === true,
    size: props.size && props.size > 0 ? props.size : DEFAULT_SIZE,
    color: props.color ?? null,
    font: props.font ?? ""
  };
}
function resolveRun(styles, base, chain, direct) {
  let out = mergeProps(mergeProps(styles.defaultRun, styles.defaultParagraphRun), base);
  for (const props of chain) out = mergeProps(out, props);
  return mergeProps(out, direct);
}
function boxAlignOf(tokens, range) {
  for (let index = range.start; index <= range.end; index += 1) {
    const token = tokens[index];
    if (token.kind !== "open" || token.name !== "wp:align") continue;
    const next = tokens[index + 1];
    const value = next && next.kind === "text" ? next.text.trim() : "";
    if (value === "left" || value === "center" || value === "right") return value;
  }
  return null;
}
function parseRuns(tokens, range, base, ctx) {
  const runs = [];
  let current = {};
  let runStyle;
  let text = "";
  let insideText = false;
  let insideInstr = false;
  let fieldCode = null;
  let fieldResult = false;
  const flush = () => {
    if (!text) return;
    const chain = styleChain(ctx.styles, runStyle, (def) => def.rPr);
    runs.push(toRun2(text, resolveRun(ctx.styles, base, chain, current)));
    text = "";
  };
  for (let index = range.start + 1; index < range.end; index += 1) {
    const token = tokens[index];
    if (token.kind === "text") {
      if (insideInstr && fieldCode !== null) fieldCode += unescapeXml(token.text);
      else if (insideText && !fieldResult) text += unescapeXml(token.text);
      continue;
    }
    if (token.kind === "open") {
      switch (token.name) {
        case "w:r":
          current = {};
          runStyle = void 0;
          break;
        case "w:rPr": {
          const inner = elementRange(tokens, index);
          current = readRunProps(tokens, inner);
          index = inner.end;
          break;
        }
        case "w:rStyle":
          runStyle = attrOf(token.attrs, "w:val") ?? void 0;
          break;
        case "w:t":
          insideText = true;
          break;
        case "w:tab":
          text += "	";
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
              blocks: parseBlocks(tokens, { i: inner.start }, "w:txbxContent", ctx)
            });
          }
          index = inner.end;
          break;
        }
        case "w:drawing":
        case "w:pict":
        case "w:object": {
          if (ctx.collectBoxes) {
            const align = boxAlignOf(tokens, elementRange(tokens, index));
            if (align) ctx.pendingBoxAlign = align;
          }
          break;
        }
        case "mc:Fallback": {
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
function parseParagraph(tokens, cursor, ctx) {
  const range = elementRange(tokens, cursor.i);
  cursor.i = range.end + 1;
  const pPrIndex = findChild(tokens, range, "w:pPr");
  let direct = {};
  let markRun = {};
  if (pPrIndex >= 0) {
    const pPrRange = elementRange(tokens, pPrIndex);
    direct = readParaProps(tokens, pPrRange);
    const markIndex = findChild(tokens, pPrRange, "w:rPr");
    if (markIndex >= 0) markRun = readRunProps(tokens, elementRange(tokens, markIndex));
  }
  let props = { ...ctx.styles.defaultParagraph };
  for (const chain of styleChain(ctx.styles, direct.styleId, (def) => def.pPr)) props = mergeProps(props, chain);
  props = mergeProps(props, direct);
  let base = {};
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
    lineHeight: lineRule === "single" ? null : (props.line ?? 0) / TWIPS,
    lineRule,
    lineMultiple: lineRule === "single" && props.lineRule === "auto" && props.line ? props.line / 240 : 1,
    snapToGrid: props.snapToGrid !== false,
    pageBreakBefore: props.pageBreakBefore === true
  };
}
function parseCell(tokens, cursor, ctx) {
  const range = elementRange(tokens, cursor.i);
  cursor.i = range.end + 1;
  let span = 1;
  let merged = false;
  let width = 0;
  let vAlign = "top";
  let borders = {};
  let padding = {};
  const tcPrIndex = findChild(tokens, range, "w:tcPr");
  if (tcPrIndex >= 0) {
    const tcPrRange = elementRange(tokens, tcPrIndex);
    for (let index = tcPrRange.start + 1; index < tcPrRange.end; index += 1) {
      const token = tokens[index];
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
function parseRow(tokens, cursor, ctx, gridCols) {
  const range = elementRange(tokens, cursor.i);
  cursor.i = range.end + 1;
  let height = null;
  let exactHeight = false;
  const trPrIndex = findChild(tokens, range, "w:trPr");
  if (trPrIndex >= 0) {
    const trPrRange = elementRange(tokens, trPrIndex);
    for (let index = trPrRange.start + 1; index < trPrRange.end; index += 1) {
      const token = tokens[index];
      if (token.kind !== "open" || token.name !== "w:trHeight") continue;
      const value = intOf(attrOf(token.attrs, "w:val"));
      if (value) height = value / TWIPS;
      exactHeight = attrOf(token.attrs, "w:hRule") === "exact";
    }
  }
  const cells = [];
  let column = 0;
  for (let index = range.start + 1; index < range.end; index += 1) {
    const token = tokens[index];
    if (token.kind !== "open" || token.name !== "w:tc") continue;
    const cellCursor = { i: index };
    const cell = parseCell(tokens, cellCursor, ctx);
    let gridWidth = 0;
    for (let step = 0; step < cell.span; step += 1) gridWidth += gridCols[column + step] ?? 0;
    cell.width = gridWidth || cell.width;
    column += cell.span;
    cells.push(cell);
    index = cellCursor.i - 1;
  }
  return { height, exactHeight, cells };
}
function parseTable(tokens, cursor, ctx) {
  const range = elementRange(tokens, cursor.i);
  cursor.i = range.end + 1;
  let props = { ...ctx.styles.defaultTable };
  const tblPrIndex = findChild(tokens, range, "w:tblPr");
  if (tblPrIndex >= 0) {
    const direct = readTableProps(tokens, elementRange(tokens, tblPrIndex));
    for (const chain of styleChain(ctx.styles, direct.styleId, (def) => def.tblPr)) props = mergeProps(props, chain);
    props = mergeProps(props, direct);
  }
  const gridCols = [];
  const gridIndex = findChild(tokens, range, "w:tblGrid");
  if (gridIndex >= 0) {
    const gridRange = elementRange(tokens, gridIndex);
    for (let index = gridRange.start + 1; index < gridRange.end; index += 1) {
      const token = tokens[index];
      if (token.kind !== "open" || token.name !== "w:gridCol") continue;
      const value = intOf(attrOf(token.attrs, "w:w"));
      if (value) gridCols.push(value / TWIPS);
    }
  }
  const rows = [];
  for (let index = range.start + 1; index < range.end; index += 1) {
    const token = tokens[index];
    if (token.kind !== "open" || token.name !== "w:tr") continue;
    const rowCursor = { i: index };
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
      right: props.padding?.right ?? DEFAULT_PADDING.right
    },
    rows
  };
}
function parseBlocks(tokens, cursor, end, ctx) {
  const blocks = [];
  while (cursor.i < tokens.length) {
    const token = tokens[cursor.i];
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
function parsePageSetup(tokens, range) {
  const page = {
    width: 595.28,
    height: 841.89,
    marginTop: 72,
    marginRight: 90,
    marginBottom: 72,
    marginLeft: 90,
    header: 45,
    footer: 49.6,
    gridPitch: null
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
function parseHeaderFooter(xml, root, styles) {
  const ctx = { styles, boxes: [], collectBoxes: true, pendingBoxAlign: "left" };
  const tokens = tokenize(xml);
  const blocks = parseBlocks(tokens, { i: 0 }, root, ctx);
  return { blocks, boxes: ctx.boxes };
}
function parseDocx(parts) {
  const styles = parseStyles(parts.styles ?? "");
  const ctx = { styles, boxes: [], collectBoxes: false, pendingBoxAlign: "left" };
  const tokens = tokenize(parts.document);
  if (!tokens.length) throw HttpError.badRequest("\u6A21\u677F\u7684\u6B63\u6587\uFF08word/document.xml\uFF09\u4E3A\u7A7A\u6216\u65E0\u6CD5\u89E3\u6790");
  const blocks = parseBlocks(tokens, { i: 0 }, "", ctx);
  let pageIndex = -1;
  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index];
    if (token.kind === "open" && token.name === "w:sectPr") pageIndex = index;
  }
  const page = pageIndex >= 0 ? parsePageSetup(tokens, elementRange(tokens, pageIndex)) : parsePageSetup(tokens, { start: 0, end: -1 });
  const headerXml = parts.headers?.[0];
  const footerXml = parts.footers?.[0];
  return {
    page,
    blocks,
    header: headerXml ? parseHeaderFooter(headerXml, "w:hdr", styles) : null,
    footer: footerXml ? parseHeaderFooter(footerXml, "w:ftr", styles) : null
  };
}

// service/pdf.ts
var UPPER_WIDTH = [667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611];
var LOWER_WIDTH = [556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500];
var OTHER_WIDTH = {
  32: 278,
  33: 278,
  34: 355,
  35: 556,
  36: 556,
  37: 889,
  38: 667,
  39: 191,
  40: 333,
  41: 333,
  42: 389,
  43: 584,
  44: 278,
  45: 333,
  46: 278,
  47: 278,
  58: 278,
  59: 278,
  60: 584,
  61: 584,
  62: 584,
  63: 556,
  64: 1015,
  91: 278,
  92: 278,
  93: 278,
  94: 469,
  95: 556,
  96: 333,
  123: 334,
  124: 260,
  125: 334,
  126: 584
};
var usesHelvetica = (code) => code >= 32 && code <= 126 || code >= 160 && code <= 255;
function charWidth(code, size) {
  if (!usesHelvetica(code)) return size;
  if (code >= 48 && code <= 57) return 556 / 1e3 * size;
  if (code >= 65 && code <= 90) return (UPPER_WIDTH[code - 65] ?? 667) / 1e3 * size;
  if (code >= 97 && code <= 122) return (LOWER_WIDTH[code - 97] ?? 556) / 1e3 * size;
  return (OTHER_WIDTH[code] ?? 556) / 1e3 * size;
}
var textWidth = (text, size) => Array.from(text).reduce((sum, char) => sum + charWidth(char.codePointAt(0) ?? 0, size), 0);
var BASELINE_RATIO = 0.8;
var escapeLiteral = (text) => text.replace(/[\\()]/g, (char) => `\\${char}`);
function hexOf(text) {
  let hex = "";
  for (let index = 0; index < text.length; index += 1) hex += text.charCodeAt(index).toString(16).padStart(4, "0");
  return hex;
}
var rgbOf = (color) => {
  if (!color || color.length < 6) return [0, 0, 0];
  const value = Number.parseInt(color.slice(0, 6), 16);
  if (!Number.isFinite(value)) return [0, 0, 0];
  return [(value >> 16 & 255) / 255, (value >> 8 & 255) / 255, (value & 255) / 255];
};
var colorOp = (color, stroke) => {
  const [red, green, blue] = rgbOf(color);
  return `${red.toFixed(3)} ${green.toFixed(3)} ${blue.toFixed(3)} ${stroke ? "RG" : "rg"}`;
};
function drawText(text, size, x, y, style) {
  if (!text) return "";
  const parts = [colorOp(style.color, false)];
  parts.push(`${style.italic ? "1 0 0.25 1" : "1 0 0 1"} ${x.toFixed(2)} ${y.toFixed(2)} Tm`);
  if (style.bold) parts.push(`2 Tr ${(size * 0.03).toFixed(2)} w`);
  let font = "";
  let buffer = "";
  const flush = () => {
    if (!buffer) return;
    parts.push(`/${font} ${size} Tf`);
    parts.push(font === "F1" ? `(${escapeLiteral(buffer)}) Tj` : `<${hexOf(buffer)}> Tj`);
    buffer = "";
  };
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0;
    const next = code > 65535 || !usesHelvetica(code) ? "F2" : "F1";
    if (font && next !== font) flush();
    font = next;
    buffer += code > 65535 ? "?" : char;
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
var lineOp = (x1, y1, x2, y2, width, color) => `${colorOp(color, true)} ${width.toFixed(2)} w ${x1.toFixed(2)} ${y1.toFixed(2)} m ${x2.toFixed(2)} ${y2.toFixed(2)} l S`;
var PageCanvas = class {
  constructor(page) {
    this.page = page;
    this.cursor = page.height - page.marginTop;
  }
  pages = [];
  ops = [];
  cursor;
  get left() {
    return this.page.marginLeft;
  }
  get right() {
    return this.page.width - this.page.marginRight;
  }
  get width() {
    return this.right - this.left;
  }
  get bottom() {
    return this.page.marginBottom;
  }
  get y() {
    return this.cursor;
  }
  push(op) {
    if (op) this.ops.push(op);
  }
  moveTo(y) {
    this.cursor = y;
  }
  advance(height) {
    this.cursor -= height;
  }
  newPage() {
    this.pages.push(this.ops.join("\n"));
    this.ops = [];
    this.cursor = this.page.height - this.page.marginTop;
  }
  /** 这一块放不下就换页；返回是否换了页。 */
  ensure(height) {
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
  finish(render) {
    this.pages.push(this.ops.join("\n"));
    const total = this.pages.length;
    return this.pages.map((content, index) => {
      return [render.header(index + 1, total), content, render.footer(index + 1, total)].filter((part) => part !== "").join("\n");
    });
  }
};
var TAB_STOP = 21;
function atomize(paragraph, resolve3) {
  const atoms = [];
  for (const run2 of paragraph.runs) {
    const base = { size: run2.size, bold: run2.bold, italic: run2.italic, underline: run2.underline, color: run2.color };
    let word = "";
    const flushWord = () => {
      if (!word) return;
      atoms.push({ text: word, width: textWidth(word, run2.size), kind: "text", ...base });
      word = "";
    };
    for (const char of resolve3(run2.text)) {
      const code = char.codePointAt(0) ?? 0;
      if (char === "\n") {
        flushWord();
        atoms.push({ text: "", width: 0, kind: "break", ...base });
      } else if (char === PAGE_BREAK) {
        flushWord();
        atoms.push({ text: "", width: 0, kind: "page", ...base });
      } else if (char === "	") {
        flushWord();
        atoms.push({ text: "", width: 0, kind: "tab", ...base });
      } else if (char === " ") {
        flushWord();
        atoms.push({ text: char, width: charWidth(32, run2.size), kind: "space", ...base });
      } else if (usesHelvetica(code)) {
        word += char;
      } else {
        flushWord();
        atoms.push({ text: char, width: charWidth(code, run2.size), kind: "text", ...base });
      }
    }
    flushWord();
  }
  return atoms;
}
function lineHeightOf(paragraph, maxSize, page) {
  const natural = maxSize * SINGLE_LINE_RATIO * paragraph.lineMultiple;
  if (paragraph.lineRule === "exact") return paragraph.lineHeight ?? natural;
  if (paragraph.lineRule === "atLeast") return Math.max(paragraph.lineHeight ?? 0, natural);
  if (paragraph.snapToGrid && page.gridPitch) {
    const pitch = page.gridPitch;
    return Math.max(pitch, Math.ceil(natural / pitch - 1e-6) * pitch);
  }
  return natural;
}
function layoutParagraph(paragraph, width, page, resolve3) {
  const atoms = atomize(paragraph, resolve3);
  const available = Math.max(width - paragraph.indentLeft - paragraph.indentRight, 8);
  const availableFirst = Math.max(available - paragraph.indentFirst, 8);
  const lines = [];
  let current = [];
  let currentWidth = 0;
  let first = true;
  let pageBreak = false;
  const flush = (forced) => {
    while (current.length && current[current.length - 1].kind === "space") {
      currentWidth -= current[current.length - 1].width;
      current.pop();
    }
    const maxSize = Math.max(paragraph.size, ...current.map((atom) => atom.size));
    lines.push({
      atoms: current,
      indent: paragraph.indentLeft + (first ? paragraph.indentFirst : 0),
      height: lineHeightOf(paragraph, maxSize, page),
      width: currentWidth,
      forced,
      pageBreak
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
      if (atom.kind === "space") continue;
    }
    current.push(atom);
    currentWidth += atom.width;
  }
  flush(false);
  return lines;
}
function drawLine(line, left, width, baseline, align, isLast) {
  const start = left + line.indent;
  const avail = Math.max(width - line.indent, 8);
  let x = start;
  if (align === "center") x = start + Math.max(0, (avail - line.width) / 2);
  else if (align === "right") x = start + Math.max(0, avail - line.width);
  const justify = align === "both" && !isLast && !line.forced && line.width < avail;
  const gaps = justify ? Math.max(line.atoms.length - 1, 1) : 0;
  const extra = justify ? (avail - line.width) / gaps : 0;
  const parts = [];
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
          color: atom.color
        })
      );
    }
    x += atom.width;
    drawn += 1;
    if (justify && drawn < line.atoms.length) x += extra;
  }
  return parts.filter((part) => part !== "").join("\n");
}
function paragraphItems(paragraph, width, page, resolve3) {
  const lines = layoutParagraph(paragraph, width, page, resolve3);
  return lines.map((line, index) => {
    const isLast = index === lines.length - 1;
    const spaceAfter = isLast ? paragraph.spaceAfter : 0;
    return {
      height: line.height + spaceAfter,
      width: Math.min(line.indent + line.width, width),
      pageBreak: line.pageBreak,
      draw: (left, top) => drawLine(line, left, width, top - line.height * BASELINE_RATIO, paragraph.align, isLast)
    };
  });
}
function cellItems(cell, width, page, resolve3) {
  const items = [];
  for (const block of cell.blocks) {
    if (block.kind === "paragraph") {
      items.push(...paragraphItems(block, width, page, resolve3));
      continue;
    }
    const height = block.rows.reduce((sum, row) => sum + layoutRow(row, block, width, page, resolve3).height, 0);
    items.push({
      height,
      width,
      draw: (left, top) => {
        const ops = [];
        let cursor = top;
        const sink = {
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
          newPage: () => void 0
        };
        drawTable(sink, block, left, width, resolve3, false);
        return ops.join("\n");
      }
    });
  }
  return items;
}
var paddingOf = (cell, table) => ({
  top: cell.padding.top ?? table.padding.top,
  left: cell.padding.left ?? table.padding.left,
  bottom: cell.padding.bottom ?? table.padding.bottom,
  right: cell.padding.right ?? table.padding.right
});
var emptyLineHeight = (page) => page.gridPitch ?? 12 * SINGLE_LINE_RATIO;
function cellWidthOf(cell, table, column, available, columns) {
  if (table.widths.length) {
    let sum = 0;
    for (let step = 0; step < cell.span; step += 1) {
      sum += table.widths[Math.min(column + step, table.widths.length - 1)] ?? 0;
    }
    if (sum > 0) return sum;
  }
  return cell.width || Math.max(available, 40) / Math.max(columns, 1) * cell.span;
}
function layoutRow(row, table, available, page, resolve3) {
  const columns = Math.max(...row.cells.map((cell) => cell.span), 1);
  const cells = [];
  let offset = 0;
  let contentHeight = 0;
  let column = 0;
  for (const cell of row.cells) {
    const width = cellWidthOf(cell, table, column, available, columns);
    const padding = paddingOf(cell, table);
    const inner = Math.max(width - padding.left - padding.right, 4);
    const items = cell.merged ? [] : cellItems(cell, inner, page, resolve3);
    const height2 = padding.top + items.reduce((sum, item) => sum + item.height, 0) + padding.bottom;
    cells.push({ cell, offset, width, padding, items, contentHeight: height2 });
    contentHeight = Math.max(contentHeight, height2);
    offset += width;
    column += cell.span;
  }
  const minimum = row.exactHeight ? 0 : row.height ?? 0;
  const height = Math.max(contentHeight, minimum, contentHeight === 0 && minimum === 0 ? emptyLineHeight(page) : 0);
  return { cells, height };
}
function borderFor(cell, table, side, outer) {
  if (side in cell.borders) return cell.borders[side] ?? null;
  const key = outer ? side : side === "top" || side === "bottom" ? "insideH" : "insideV";
  return table.borders[key] ?? null;
}
function takeItems(items, from, limit) {
  let height = 0;
  let count = 0;
  for (let index = from; index < items.length; index += 1) {
    const item = items[index];
    if (count > 0 && height + item.height > limit) break;
    height += item.height;
    count += 1;
    if (height >= limit) break;
  }
  return { count, height };
}
function drawTable(sink, table, left, width, resolve3, paginate) {
  const page = sink.page;
  const tableLeft = left + table.indent;
  const fullPage = page.height - page.marginTop - page.marginBottom;
  const rows = table.rows.map((row) => layoutRow(row, table, width, page, resolve3));
  rows.forEach((row, rowIndex) => {
    const firstRow = rowIndex === 0;
    const lastRow = rowIndex === rows.length - 1;
    const cursors = row.cells.map(() => 0);
    const allDrawn = () => row.cells.every((cell, index) => cursors[index] >= cell.items.length);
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
        available = Math.max(remaining, 0.1);
      } else {
        const atPageTop = sink.y >= page.height - page.marginTop - 0.01;
        if (remaining > available && remaining <= fullPage && !atPageTop) {
          sink.newPage();
          continue;
        }
      }
      const top = sink.y;
      const takes = row.cells.map(
        (cell, index) => takeItems(cell.items, cursors[index], remaining > 0.01 ? Math.min(remaining, available) : available)
      );
      const contentHeight = Math.max(0, ...takes.map((take) => take.height));
      const blockHeight = Math.max(remaining > 0.01 ? Math.min(remaining, available) : 0.1, contentHeight, 0.1);
      const isLastChunk = remaining <= blockHeight + 0.01;
      const single = firstChunk && isLastChunk;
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
              lineOp(tableLeft + cell.offset, top, tableLeft + cell.offset + cell.width, top, topBorder.width, topBorder.color)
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
                bottomBorder.color
              )
            );
          }
        }
      });
      row.cells.forEach((cell, index) => {
        const take = takes[index];
        if (take.count === 0) return;
        const extra = single ? Math.max(row.height - cell.contentHeight, 0) : 0;
        const ratio = cell.cell.vAlign === "center" ? 0.5 : cell.cell.vAlign === "bottom" ? 1 : 0;
        let y = top - extra * ratio - cell.padding.top;
        const cellLeft = tableLeft + cell.offset + cell.padding.left;
        for (let step = cursors[index]; step < cursors[index] + take.count; step += 1) {
          const item = cell.items[step];
          sink.push(item.draw(cellLeft, y));
          y -= item.height;
        }
        cursors[index] = cursors[index] + take.count;
      });
      drawnHeight += blockHeight;
      sink.moveTo(top - blockHeight);
      firstChunk = false;
    }
  });
}
function flowOps(items, left, top) {
  const ops = [];
  let y = top;
  for (const item of items) {
    ops.push(item.draw(left, y));
    y -= item.height;
  }
  return ops.filter((op) => op !== "").join("\n");
}
function headerFooterOps(canvas, part, atTop, pageNumber, total) {
  if (!part) return "";
  const page = canvas.page;
  const resolve3 = (text) => text.split(PAGE_FIELD).join(String(pageNumber)).split(TOTAL_PAGES_FIELD).join(String(total));
  const itemsOf = (blocks) => blocks.flatMap((block) => block.kind === "paragraph" ? paragraphItems(block, canvas.width, page, resolve3) : []);
  const items = itemsOf(part.blocks);
  const height = items.reduce((sum, item) => sum + item.height, 0);
  const top = atTop ? page.height - page.header : page.footer + height;
  const ops = [flowOps(items, canvas.left, top)];
  for (const box of part.boxes) {
    const boxItems = itemsOf(box.blocks);
    const boxWidth = Math.max(...boxItems.map((item) => item.width), 0);
    const left = box.align === "center" ? canvas.left + (canvas.width - boxWidth) / 2 : box.align === "right" ? canvas.left + canvas.width - boxWidth : canvas.left;
    ops.push(flowOps(boxItems, left, top));
  }
  return ops.filter((op) => op !== "").join("\n");
}
function assemble(pages, page) {
  const firstPage = 5;
  const pageId = (index) => firstPage + index * 2;
  const contentId = (index) => firstPage + index * 2 + 1;
  const catalogId = firstPage + pages.length * 2;
  const pagesId = catalogId + 1;
  const objects = [];
  const put = (id, body) => {
    objects[id - 1] = body;
  };
  put(1, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
  put(
    2,
    "<< /Type /FontDescriptor /FontName /STSong-Light /Flags 4 /FontBBox [0 -250 1000 900] /ItalicAngle 0 /Ascent 880 /Descent -120 /CapHeight 700 /StemV 93 >>"
  );
  put(
    3,
    "<< /Type /Font /Subtype /CIDFontType0 /BaseFont /STSong-Light /CIDSystemInfo << /Registry (Adobe) /Ordering (GB1) /Supplement 2 >> /FontDescriptor 2 0 R /DW 1000 >>"
  );
  put(4, "<< /Type /Font /Subtype /Type0 /BaseFont /STSong-Light /Encoding /UniGB-UCS2-H /DescendantFonts [3 0 R] >>");
  pages.forEach((content, index) => {
    put(
      pageId(index),
      `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${page.width.toFixed(2)} ${page.height.toFixed(2)}] /Resources << /Font << /F1 1 0 R /F2 4 0 R >> >> /Contents ${contentId(index)} 0 R >>`
    );
    put(contentId(index), `<< /Length ${content.length} >>
stream
${content}
endstream`);
  });
  put(catalogId, `<< /Type /Catalog /Pages ${pagesId} 0 R >>`);
  put(pagesId, `<< /Type /Pages /Kids [${pages.map((_, index) => `${pageId(index)} 0 R`).join(" ")}] /Count ${pages.length} >>`);
  let out = "%PDF-1.4\n";
  const offsets = [];
  for (let index = 0; index < objects.length; index += 1) {
    offsets.push(out.length);
    out += `${index + 1} 0 obj
${objects[index]}
endobj
`;
  }
  const startxref = out.length;
  out += `xref
0 ${objects.length + 1}
0000000000 65535 f 
`;
  for (const offset of offsets) out += `${String(offset).padStart(10, "0")} 00000 n 
`;
  out += `trailer
<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>
startxref
${startxref}
%%EOF`;
  const bytes = Buffer.alloc(out.length);
  for (let index = 0; index < out.length; index += 1) bytes[index] = out.charCodeAt(index) & 255;
  return bytes;
}
function renderDocxPdf(doc) {
  const canvas = new PageCanvas(doc.page);
  const resolveBody = (text) => text.split(PAGE_FIELD).join("1").split(TOTAL_PAGES_FIELD).join("1");
  doc.blocks.forEach((block, index) => {
    if (block.kind !== "paragraph") {
      drawTable(canvas, block, canvas.left, canvas.width, resolveBody, true);
      return;
    }
    if (block.pageBreakBefore && index > 0) canvas.newPage();
    paragraphItems(block, canvas.width, doc.page, resolveBody).forEach((item, lineIndex) => {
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
    footer: (pageNumber, total) => headerFooterOps(canvas, doc.footer, false, pageNumber, total)
  });
  return assemble(pages, doc.page);
}

// service/templates/default-minutes.docx
var default_minutes_default = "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";

// service/minutes-template.ts
var DIR_NAME = "minutes-templates";
var INDEX_NAME = "index.json";
var MAX_TEMPLATE_BYTES = 4 * 1024 * 1024;
var MAX_RENDER_BYTES = 256 * 1024;
var MAX_PDF_BYTES = 1024 * 1024;
var MAX_VALUE_CHARS = 2e4;
var TEMPLATE_CHUNK_BYTES = 4e4;
var PREVIEW_CHARS = 1200;
var TEMPLATE_FIELDS = [
  { key: "title", label: "\u4F1A\u8BAE\u4E3B\u9898" },
  { key: "time", label: "\u4F1A\u8BAE\u65F6\u95F4" },
  { key: "location", label: "\u4F1A\u8BAE\u5730\u70B9" },
  { key: "participants", label: "\u53C2\u4F1A\u4EBA\u5458" },
  { key: "summary", label: "\u4F1A\u8BAE\u6458\u8981" },
  { key: "process", label: "\u4F1A\u8BAE\u8FC7\u7A0B" },
  { key: "todos", label: "\u5F85\u529E\u4E8B\u9879" },
  { key: "conclusion", label: "\u5173\u952E\u7ED3\u8BBA" }
];
var PLACEHOLDER = /\{\{\s*([A-Za-z0-9_.-]+)\s*\}\}/g;
var uploads2 = /* @__PURE__ */ new Map();
var templateDir = (ctx) => assertInside(ctx.env.dataDir, (0, import_node_path11.join)(ctx.env.dataDir, "data", DIR_NAME));
var indexFile = (ctx) => (0, import_node_path11.join)(templateDir(ctx), INDEX_NAME);
var templateFile = (ctx, id) => assertInside(templateDir(ctx), (0, import_node_path11.join)(templateDir(ctx), `${assertId(id, "\u6A21\u677F id")}.docx`));
function paragraphRuns(xml) {
  const starts = [];
  for (const match of xml.matchAll(/<w:p(?:\s[^>]*)?>/g)) starts.push(match.index ?? 0);
  const groups = [];
  let cursor = 0;
  for (const match of xml.matchAll(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>/g)) {
    const at = match.index ?? 0;
    while (cursor + 1 < starts.length && starts[cursor + 1] <= at) cursor += 1;
    const para = starts[cursor] ?? -1;
    const open = match[0].indexOf(">") + 1;
    const run2 = {
      start: at + open,
      end: at + match[0].length - "</w:t>".length,
      text: unescapeXml(match[1] ?? "")
    };
    const last = groups[groups.length - 1];
    if (last && last.para === para) last.runs.push(run2);
    else groups.push({ para, runs: [run2] });
  }
  return groups;
}
function templatePlaceholders(xml) {
  const found = [];
  for (const group of paragraphRuns(xml)) {
    const text = group.runs.map((run2) => run2.text).join("");
    if (!text.includes("{{")) continue;
    for (const match of text.matchAll(PLACEHOLDER)) {
      const key = match[1];
      if (!found.includes(key)) found.push(key);
    }
  }
  return found;
}
var encodeValue = (value) => value.split("\n").map((line) => escapeXml(line)).join('</w:t><w:br/><w:t xml:space="preserve">');
function substitutePlaceholders(xml, values) {
  const edits = [];
  for (const group of paragraphRuns(xml)) {
    const text = group.runs.map((run2) => run2.text).join("");
    if (!text.includes("{{")) continue;
    const matches = [...text.matchAll(PLACEHOLDER)];
    for (let index = matches.length - 1; index >= 0; index -= 1) {
      const match = matches[index];
      const key = match[1];
      if (!(key in values)) continue;
      const from = match.index ?? 0;
      const to = from + match[0].length;
      const replacement = encodeValue(values[key] ?? "");
      let offset = 0;
      for (const run2 of group.runs) {
        const runStart = offset;
        const runEnd = offset + run2.text.length;
        offset = runEnd;
        const overlapStart = Math.max(from, runStart);
        const overlapEnd = Math.min(to, runEnd);
        if (overlapStart >= overlapEnd) continue;
        edits.push({
          start: run2.start + (overlapStart - runStart),
          end: run2.start + (overlapEnd - runStart),
          // 只有占位符起点所在的 run 写入内容，其余 run 只是被让出这一段
          text: overlapStart === from ? replacement : ""
        });
      }
    }
  }
  if (!edits.length) return xml;
  edits.sort((left, right) => right.start - left.start);
  let out = xml;
  for (const edit of edits) out = out.slice(0, edit.start) + edit.text + out.slice(edit.end);
  return out;
}
function previewText(xml, maxChars = PREVIEW_CHARS) {
  const lines = paragraphRuns(xml).map((group) => group.runs.map((run2) => run2.text).join("").trimEnd());
  const collapsed = lines.filter((line, index) => line !== "" || lines[index - 1] !== "");
  const text = collapsed.join("\n").trim();
  return text.length > maxChars ? `${text.slice(0, maxChars)}
\u2026` : text;
}
var EOCD_SIGNATURE = 101010256;
var CENTRAL_SIGNATURE = 33639248;
var LOCAL_SIGNATURE = 67324752;
var CRC_TABLE = (() => {
  const table = new Int32Array(256);
  for (let index = 0; index < 256; index += 1) {
    let value = index;
    for (let bit = 0; bit < 8; bit += 1) value = value & 1 ? 3988292384 ^ value >>> 1 : value >>> 1;
    table[index] = value;
  }
  return table;
})();
function crc32(buffer) {
  let value = 4294967295;
  for (const byte of buffer) value = CRC_TABLE[(value ^ byte) & 255] ^ value >>> 8;
  return (value ^ 4294967295) >>> 0;
}
function findEndOfCentralDirectory(buffer) {
  const lowest = Math.max(0, buffer.length - 22 - 65535);
  for (let offset = buffer.length - 22; offset >= lowest; offset -= 1) {
    if (buffer.readUInt32LE(offset) === EOCD_SIGNATURE) return offset;
  }
  throw HttpError.badRequest("\u8FD9\u4E0D\u662F\u6709\u6548\u7684 docx\uFF1A\u6CA1\u6709\u627E\u5230 ZIP \u7ED3\u5C3E\u8BB0\u5F55");
}
function unzip(buffer) {
  const eocd = findEndOfCentralDirectory(buffer);
  const total = buffer.readUInt16LE(eocd + 10);
  const centralOffset = buffer.readUInt32LE(eocd + 16);
  if (total === 65535 || centralOffset === 4294967295) {
    throw HttpError.badRequest("\u6A21\u677F\u4F7F\u7528\u4E86 ZIP64 \u683C\u5F0F\uFF0C\u6682\u4E0D\u652F\u6301");
  }
  const entries = [];
  let cursor = centralOffset;
  for (let index = 0; index < total; index += 1) {
    if (cursor + 46 > buffer.length || buffer.readUInt32LE(cursor) !== CENTRAL_SIGNATURE) {
      throw HttpError.badRequest("\u8FD9\u4E0D\u662F\u6709\u6548\u7684 docx\uFF1A\u4E2D\u592E\u76EE\u5F55\u635F\u574F");
    }
    const method = buffer.readUInt16LE(cursor + 10);
    const compressedSize = buffer.readUInt32LE(cursor + 20);
    const nameLength = buffer.readUInt16LE(cursor + 28);
    const extraLength = buffer.readUInt16LE(cursor + 30);
    const commentLength = buffer.readUInt16LE(cursor + 32);
    const localOffset = buffer.readUInt32LE(cursor + 42);
    const name = buffer.toString("utf8", cursor + 46, cursor + 46 + nameLength);
    if (localOffset + 30 > buffer.length || buffer.readUInt32LE(localOffset) !== LOCAL_SIGNATURE) {
      throw HttpError.badRequest(`\u8FD9\u4E0D\u662F\u6709\u6548\u7684 docx\uFF1A\u6761\u76EE ${name} \u7684\u672C\u5730\u5934\u635F\u574F`);
    }
    const localNameLength = buffer.readUInt16LE(localOffset + 26);
    const localExtraLength = buffer.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + localNameLength + localExtraLength;
    const raw = buffer.subarray(dataStart, dataStart + compressedSize);
    if (method === 0) entries.push({ name, data: Buffer.from(raw) });
    else if (method === 8) entries.push({ name, data: (0, import_node_zlib.inflateRawSync)(raw) });
    else throw HttpError.badRequest(`\u6A21\u677F\u91CC\u6709\u4E0D\u652F\u6301\u7684\u538B\u7F29\u65B9\u5F0F\uFF08${method}\uFF09\uFF1A${name}`);
    cursor += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}
function zip(entries) {
  const parts = [];
  const central = [];
  let offset = 0;
  for (const entry of entries) {
    const name = Buffer.from(entry.name, "utf8");
    const deflated = (0, import_node_zlib.deflateRawSync)(entry.data);
    const crc = crc32(entry.data);
    const local = Buffer.alloc(30 + name.length);
    local.writeUInt32LE(LOCAL_SIGNATURE, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(2048, 6);
    local.writeUInt16LE(8, 8);
    local.writeUInt16LE(0, 10);
    local.writeUInt16LE(1 << 5 | 1, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(deflated.length, 18);
    local.writeUInt32LE(entry.data.length, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28);
    name.copy(local, 30);
    parts.push(local, deflated);
    const record = Buffer.alloc(46 + name.length);
    record.writeUInt32LE(CENTRAL_SIGNATURE, 0);
    record.writeUInt16LE(20, 4);
    record.writeUInt16LE(20, 6);
    record.writeUInt16LE(2048, 8);
    record.writeUInt16LE(8, 10);
    record.writeUInt16LE(0, 12);
    record.writeUInt16LE(1 << 5 | 1, 14);
    record.writeUInt32LE(crc, 16);
    record.writeUInt32LE(deflated.length, 20);
    record.writeUInt32LE(entry.data.length, 24);
    record.writeUInt16LE(name.length, 28);
    record.writeUInt16LE(0, 30);
    record.writeUInt16LE(0, 32);
    record.writeUInt16LE(0, 34);
    record.writeUInt16LE(0, 36);
    record.writeUInt32LE(0, 38);
    record.writeUInt32LE(offset, 42);
    name.copy(record, 46);
    central.push(record);
    offset += local.length + deflated.length;
  }
  const centralSize = central.reduce((sum, part) => sum + part.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(EOCD_SIGNATURE, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(centralSize, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, ...central, end]);
}
var CONTENT_PART = /^word\/(document\d*|header\d*|footer\d*|footnotes|endnotes)\.xml$/;
function partXml(entries, name) {
  const entry = entries.find((item) => item.name === name);
  return entry ? entry.data.toString("utf8") : "";
}
function validateDocx(buffer) {
  const entries = unzip(buffer);
  if (!entries.some((entry) => entry.name === "word/document.xml")) {
    throw HttpError.badRequest("\u8FD9\u4E0D\u662F\u6709\u6548\u7684 docx\uFF1A\u7F3A\u5C11 word/document.xml");
  }
}
function isRecord(value) {
  const item = value;
  return typeof item?.id === "string" && typeof item.name === "string" && typeof item.sizeBytes === "number";
}
function readIndex(ctx) {
  const path = indexFile(ctx);
  if (!(0, import_node_fs12.existsSync)(path)) return seedIndex(ctx);
  try {
    const parsed = JSON.parse((0, import_node_fs12.readFileSync)(path, "utf8"));
    const templates = Array.isArray(parsed.templates) ? parsed.templates.filter(isRecord) : [];
    const activeId = typeof parsed.activeId === "string" ? parsed.activeId : "";
    return {
      activeId: templates.some((item) => item.id === activeId) ? activeId : templates[0]?.id ?? "",
      templates
    };
  } catch {
    return { activeId: "", templates: [] };
  }
}
function writeIndex(ctx, index) {
  (0, import_node_fs12.mkdirSync)(templateDir(ctx), { recursive: true });
  (0, import_node_fs12.writeFileSync)(indexFile(ctx), `${JSON.stringify(index, null, 2)}
`, "utf8");
}
function seedIndex(ctx) {
  const id = "builtin-minutes";
  const bytes = Buffer.from(default_minutes_default, "base64");
  (0, import_node_fs12.mkdirSync)(templateDir(ctx), { recursive: true });
  (0, import_node_fs12.writeFileSync)(templateFile(ctx, id), bytes);
  const record = {
    id,
    name: "\u4E2A\u4EBA\u4F1A\u8BAE\u7EAA\u8981\u6A21\u677F\uFF08\u5185\u7F6E\uFF09",
    sizeBytes: bytes.length,
    createdAt: nowIso(),
    builtin: true
  };
  const index = { activeId: id, templates: [record] };
  writeIndex(ctx, index);
  return index;
}
function describe(ctx, record, activeId) {
  let placeholders = [];
  let preview = "";
  try {
    const entries = unzip((0, import_node_fs12.readFileSync)(templateFile(ctx, record.id)));
    const xml = partXml(entries, "word/document.xml");
    placeholders = templatePlaceholders(xml);
    preview = previewText(xml);
  } catch {
    preview = "";
  }
  return { ...record, active: record.id === activeId, placeholders, preview };
}
function listTemplates(ctx) {
  const index = readIndex(ctx);
  return { activeId: index.activeId, templates: index.templates.map((item) => describe(ctx, item, index.activeId)) };
}
function startTemplateUpload(ctx, name, sizeBytes) {
  const clean = asString(name).trim() || "\u4F1A\u8BAE\u7EAA\u8981\u6A21\u677F.docx";
  if (!clean.toLowerCase().endsWith(".docx")) {
    throw HttpError.badRequest("\u6A21\u677F\u5FC5\u987B\u662F .docx \u6587\u4EF6");
  }
  if (sizeBytes <= 0) throw HttpError.badRequest("\u6A21\u677F\u6587\u4EF6\u662F\u7A7A\u7684");
  if (sizeBytes > MAX_TEMPLATE_BYTES) {
    throw HttpError.badRequest(`\u6A21\u677F\u4E0D\u80FD\u8D85\u8FC7 ${Math.round(MAX_TEMPLATE_BYTES / 1024)}KB`);
  }
  const id = newId("tpl");
  const tmpPath = assertInside(ctx.env.tmpDir, (0, import_node_path11.join)(ctx.env.tmpDir, `${id}.part`));
  (0, import_node_fs12.mkdirSync)(ctx.env.tmpDir, { recursive: true });
  (0, import_node_fs12.writeFileSync)(tmpPath, Buffer.alloc(0));
  uploads2.set(id, { name: clean, tmpPath, received: 0, nextSeq: 0 });
  return { id, chunkBytes: TEMPLATE_CHUNK_BYTES };
}
function appendTemplateChunk(id, seq, base64) {
  const upload = uploads2.get(assertId(id, "\u4E0A\u4F20 id"));
  if (!upload) throw HttpError.notFound("\u6A21\u677F\u4E0A\u4F20\u4F1A\u8BDD\u4E0D\u5B58\u5728\u6216\u5DF2\u7ED3\u675F\uFF0C\u8BF7\u91CD\u65B0\u4E0A\u4F20", "UPLOAD_NOT_FOUND");
  if (seq !== upload.nextSeq) {
    throw HttpError.conflict(`\u5206\u7247\u987A\u5E8F\u4E0D\u6B63\u786E\uFF1A\u671F\u671B ${upload.nextSeq}\uFF0C\u6536\u5230 ${seq}`, "SEQ_MISMATCH");
  }
  const data = Buffer.from(base64, "base64");
  if (!data.length) throw HttpError.badRequest("\u5206\u7247\u5185\u5BB9\u4E3A\u7A7A");
  if (data.length > TEMPLATE_CHUNK_BYTES) {
    throw HttpError.badRequest(`\u5206\u7247\u8D85\u8FC7\u4E0A\u9650 ${TEMPLATE_CHUNK_BYTES} \u5B57\u8282`, "CHUNK_TOO_LARGE");
  }
  (0, import_node_fs12.writeFileSync)(upload.tmpPath, data, { flag: "a" });
  upload.received += data.length;
  upload.nextSeq += 1;
  return { received: upload.received, nextSeq: upload.nextSeq };
}
function finishTemplateUpload(ctx, rawId) {
  const id = assertId(rawId, "\u4E0A\u4F20 id");
  const upload = uploads2.get(id);
  if (!upload) throw HttpError.notFound("\u6A21\u677F\u4E0A\u4F20\u4F1A\u8BDD\u4E0D\u5B58\u5728\u6216\u5DF2\u7ED3\u675F\uFF0C\u8BF7\u91CD\u65B0\u4E0A\u4F20", "UPLOAD_NOT_FOUND");
  uploads2.delete(id);
  const bytes = (0, import_node_fs12.readFileSync)(upload.tmpPath);
  (0, import_node_fs12.rmSync)(upload.tmpPath, { force: true });
  try {
    validateDocx(bytes);
  } catch (error) {
    throw error instanceof HttpError ? error : HttpError.badRequest("\u8FD9\u4E0D\u662F\u6709\u6548\u7684 docx \u6587\u4EF6");
  }
  const index = readIndex(ctx);
  const templateId = newId("tpl");
  (0, import_node_fs12.mkdirSync)(templateDir(ctx), { recursive: true });
  (0, import_node_fs12.writeFileSync)(templateFile(ctx, templateId), bytes);
  const templates = index.templates.filter((item) => item.name !== upload.name);
  templates.push({ id: templateId, name: upload.name, sizeBytes: bytes.length, createdAt: nowIso() });
  writeIndex(ctx, { activeId: templateId, templates });
  return listTemplates(ctx);
}
function activateTemplate(ctx, rawId) {
  const id = assertId(rawId, "\u6A21\u677F id");
  const index = readIndex(ctx);
  if (!index.templates.some((item) => item.id === id)) {
    throw HttpError.notFound(`\u6A21\u677F\u4E0D\u5B58\u5728\uFF1A${id}`, "TEMPLATE_NOT_FOUND");
  }
  writeIndex(ctx, { ...index, activeId: id });
  return listTemplates(ctx);
}
function removeTemplate(ctx, rawId) {
  const id = assertId(rawId, "\u6A21\u677F id");
  const index = readIndex(ctx);
  const templates = index.templates.filter((item) => item.id !== id);
  if (templates.length === index.templates.length) {
    throw HttpError.notFound(`\u6A21\u677F\u4E0D\u5B58\u5728\uFF1A${id}`, "TEMPLATE_NOT_FOUND");
  }
  (0, import_node_fs12.rmSync)(templateFile(ctx, id), { force: true });
  const activeId = index.activeId === id ? templates[0]?.id ?? "" : index.activeId;
  writeIndex(ctx, { activeId, templates });
  return listTemplates(ctx);
}
function activeTemplate(ctx) {
  const index = readIndex(ctx);
  return index.templates.find((item) => item.id === index.activeId) ?? null;
}
function templateFileInfo(ctx, rawId) {
  const id = assertId(rawId, "\u6A21\u677F id");
  const record = readIndex(ctx).templates.find((item) => item.id === id);
  if (!record) throw HttpError.notFound(`\u6A21\u677F\u4E0D\u5B58\u5728\uFF1A${id}`, "TEMPLATE_NOT_FOUND");
  const path = templateFile(ctx, id);
  if (!(0, import_node_fs12.existsSync)(path)) throw HttpError.notFound(`\u6A21\u677F\u6587\u4EF6\u5DF2\u4E0D\u5B58\u5728\uFF1A${id}`, "TEMPLATE_FILE_MISSING");
  return { path, size: fileSize(path) ?? record.sizeBytes, name: record.name };
}
function collectValues(raw) {
  const source = typeof raw === "object" && raw !== null ? raw : {};
  const values = {};
  for (const { key } of TEMPLATE_FIELDS) {
    const value = asString(source[key]);
    if (!value) continue;
    values[key] = value.length > MAX_VALUE_CHARS ? `${value.slice(0, MAX_VALUE_CHARS)}
\u2026` : value;
  }
  return values;
}
function renderTemplate(bytes, values) {
  const entries = unzip(bytes);
  if (!entries.some((entry) => entry.name === "word/document.xml")) {
    throw HttpError.badRequest("\u6A21\u677F\u7F3A\u5C11 word/document.xml");
  }
  let documentXml = "";
  const rendered = entries.map((entry) => {
    if (!CONTENT_PART.test(entry.name)) return entry;
    const xml = substitutePlaceholders(entry.data.toString("utf8"), values);
    if (entry.name === "word/document.xml") documentXml = xml;
    return { name: entry.name, data: Buffer.from(xml, "utf8") };
  });
  return { bytes: zip(rendered), pdf: renderPdf(rendered, documentXml) };
}
function renderPdf(entries, documentXml) {
  const text = (name) => entries.find((entry) => entry.name === name)?.data.toString("utf8") ?? "";
  const parts = (pattern) => entries.filter((entry) => pattern.test(entry.name)).map((entry) => entry.data.toString("utf8"));
  try {
    return renderDocxPdf(
      parseDocx({
        document: documentXml,
        styles: text("word/styles.xml"),
        headers: parts(/^word\/header\d*\.xml$/),
        footers: parts(/^word\/footer\d*\.xml$/)
      })
    );
  } catch {
    return null;
  }
}
function renderActiveTemplate(ctx, rawValues) {
  const record = activeTemplate(ctx);
  if (!record) return null;
  const rendered = renderTemplate((0, import_node_fs12.readFileSync)(templateFile(ctx, record.id)), collectValues(rawValues));
  if (rendered.bytes.length > MAX_RENDER_BYTES) {
    throw HttpError.badRequest(
      `\u6E32\u67D3\u7ED3\u679C ${Math.round(rendered.bytes.length / 1024)}KB \u8D85\u8FC7\u4E0A\u9650 ${Math.round(MAX_RENDER_BYTES / 1024)}KB\uFF1A\u8BF7\u7CBE\u7B80\u6A21\u677F\u91CC\u7684\u56FE\u7247\u7B49\u5927\u4F53\u79EF\u5185\u5BB9`,
      "RENDER_TOO_LARGE"
    );
  }
  return {
    name: record.name,
    template: record,
    base64: rendered.bytes.toString("base64"),
    sizeBytes: rendered.bytes.length,
    // 过大的 PDF 不塞进响应：按内置排版给一份，别把页面拖垮
    pdf: rendered.pdf && rendered.pdf.length <= MAX_PDF_BYTES ? rendered.pdf : null
  };
}

// service/handlers/minutes-template.ts
function listTemplatesHandler(ctx) {
  return listTemplates(ctx);
}
function postTemplateStartHandler(ctx, body) {
  const record = asRecord(body) ?? {};
  const name = asString(record.name).trim();
  const sizeBytes = asInt(record.size, -1);
  if (!name) throw HttpError.badRequest("\u7F3A\u5C11\u6A21\u677F\u6587\u4EF6\u540D");
  return startTemplateUpload(ctx, name, sizeBytes);
}
function putTemplateChunkHandler(_ctx, rawId, body) {
  const id = assertId(rawId, "\u4E0A\u4F20 id");
  const record = asRecord(body) ?? {};
  const seq = asInt(record.seq, -1);
  if (seq < 0) throw HttpError.badRequest("\u7F3A\u5C11\u5206\u7247\u5E8F\u53F7 seq");
  const data = asString(record.data);
  if (!data) throw HttpError.badRequest("\u7F3A\u5C11\u5206\u7247\u5185\u5BB9 data");
  return appendTemplateChunk(id, seq, data);
}
function postTemplateFinishHandler(ctx, rawId) {
  const id = assertId(rawId, "\u4E0A\u4F20 id");
  return finishTemplateUpload(ctx, id);
}
function putTemplateActiveHandler(ctx, rawId) {
  const id = assertId(rawId, "\u6A21\u677F id");
  return activateTemplate(ctx, id);
}
function deleteTemplateHandler(ctx, rawId) {
  const id = assertId(rawId, "\u6A21\u677F id");
  return removeTemplate(ctx, id);
}
function postTemplateExportHandler(ctx, rawId) {
  const id = assertId(rawId, "\u6A21\u677F id");
  const info = templateFileInfo(ctx, id);
  return registerStoredFile(
    ctx,
    info.name.toLowerCase().endsWith(".docx") ? info.name : `${info.name}.docx`,
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    info.path,
    info.size
  );
}
function postTemplateRenderHandler(ctx, body) {
  const record = asRecord(body) ?? {};
  const result = renderActiveTemplate(ctx, record.values);
  if (!result) return { rendered: null };
  return {
    rendered: {
      name: result.name,
      templateId: result.template.id,
      sizeBytes: result.sizeBytes,
      base64: result.base64,
      pdfBase64: result.pdf ? result.pdf.toString("base64") : null
    }
  };
}

// service/handlers/exports.ts
function postExportStartHandler(ctx, body) {
  const record = asRecord(body) ?? {};
  const name = asString(record.name).trim();
  if (!name) throw HttpError.badRequest("\u7F3A\u5C11\u6587\u4EF6\u540D");
  const mime = asString(record.mime).trim() || "application/octet-stream";
  return startExportUpload(ctx, name, mime);
}
function putExportChunkHandler(_ctx, rawId, body) {
  const id = assertId(rawId, "\u5BFC\u51FA id");
  const record = asRecord(body) ?? {};
  const seq = asInt(record.seq, -1);
  if (seq < 0) throw HttpError.badRequest("\u7F3A\u5C11\u5206\u7247\u5E8F\u53F7 seq");
  const data = asString(record.data);
  if (!data) throw HttpError.badRequest("\u7F3A\u5C11\u5206\u7247\u5185\u5BB9 data");
  return appendUploadChunk(id, seq, data);
}
function postExportFinishHandler(ctx, rawId) {
  const id = assertId(rawId, "\u5BFC\u51FA id");
  return finishExportUpload(ctx, id);
}
function postRecordingExportHandler(ctx, rawId, body) {
  const db = requireDb(ctx);
  const recordingId = assertId(rawId, "\u5F55\u97F3 id");
  const recording = recordingOr404(db, recordingId);
  if (!recording.file_path) {
    throw new HttpError(404, "AUDIO_MISSING", `\u5F55\u97F3\u300C${recording.name}\u300D\u8FD8\u6CA1\u6709\u53EF\u4E0B\u8F7D\u7684\u97F3\u9891\u6587\u4EF6`);
  }
  const path = resolveStoredPath(ctx.env, recording.file_path);
  const size = storedFileSize(path);
  if (size === null) {
    throw new HttpError(404, "AUDIO_MISSING", `\u5F55\u97F3\u6587\u4EF6\u5DF2\u4E0D\u5B58\u5728\uFF1A${recording.file_path}`);
  }
  const name = asString((asRecord(body) ?? {}).name).trim() || recording.name || "\u5F55\u97F3";
  return registerStoredFile(ctx, name, recording.mime_type || "audio/webm", path, size);
}

// service/handlers/pic.ts
function getPicHandler(ctx) {
  return picStatus(ctx);
}
function postPicDeliverHandler(ctx, body) {
  const record = asRecord(body) ?? {};
  const name = asString(record.name).trim();
  if (!name) throw HttpError.badRequest("\u7F3A\u5C11\u6587\u4EF6\u540D");
  const rawMeetingId = asString(record.meetingId).trim();
  return startPicDelivery(ctx, name, rawMeetingId ? assertId(rawMeetingId, "\u4F1A\u8BAE id") : "");
}
function putPicChunkHandler(_ctx, rawId, body) {
  const id = assertId(rawId, "\u6295\u9012 id");
  const record = asRecord(body) ?? {};
  const seq = asInt(record.seq, -1);
  if (seq < 0) throw HttpError.badRequest("\u7F3A\u5C11\u5206\u7247\u5E8F\u53F7 seq");
  const data = asString(record.data);
  if (!data) throw HttpError.badRequest("\u7F3A\u5C11\u5206\u7247\u5185\u5BB9 data");
  return appendUploadChunk(id, seq, data);
}
function postPicFinishHandler(ctx, rawId) {
  return finishPicDelivery(ctx, assertId(rawId, "\u6295\u9012 id"));
}

// service/routes.ts
function createRoutes() {
  return [
    { method: "GET", pattern: "/health", handler: () => health() },
    { method: "GET", pattern: "/status", handler: (ctx) => status(ctx.service) },
    { method: "GET", pattern: "/access", handler: (ctx) => access(ctx.service) },
    { method: "GET", pattern: "/settings", handler: (ctx) => getSettings(ctx.service) },
    { method: "PUT", pattern: "/settings", handler: (ctx) => putSettings(ctx.service, ctx.body) },
    // OpenChamber 系统语音录入（读系统里选好的 ASR 模型，面板不再手填地址）
    { method: "GET", pattern: "/asr/system", handler: (ctx) => getSystemAsr(ctx.query) },
    // 纪要模型：按后台配置的提示词模板生成内容，面板只送逐字记录与会议背景
    { method: "POST", pattern: "/minutes/generate", handler: (ctx) => postMinutesGenerate(ctx.service, ctx.body) },
    // 面板要自己调宿主 Small Model 时先取渲染好的提示词
    { method: "POST", pattern: "/minutes/render", handler: (ctx) => postMinutesRender(ctx.service, ctx.body) },
    // OpenChamber 服务商（读 OpenCode 配置）与模型列表
    { method: "GET", pattern: "/llm/providers", handler: (ctx) => getLlmProviders(ctx.query) },
    { method: "GET", pattern: "/llm/models", handler: (ctx) => getLlmModels(ctx.service, ctx.query) },
    { method: "POST", pattern: "/llm/test", handler: (ctx) => postLlmTest(ctx.service) },
    // 会议纪要模板：清单 / 上传（分片）/ 启用 / 删除 / 下载 / 按模板渲染
    { method: "GET", pattern: "/minutes/templates", handler: (ctx) => listTemplatesHandler(ctx.service) },
    { method: "POST", pattern: "/minutes/templates", handler: (ctx) => postTemplateStartHandler(ctx.service, ctx.body) },
    {
      method: "PUT",
      pattern: "/minutes/templates/:templateId/chunks",
      handler: (ctx) => putTemplateChunkHandler(ctx.service, ctx.params.templateId, ctx.body)
    },
    {
      method: "POST",
      pattern: "/minutes/templates/:templateId/finish",
      handler: (ctx) => postTemplateFinishHandler(ctx.service, ctx.params.templateId)
    },
    {
      method: "PUT",
      pattern: "/minutes/templates/:templateId/active",
      handler: (ctx) => putTemplateActiveHandler(ctx.service, ctx.params.templateId)
    },
    {
      method: "DELETE",
      pattern: "/minutes/templates/:templateId",
      handler: (ctx) => deleteTemplateHandler(ctx.service, ctx.params.templateId)
    },
    {
      method: "POST",
      pattern: "/minutes/templates/:templateId/export",
      handler: (ctx) => postTemplateExportHandler(ctx.service, ctx.params.templateId)
    },
    { method: "POST", pattern: "/minutes/templates/render", handler: (ctx) => postTemplateRenderHandler(ctx.service, ctx.body) },
    { method: "GET", pattern: "/meetings", handler: (ctx) => listMeetingsHandler(ctx.service, ctx.query) },
    { method: "PUT", pattern: "/meetings/:id", handler: (ctx) => putMeetingHandler(ctx.service, ctx.params.id, ctx.body) },
    { method: "GET", pattern: "/meetings/:id", handler: (ctx) => getMeetingHandler(ctx.service, ctx.params.id) },
    { method: "DELETE", pattern: "/meetings/:id", handler: (ctx) => deleteMeetingHandler(ctx.service, ctx.params.id) },
    {
      method: "GET",
      pattern: "/meetings/:id/participants",
      handler: (ctx) => getParticipantsHandler(ctx.service, ctx.params.id)
    },
    {
      method: "PUT",
      pattern: "/meetings/:id/participants",
      handler: (ctx) => putParticipantsHandler(ctx.service, ctx.params.id, ctx.body)
    },
    { method: "GET", pattern: "/meetings/:id/segments", handler: (ctx) => getSegmentsHandler(ctx.service, ctx.params.id, ctx.query) },
    { method: "POST", pattern: "/meetings/:id/segments", handler: (ctx) => postSegmentsHandler(ctx.service, ctx.params.id, ctx.body) },
    { method: "DELETE", pattern: "/meetings/:id/segments", handler: (ctx) => deleteSegmentsHandler(ctx.service, ctx.params.id) },
    // 发言人（声纹）：识别结果写回、按声纹库重认、声纹库增删与录入
    { method: "GET", pattern: "/meetings/:id/speakers", handler: (ctx) => listSpeakersHandler(ctx.service, ctx.params.id) },
    { method: "PUT", pattern: "/meetings/:id/speakers", handler: (ctx) => putSpeakersHandler(ctx.service, ctx.params.id, ctx.body) },
    {
      method: "POST",
      pattern: "/meetings/:id/speakers/match",
      // 重认同样要带上阈值：面板的「声纹规范值」才是认人的口径
      handler: (ctx) => rematchSpeakersHandler(ctx.service, ctx.params.id, ctx.body)
    },
    { method: "GET", pattern: "/speakers/voiceprints", handler: (ctx) => listVoiceprintsHandler(ctx.service) },
    { method: "GET", pattern: "/speakers/voiceprints/stats", handler: (ctx) => voiceprintStatsHandler(ctx.service) },
    { method: "POST", pattern: "/speakers/voiceprints", handler: (ctx) => learnVoiceprintHandler(ctx.service, ctx.body) },
    { method: "DELETE", pattern: "/speakers/voiceprints/:voiceprintId", handler: (ctx) => deleteVoiceprintHandler(ctx.service, ctx.params.voiceprintId) },
    // 说话人分离（HTTP 转写端口）
    { method: "POST", pattern: "/diarize", handler: (ctx) => diarizeStartHandler(ctx.service, ctx.body) },
    { method: "GET", pattern: "/diarize", handler: () => diarizeStatusHandler() },
    { method: "POST", pattern: "/diarize/cancel", handler: () => diarizeCancelHandler() },
    { method: "PUT", pattern: "/meetings/:id/todos", handler: (ctx) => putTodosHandler(ctx.service, ctx.params.id, ctx.body) },
    { method: "POST", pattern: "/meetings/:id/processing-runs", handler: (ctx) => postRunHandler(ctx.service, ctx.params.id, ctx.body) },
    { method: "GET", pattern: "/meetings/:id/recordings", handler: (ctx) => listRecordingsHandler(ctx.service, ctx.params.id) },
    {
      method: "POST",
      pattern: "/meetings/:id/recordings",
      handler: (ctx) => startRecordingHandler(ctx.service, ctx.params.id, ctx.body)
    },
    { method: "DELETE", pattern: "/recordings/:recordingId", handler: (ctx) => deleteRecordingHandler(ctx.service, ctx.params.recordingId) },
    // 麦克风采集与实时识别：面板 iframe 既拿不到麦克风，也不直连识别服务
    { method: "GET", pattern: "/capture", handler: (ctx) => captureStatusHandler(ctx.service) },
    { method: "POST", pattern: "/capture/start", handler: (ctx) => startCaptureHandler(ctx.service, ctx.body) },
    { method: "GET", pattern: "/capture/poll", handler: (ctx) => pollCaptureHandler(ctx.service, ctx.query) },
    { method: "POST", pattern: "/capture/pause", handler: (ctx) => pauseCaptureHandler(ctx.service) },
    { method: "POST", pattern: "/capture/resume", handler: (ctx) => resumeCaptureHandler(ctx.service) },
    { method: "POST", pattern: "/capture/stop", handler: (ctx) => stopCaptureHandler(ctx.service) },
    {
      method: "GET",
      pattern: "/recordings/:recordingId/audio",
      handler: (ctx) => recordingAudioHandler(ctx.service, ctx.params.recordingId, ctx.query)
    },
    // 识别服务：结束实时转写、离线转写任务
    { method: "POST", pattern: "/asr/stop", handler: (ctx) => asrStopHandler(ctx.service) },
    { method: "POST", pattern: "/transcribe", handler: (ctx) => transcribeStartHandler(ctx.service, ctx.body) },
    { method: "GET", pattern: "/transcribe", handler: () => transcribeStatusHandler() },
    { method: "POST", pattern: "/transcribe/cancel", handler: () => transcribeCancelHandler() },
    // 导出下载：面板在沙箱里下不了文件，由服务登记一次性下载地址（见 service/exports.ts）
    { method: "POST", pattern: "/exports", handler: (ctx) => postExportStartHandler(ctx.service, ctx.body) },
    { method: "PUT", pattern: "/exports/:exportId/chunks", handler: (ctx) => putExportChunkHandler(ctx.service, ctx.params.exportId, ctx.body) },
    { method: "POST", pattern: "/exports/:exportId/finish", handler: (ctx) => postExportFinishHandler(ctx.service, ctx.params.exportId) },
    {
      method: "POST",
      pattern: "/recordings/:recordingId/export",
      handler: (ctx) => postRecordingExportHandler(ctx.service, ctx.params.recordingId, ctx.body)
    },
    // 投递到 PIC：会议材料落进 PIC 的 inbox/conversations（与导出下载同一套分片通道）
    { method: "GET", pattern: "/pic", handler: (ctx) => getPicHandler(ctx.service) },
    { method: "POST", pattern: "/pic/deliver", handler: (ctx) => postPicDeliverHandler(ctx.service, ctx.body) },
    { method: "PUT", pattern: "/pic/deliver/:deliveryId/chunks", handler: (ctx) => putPicChunkHandler(ctx.service, ctx.params.deliveryId, ctx.body) },
    { method: "POST", pattern: "/pic/deliver/:deliveryId/finish", handler: (ctx) => postPicFinishHandler(ctx.service, ctx.params.deliveryId) },
    { method: "PUT", pattern: "/uploads/:uploadId", handler: (ctx) => putChunkHandler(ctx.service, ctx.params.uploadId, ctx.body) },
    { method: "POST", pattern: "/uploads/:uploadId/finish", handler: (ctx) => finishUploadHandler(ctx.service, ctx.params.uploadId) },
    { method: "DELETE", pattern: "/uploads/:uploadId", handler: (ctx) => abortUploadHandler(ctx.service, ctx.params.uploadId, ctx.body) }
  ];
}

// service/main.ts
var message = (error) => error instanceof Error ? error.message : String(error);
function fail(reason) {
  process.stderr.write(`[meeting-service] ${reason}
`);
  process.exit(1);
}
function sameSecret(received, expected) {
  const left = Buffer.from(received);
  const right = Buffer.from(expected);
  if (left.length !== right.length) return false;
  return (0, import_node_crypto4.timingSafeEqual)(left, right);
}
var COOKIE_NAME2 = "cm_service";
function readCookie(request2, name) {
  const header = request2.headers.cookie;
  if (!header) return null;
  for (const part of header.split(";")) {
    const index = part.indexOf("=");
    if (index < 0) continue;
    if (part.slice(0, index).trim() !== name) continue;
    const raw = part.slice(index + 1).trim();
    try {
      return decodeURIComponent(raw);
    } catch {
      return raw;
    }
  }
  return null;
}
function isSameOrigin(request2) {
  const origin = request2.headers.origin;
  if (!origin) return true;
  const host = request2.headers.host;
  if (!host) return false;
  return origin === `http://${host}` || origin === `https://${host}`;
}
function authorized(request2, context) {
  const header = request2.headers.authorization ?? "";
  if (sameSecret(header, `Bearer ${context.env.token}`)) return true;
  const origin = request2.headers.origin ?? "";
  if (!isSameOrigin(request2)) {
    return context.settings.allowLocalOrigins && origin !== "" && loopbackOrigin(origin);
  }
  const cookie = readCookie(request2, COOKIE_NAME2);
  return cookie !== null && sameSecret(cookie, context.env.token);
}
var LOOPBACK_HOSTS = /* @__PURE__ */ new Set(["localhost", "127.0.0.1", "[::1]", "::1"]);
function loopbackOrigin(origin) {
  try {
    const url = new URL(origin);
    if (url.protocol !== "http:" && url.protocol !== "https:") return false;
    return LOOPBACK_HOSTS.has(url.hostname);
  } catch {
    return false;
  }
}
function applyCors(request2, response) {
  const origin = request2.headers.origin;
  if (!origin || !loopbackOrigin(origin)) return false;
  response.setHeader("access-control-allow-origin", origin);
  response.setHeader("vary", "Origin");
  response.setHeader("access-control-allow-methods", "GET,POST,PUT,PATCH,DELETE,OPTIONS");
  response.setHeader("access-control-allow-headers", "authorization,content-type");
  response.setHeader("access-control-max-age", "600");
  return true;
}
function openDatabaseIfPossible(boot, env) {
  if (!boot.ok) return { db: null, reason: boot.reason };
  const module2 = sqlite();
  if (!module2) return { db: null, reason: `\u5F53\u524D Node\uFF08${process.version}\uFF09\u6CA1\u6709\u53EF\u7528\u7684 node:sqlite \u6A21\u5757` };
  try {
    return { db: openDatabase(module2, env.dbPath), reason: null };
  } catch (error) {
    return { db: null, reason: `\u6253\u5F00\u6570\u636E\u5E93\u5931\u8D25\uFF1A${message(error)}` };
  }
}
async function handleRequest(context, routes, request2, response) {
  try {
    const url = new URL(request2.url ?? "/", "http://127.0.0.1");
    applyCors(request2, response);
    if (request2.method === "OPTIONS") {
      response.writeHead(204).end();
      return;
    }
    if (request2.method === "GET" && url.pathname === "/") {
      serveRootPage(response, context.env);
      return;
    }
    if (request2.method === "GET" && url.pathname.startsWith("/panel/")) {
      servePanelFile(response, url.pathname, context.env);
      return;
    }
    if (request2.method === "GET" && url.pathname.startsWith("/exports/")) {
      serveExportDownload(context, url.pathname, response);
      return;
    }
    if (!authorized(request2, context)) {
      sendJson(response, 401, { ok: false, code: "UNAUTHORIZED", error: "\u8BBF\u95EE\u4EE4\u724C\u7F3A\u5931\u6216\u4E0D\u6B63\u786E" });
      return;
    }
    const matched = matchRoute(routes, request2.method ?? "GET", url.pathname);
    if (!matched) {
      sendJson(response, 404, {
        ok: false,
        code: "NOT_FOUND",
        error: `\u672A\u77E5\u63A5\u53E3 ${request2.method ?? "GET"} ${url.pathname}`
      });
      return;
    }
    const body = await readJsonBody(request2);
    const payload = await matched.route.handler({
      service: context,
      params: matched.params,
      query: url.searchParams,
      body
    });
    sendJson(response, 200, payload ?? { ok: true });
  } catch (error) {
    if (error instanceof HttpError) {
      sendJson(response, error.status, { ok: false, code: error.code, error: error.message });
      return;
    }
    process.stderr.write(`[meeting-service] \u672A\u5904\u7406\u9519\u8BEF\uFF1A${message(error)}
`);
    sendJson(response, 500, { ok: false, code: "INTERNAL", error: message(error) });
  }
}
function main() {
  const boot = ensureSqliteRuntime();
  let env;
  try {
    env = readEnv();
  } catch (error) {
    fail(message(error));
  }
  const cleaned = prepareDirectories(env);
  const { db, reason } = openDatabaseIfPossible(boot, env);
  const context = {
    env,
    db,
    sqliteReason: reason,
    settings: readSettings(env.dataDir),
    saveSettings: (next) => {
      writeSettings(env.dataDir, next);
      context.settings = next;
    },
    localPortBound: false,
    startedAt: (/* @__PURE__ */ new Date()).toISOString(),
    version: typeof package_default.version === "string" ? package_default.version : "0.0.0"
  };
  const routes = createRoutes();
  const server = (0, import_node_http2.createServer)((request2, response) => {
    void handleRequest(context, routes, request2, response);
  });
  server.on("error", (error) => fail(`\u76D1\u542C ${env.port} \u5931\u8D25\uFF1A${message(error)}`));
  server.listen(env.port, "127.0.0.1", () => {
    const state = db ? env.dbPath : `\u4E0D\u53EF\u7528\uFF08${reason ?? "\u672A\u77E5\u539F\u56E0"}\uFF09`;
    process.stdout.write(
      `[meeting-service] \u5DF2\u542F\u52A8 \xB7 \u7AEF\u53E3 ${env.port} \xB7 \u6570\u636E\u5E93 ${state}${cleaned ? ` \xB7 \u6E05\u7406\u4E34\u65F6\u6587\u4EF6 ${cleaned} \u4E2A` : ""}
`
    );
  });
  const localServer = (0, import_node_http2.createServer)((request2, response) => {
    void handleRequest(context, routes, request2, response);
  });
  localServer.on("error", (error) => {
    process.stdout.write(`[meeting-service] \u56FA\u5B9A\u7AEF\u53E3 ${env.localPort} \u4E0D\u53EF\u7528\uFF1A${message(error)}
`);
  });
  localServer.listen(env.localPort, "127.0.0.1", () => {
    context.localPortBound = true;
    process.stdout.write(`[meeting-service] \u56FA\u5B9A\u7AEF\u53E3\u5DF2\u76D1\u542C \xB7 http://127.0.0.1:${env.localPort}/panel/index.html
`);
  });
  const shutdown = () => {
    killCapture();
    killAsr();
    server.close();
    localServer.close();
    try {
      db?.close();
    } catch {
    }
    process.exit(0);
  };
  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
}
main();
