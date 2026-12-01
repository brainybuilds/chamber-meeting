import { hostCall, isHostReady, notify, subscribeReady } from "./host";
import { hasDirectService, isLocalAutoAccess, isServiceUsable, serviceRequest } from "./service";

/**
 * 运行环境识别。
 *
 * 同一份面板产物会被两种方式加载：
 *
 * - **扩展方式**：OpenChamber 把它挂在 `sandbox="allow-scripts"` 的 iframe 里，
 *   拿得到宿主能力（会话、文件、集成密钥）。该 iframe 没有 `allow-same-origin`，
 *   源是 opaque 的，虽然 `navigator.mediaDevices` 存在，但浏览器把麦克风判定为
 *   `denied`：`getUserMedia` 会抛 `SecurityError: Invalid security origin`。
 * - **独立访问**：直接用浏览器打开面板地址，没有宿主能力；但页面是顶层文档，
 *   localhost / https 属于安全上下文，麦克风、录音、实时转写都能正常使用。
 *
 * 顶栏状态图标与顶部提示条都从这里取当前模式；页面里的业务代码不需要各自判断。
 */

export type RuntimeMode = "extension" | "standalone";

/** 浏览器给出的麦克风授权状态。 */
export type MicPermission = "granted" | "denied" | "prompt" | "unknown";

export type RuntimeInfo = {
  mode: RuntimeMode;
  /** 短标签：「扩展方式」/「独立访问」。 */
  label: string;
  /** 一行摘要，用作悬停提示的首行。 */
  summary: string;
  /** 明细，用于悬停提示与点击后的提示。 */
  details: string[];
  /** 是否嵌在宿主页面中。 */
  embedded: boolean;
  /** 是否是浏览器安全上下文。 */
  secure: boolean;
  /** 当前上下文是否暴露了麦克风采集 API。 */
  micApi: boolean;
  /** 浏览器给出的麦克风授权状态。 */
  micPermission: MicPermission;
  /** 已经尝试采集并失败：直接判定为不可用。 */
  micBlocked: boolean;
  /** 综合判断：面板自己能不能真正采到麦克风。 */
  micUsable: boolean;
  /**
   * 能不能改由本地服务采集麦克风。
   *
   * 扩展方式下面板是 sandbox iframe，浏览器不给麦克风，录音只能由本地服务
   * 拉起系统录音程序完成；独立访问用面板自己的麦克风，因此这里为 false。
   */
  hostCapture: boolean;
  /** 可在系统浏览器中打开的独立访问地址；拿不到时为 null。 */
  standaloneUrl: string | null;
};

const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of listeners) listener();
}

export function subscribeRuntime(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

let permission: MicPermission = "unknown";
let blocked = false;

/** 已经尝试过采集并失败：让提示条立刻切到「需要独立访问」并给出入口。 */
export function markMicBlocked(): void {
  if (blocked) return;
  blocked = true;
  emit();
}

// 宿主就绪后模式会从「独立访问」切到「扩展方式」，界面需要跟着刷新。
subscribeReady(emit);

// 授权状态可以直接问浏览器，比「等尝试失败再解释」更早给出结论。
if (typeof navigator.permissions?.query === "function") {
  try {
    void navigator.permissions
      .query({ name: "microphone" as PermissionName })
      .then((status) => {
        permission = status.state as MicPermission;
        status.addEventListener?.("change", () => {
          permission = status.state as MicPermission;
          emit();
        });
        emit();
      })
      .catch(() => undefined);
  } catch {
    /* 该浏览器不支持查询 microphone */
  }
}

/** 是否嵌在宿主页面里（跨源时访问 window.top 会抛错，按嵌入处理）。 */
function isEmbedded(): boolean {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

/** 当前文档地址：只有 http(s) 才可能被系统浏览器直接打开。 */
function currentUrl(): string | null {
  try {
    const href = window.location.href;
    return /^https?:\/\//i.test(href) ? href : null;
  } catch {
    return null;
  }
}

export function runtimeInfo(): RuntimeInfo {
  const embedded = isEmbedded();
  const hostReady = isHostReady();
  // 被宿主嵌入即视为扩展方式：即使宿主握手还没完成，也不该报成「独立访问」。
  const mode: RuntimeMode = embedded || hostReady ? "extension" : "standalone";
  const secure = window.isSecureContext === true;
  const micApi = typeof navigator.mediaDevices?.getUserMedia === "function";
  const micUsable = micApi && permission !== "denied" && !blocked;
  // 本地服务可用时，sandbox iframe 里的录音改由宿主侧进程完成，不再要求面板能采麦克风
  const hostCapture = mode === "extension" && isServiceUsable();
  const url = currentUrl();
  const hostLine = hostReady ? "宿主连接：已就绪" : "宿主连接：未就绪（宿主能力稍后可用）";

  // 本地数据库（SQLite + 录音文件）能不能用：独立访问时取决于页面是否由本地服务托管。
  const dbLine = hasDirectService()
    ? isLocalAutoAccess()
      ? "本地数据库：可读写（已按固定地址 http://127.0.0.1:41933 自动接入）"
      : "本地数据库：可读写（当前页面由本地服务托管）"
    : isServiceUsable()
      ? "本地数据库：通过宿主代理访问"
      : "本地数据库：不可用；可在 OpenChamber 面板的「设置 → 本地数据库」里打开托管地址，或开启「允许本机网页直接访问数据库」";

  const micLine = !micApi
    ? "麦克风：不可用（当前上下文没有开放麦克风 API）"
    : permission === "denied"
      ? "麦克风：面板不可用（sandbox iframe 或站点权限未放行），改由本地服务采集"
      : blocked
        ? "麦克风：采集失败（见录音页异常提示）"
        : permission === "granted"
          ? "麦克风：已授权（面板可直接采集）"
          : "麦克风：可用，首次录音时浏览器会请求授权";

  if (mode === "extension") {
    return {
      mode,
      label: "扩展方式",
      summary: "当前通过 OpenChamber 扩展方式访问",
      details: [
        "运行方式：OpenChamber 面板（宿主 iframe）",
        hostLine,
        "宿主能力：会话、文件、集成密钥等可用",
        dbLine,
        micLine,
        hostCapture
          ? "录音方式：本地服务采集（服务调用系统录音程序，面板只收音频与状态）"
          : "录音方式：本地服务不可用；面板 iframe 也拿不到麦克风，无法真实录音",
        micUsable ? "" : "面板 iframe 为 sandbox 且没有 allow-same-origin，浏览器不会把麦克风交给它。",
        url ? `本页地址：${url}` : "本页地址：不可用",
        "含本地数据库的独立访问地址：在 设置 → 本地数据库 中查看并打开（本页由宿主托管，拿不到数据库）",
      ].filter(Boolean),
      embedded,
      secure,
      micApi,
      micPermission: permission,
      micBlocked: blocked,
      micUsable,
      hostCapture,
      standaloneUrl: url,
    };
  }

  return {
    mode,
    label: "独立访问",
    summary: "当前通过浏览器独立访问",
    details: [
      "运行方式：浏览器直接打开面板",
      "宿主能力：不可用，会话与文件相关操作走本地演示",
      dbLine,
      micLine,
      `安全上下文：${secure ? "是" : "否"}`,
    ],
    embedded,
    secure,
    micApi,
    micPermission: permission,
    micBlocked: blocked,
    micUsable,
    hostCapture,
    standaloneUrl: url,
  };
}

/** 麦克风拿不到时的处置建议：按环境给出可执行的一步。 */
export function micAdvice(reason: string): string {
  const info = runtimeInfo();
  if (info.mode === "extension") {
    return info.hostCapture
      ? `${reason}。录音已改由本地服务采集，请在「后台管理 → 录音设置 → 录音设备」确认本地服务找到了可用的录音程序与麦克风（ffmpeg / sox / arecord）。`
      : `${reason}。面板以 sandbox iframe 运行，浏览器不会把麦克风交给它；请先在 设置 → 扩展 中允许「会议」使用本地服务，让录音由本地服务执行。`;
  }
  if (!info.secure) {
    return `${reason}。请改用 http://localhost 或 https 打开面板后重试。`;
  }
  return `${reason}。请检查系统与浏览器的麦克风授权后重试。`;
}

/**
 * 查询由本地服务托管的独立访问地址。
 *
 * 该地址同时具备两种能力：顶层文档可以正常拿麦克风，页面又与本地服务同源，
 * 因此录音、转写与数据库读写都能用；拿不到时返回 null。
 */
async function servicePanelUrl(): Promise<string | null> {
  if (!isServiceUsable()) return null;
  try {
    const info = await serviceRequest<{ panelUrl?: string }>("GET", "/access");
    return typeof info?.panelUrl === "string" && info.panelUrl ? info.panelUrl : null;
  } catch {
    return null;
  }
}

/** 在系统浏览器中打开独立访问页面。 */
export async function openStandalone(): Promise<void> {
  const { standaloneUrl, mode } = runtimeInfo();

  // 优先打开本地服务托管的地址：独立访问下既能录音，也能读写本地数据库。
  const panelUrl = await servicePanelUrl();
  if (panelUrl) {
    if (mode === "extension" && isHostReady()) {
      const opened = await hostCall("在浏览器中打开", (client) => client.openUrl(panelUrl));
      if (opened !== null) {
        notify("success", "已在浏览器中打开独立访问页面（含本地数据库）");
        return;
      }
    } else {
      const opened = window.open(panelUrl, "_blank", "noopener,noreferrer");
      if (opened) {
        notify("success", "已在新标签页中打开独立访问页面（含本地数据库）");
        return;
      }
    }
    // 打不开窗口时至少让地址可复制（例如宿主没有浏览器会话）。
    await hostCall("复制独立访问地址", (client) => client.writeClipboard(panelUrl));
    notify("info", `独立访问地址已复制：${panelUrl}`);
    return;
  }

  if (!standaloneUrl) {
    // 面板被宿主以 srcDoc 方式渲染时拿不到自身地址，只能让用户从 OpenChamber 的访问地址进入。
    notify("error", "拿不到独立访问地址，请用浏览器直接打开 OpenChamber 的访问地址（如 http://127.0.0.1:端口）再进入「会议」面板");
    return;
  }
  if (mode === "extension" && isHostReady()) {
    // 扩展面板是 sandbox iframe，自己开不了窗口，交给宿主用默认浏览器打开。
    const opened = await hostCall("在浏览器中打开", (client) => client.openUrl(standaloneUrl));
    if (opened !== null) notify("success", "已在浏览器中打开独立访问页面");
    return;
  }
  // 顶层文档，或宿主不可用：自己开新标签页（sandbox 可能拦截，这时给出可复制的提示）。
  const opened = window.open(standaloneUrl, "_blank", "noopener,noreferrer");
  notify(opened ? "info" : "error", opened ? "已在新标签页中打开独立访问页面" : "浏览器拦截了新窗口，请手动打开该地址");
}
