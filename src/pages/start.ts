import { mountButton, mountEmpty, mountList } from "@openchamber/sdk/ui";
import type { Handle, ListItem, Tone } from "@openchamber/sdk/ui";
import { onUnmount, track } from "../app/lifecycle";
import { resumeStep } from "../app/status";
import { chipNode, iconButton, railCard } from "../components/blocks";
import { icon } from "../components/icons";
import { notify } from "../openchamber/host";
import { describeServiceError, describeServiceUnavailable } from "../openchamber/service";
import { resetPipeline } from "../services/ai-pipeline";
import { loadMeetingLibrary, openStoredMeeting } from "../services/meeting-library";
import { startRecording } from "../services/recorder";
import { serviceReady } from "../services/repository";
import { addRecording, startNewMeeting } from "../state/meeting";
import type { HistoryStatus, ViewContext } from "../types";
import { el } from "../utils/dom";
import { formatBytes, formatDateTime, formatTimer } from "../utils/format";

const STATUS_TONE: Record<HistoryStatus, Tone> = {
  已完成: "success",
  待确认: "warning",
  已归档: "neutral",
  录音: "neutral",
  确认参与人: "warning",
  确认会议内容: "warning",
  获取会议文件: "info",
};

/** 首页「最近历史会议」预览条数：超出部分引导到会议列表页查看。 */
const HISTORY_PREVIEW_LIMIT = 5;



/** 允许上传的音频扩展名（部分格式浏览器不会标注 audio/* MIME）。 */
const AUDIO_EXTENSIONS = [
  "wav",
  "wave",
  "mp3",
  "m4a",
  "aac",
  "flac",
  "ogg",
  "oga",
  "opus",
  "webm",
  "wma",
  "aiff",
  "aif",
  "amr",
  "caf",
  "3gp",
];

/** 首页已选音频：保存在模块级，切走再回到首页仍可继续转写。 */
type UploadPick = {
  name: string;
  sizeBytes: number;
  durationMs: number;
  url: string | null;
  /** 已写入会议录音列表的记录 id，未写入为 null。 */
  recordingId: string | null;
};

let pick: UploadPick | null = null;

function isAudioFile(file: File): boolean {
  if (file.type.startsWith("audio/")) return true;
  const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
  return AUDIO_EXTENSIONS.includes(extension);
}

/** 读取音频时长，读取失败按 0 处理。 */
function readAudioDuration(url: string): Promise<number> {
  return new Promise((resolve) => {
    const probe = new Audio();
    probe.preload = "metadata";
    probe.addEventListener(
      "loadedmetadata",
      () => resolve(Number.isFinite(probe.duration) ? Math.round(probe.duration * 1000) : 0),
      { once: true },
    );
    probe.addEventListener("error", () => resolve(0), { once: true });
    probe.src = url;
  });
}

/**
 * 落地页：中间「开始录音」，右侧「最近历史会议」。
 * 点击开始录音后切换到录音步骤。
 */
export function mountStartPage(ctx: ViewContext): void {
  const wrap = el("div");
  const rail = el("div", "cm-rail");
  ctx.workspace.append(wrap, rail);

  /* ---------- 中间：开始录音 ---------- */
  const hero = el("section", "cm-hero");
  wrap.appendChild(hero);

  const micButton = el("button", "cm-hero-mic");
  micButton.type = "button";
  micButton.title = "开始录音";
  micButton.setAttribute("aria-label", "开始录音");
  micButton.append(el("span", "cm-hero-mic-ring"), el("span", "cm-hero-mic-ring"));
  const micCircle = el("span", "cm-hero-mic-circle");
  micCircle.appendChild(icon("mic", 54));
  micButton.appendChild(micCircle);
  micButton.addEventListener("click", start);
  hero.appendChild(micButton);

  hero.appendChild(el("p", "cm-hero-hint", "点击上方按钮开始录音"));

  const clock = el("div", "cm-hero-clock", formatDateTime());
  hero.appendChild(clock);
  const clockTimer = window.setInterval(() => {
    clock.textContent = formatDateTime();
  }, 1000);
  onUnmount(() => window.clearInterval(clockTimer));

  const chips = el("div", "cm-chiprow cm-hero-chips");
  chips.append(chipNode("wave", "实时转写"), chipNode("users", "参与人确认"), chipNode("file", "会议文件"));
  hero.appendChild(chips);

  /* ---------- 右侧：最近历史会议（读本地数据库） ---------- */
  const historyCard = railCard("最近历史会议");
  const historyCount = el("span", "cm-rail-count", "读取中");
  historyCard.head.appendChild(historyCount);
  const historyBox = el("div", "cm-history");
  historyCard.node.appendChild(historyBox);
  const historyNote = el("div", "cm-rail-note", "正在读取本地会议记录…");
  historyCard.node.appendChild(historyNote);
  /* 记录超过预览条数时，卡片底部出现「查看更多」，跳转到会议列表页。 */
  const historyMore = el("div", "cm-history-more cm-hidden");
  historyCard.node.appendChild(historyMore);
  rail.appendChild(historyCard.node);

  let historyList: Handle<Record<string, unknown>> | null = null;
  let historyMoreHandle: Handle<{ label: string }> | null = null;
  onUnmount(() => {
    historyList?.dispose();
    historyList = null;
    historyMoreHandle?.dispose();
    historyMoreHandle = null;
  });

  /** 按会议总数决定是否展示「查看更多」（6 场及以上）：预览 5 条，其余进会议列表。 */
  function paintHistoryMore(total: number): void {
    const visible = total > HISTORY_PREVIEW_LIMIT;
    historyMore.classList.toggle("cm-hidden", !visible);
    if (!visible) return;
    historyMoreHandle?.dispose();
    historyMoreHandle = track(
      mountButton(historyMore, {
        label: "查看更多",
        variant: "outline",
        size: "sm",
        onClick: () => ctx.go("meetings"),
      }),
    );
  }

  function paintHistoryEmpty(title: string, body: string): void {
    const emptyBox = el("div");
    historyBox.replaceChildren(emptyBox);
    void mountEmpty(emptyBox, { title, body });
  }

  /** 从本地数据库读取历史会议；不可用时说明原因，不用演示数据顶替。 */
  async function loadHistory(): Promise<void> {
    if (!serviceReady()) {
      // 空状态只给一句话，可执行的步骤放在下面的说明里，避免同一段长文案出现两次
      const reason = await describeServiceUnavailable();
      historyCount.textContent = "不可用";
      paintHistoryEmpty("本地数据库不可用", "还没有连上本地服务。");
      historyNote.textContent = reason;
      paintHistoryMore(0);
      return;
    }
    try {
      const meetings = await loadMeetingLibrary(20);
      historyCount.textContent = `${meetings.length} 场`;
      if (!meetings.length) {
        paintHistoryEmpty("还没有会议记录", "完成一次录音后，会议会自动写入本地数据库。");
        historyNote.textContent = "";
        paintHistoryMore(0);
        return;
      }
      // 首页只看最近 5 条，其余通过卡片底部的「查看更多」进入会议列表页。
      const recent = meetings.slice(0, HISTORY_PREVIEW_LIMIT);
      const items: ListItem[] = recent.map((entry) => ({
        id: entry.id,
        title: entry.title,
        subtitle: `${entry.date} · ${entry.location}`,
        meta: formatTimer(entry.durationMs),
        badge: { label: entry.status, tone: STATUS_TONE[entry.status] },
      }));
      historyBox.replaceChildren();
      historyList = mountList(historyBox, {
        items,
        selectedId: null,
        ariaLabel: "最近历史会议",
        emptyText: "还没有会议记录",
        onSelect: (id) => void openMeeting(id),
      });
      paintHistoryMore(meetings.length);
      // 读取成功时不再展示数据来源说明，只在读不到时用它说明原因。
      historyNote.textContent = "";
    } catch (error) {
      historyCount.textContent = "读取失败";
      paintHistoryEmpty("读取会议记录失败", describeServiceError(error));
      historyNote.textContent = describeServiceError(error);
      paintHistoryMore(0);
    }
  }

  /* ---------- 右侧：上传音频转文字 ---------- */
  const uploadCard = railCard("上传音频转文字");
  uploadCard.head.appendChild(el("span", "cm-rail-count", "支持拖拽"));
  const uploadBody = el("div", "cm-upload");
  uploadCard.node.appendChild(uploadBody);

  const fileInput = el("input", "cm-hidden");
  fileInput.type = "file";
  fileInput.accept = `audio/*,${AUDIO_EXTENSIONS.map((extension) => `.${extension}`).join(",")}`;
  fileInput.addEventListener("change", () => {
    const file = fileInput.files?.[0];
    if (file) selectFile(file);
    fileInput.value = "";
  });
  uploadCard.node.appendChild(fileInput);

  const uploadActions = el("div", "cm-upload-actions");
  const convertBox = el("div", "cm-upload-main");
  const discardBox = el("div");
  uploadActions.append(convertBox, discardBox);
  uploadCard.node.appendChild(uploadActions);

  const convertButton = track(
    mountButton(convertBox, {
      label: "开始转文字",
      size: "sm",
      disabled: true,
      onClick: () => convert(),
    }),
  );
  discardBox.appendChild(iconButton("trash", "移除已选音频", () => clearPick()));
  uploadCard.node.appendChild(
    el("div", "cm-rail-note", "上传的音频会加入本次会议的录音文件，并使用「后台管理 → 录音设置」里的语音转文字模型转为文字。"),
  );
  rail.appendChild(uploadCard.node);

  /* 拖拽落点在卡片之外时，拦截浏览器默认的「打开文件」行为。 */
  const swallowDrag = (event: DragEvent): void => event.preventDefault();
  document.addEventListener("dragover", swallowDrag);
  document.addEventListener("drop", swallowDrag);
  onUnmount(() => {
    document.removeEventListener("dragover", swallowDrag);
    document.removeEventListener("drop", swallowDrag);
  });

  function paintUpload(): void {
    uploadBody.replaceChildren(pick ? buildPickedRow() : buildDropZone());
    if (pick) uploadBody.appendChild(el("div", "cm-file-hint", "拖拽新的音频文件即可替换"));
    convertButton.update({ disabled: !pick });
    discardBox.classList.toggle("cm-hidden", !pick);
  }

  /** 让节点支持拖入音频（拖拽区与已选文件行共用）。 */
  function wireDropTarget(node: HTMLElement): void {
    node.addEventListener("dragover", (event) => {
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
      node.dataset.over = "true";
    });
    node.addEventListener("dragleave", () => {
      delete node.dataset.over;
    });
    node.addEventListener("drop", (event) => {
      event.preventDefault();
      delete node.dataset.over;
      const file = event.dataTransfer?.files?.[0];
      if (file) selectFile(file);
    });
  }

  /** 拖拽区：支持拖入音频，也支持点击/回车打开文件选择框。 */
  function buildDropZone(): HTMLElement {
    const drop = el("div", "cm-drop");
    drop.tabIndex = 0;
    drop.setAttribute("role", "button");
    drop.setAttribute("aria-label", "上传音频文件");
    const badge = el("span", "cm-drop-icon");
    badge.appendChild(icon("upload", 20));
    drop.appendChild(badge);
    drop.appendChild(el("div", "cm-drop-title", "拖拽音频文件到这里"));
    drop.appendChild(el("div", "cm-drop-hint", "支持 wav、mp3、m4a 等格式，也可点击选择文件"));

    drop.addEventListener("click", () => fileInput.click());
    drop.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" && event.key !== " ") return;
      event.preventDefault();
      fileInput.click();
    });
    wireDropTarget(drop);
    return drop;
  }

  function buildPickedRow(): HTMLElement {
    const row = el("div", "cm-file");
    wireDropTarget(row);
    row.title = "拖拽新的音频文件即可替换";
    const badge = el("span", "cm-file-icon");
    badge.appendChild(icon("wave", 16));
    row.appendChild(badge);

    const main = el("div", "cm-file-main");
    main.appendChild(el("div", "cm-file-name", pick?.name ?? ""));
    const duration = pick?.durationMs ? formatTimer(pick.durationMs) : "读取时长中";
    main.appendChild(el("div", "cm-file-meta", `${formatBytes(pick?.sizeBytes ?? 0)} · ${duration}`));
    row.appendChild(main);
    return row;
  }

  function selectFile(file: File): void {
    if (!isAudioFile(file)) {
      notify("error", `仅支持音频文件 · ${file.name}`);
      return;
    }
    if (pick?.url && !pick.recordingId) URL.revokeObjectURL(pick.url);
    const url = URL.createObjectURL(file);
    pick = { name: file.name, sizeBytes: file.size, durationMs: 0, url, recordingId: null };
    paintUpload();
    void readAudioDuration(url).then((durationMs) => {
      if (!pick || pick.url !== url) return;
      pick.durationMs = durationMs;
      if (uploadBody.isConnected) paintUpload();
    });
  }

  function clearPick(): void {
    if (!pick) return;
    if (pick.url && !pick.recordingId) URL.revokeObjectURL(pick.url);
    pick = null;
    paintUpload();
  }

  /** 把已选音频加入会议录音，并进入第二步「确认参与人」。 */
  function convert(): void {
    if (!pick) return;
    if (!pick.recordingId) {
      const recording = addRecording({
        name: pick.name,
        durationMs: pick.durationMs,
        sizeBytes: pick.sizeBytes,
        url: pick.url,
      });
      pick.recordingId = recording.id;
    }
    // 上传的音频同样走归档流程：先落本地数据目录，再进数据库；
    // 随后自动进入「AI处理声音」，由它跑完整段转写
    resetPipeline();
    notify("success", `已上传《${pick.name}》，开始转写文字`);
    ctx.go("audio");
  }

  function start(): void {
    // 从落地页开始录音即开启新会议：先清掉上一场，避免旧录音与旧名单混进来。
    resetPipeline();
    startNewMeeting();
    ctx.go("record");
    void startRecording();
  }

  /** 打开一场历史会议：从数据库读回全部资料，再回到这场会议当前该处理的那一步。 */
  async function openMeeting(id: string): Promise<void> {
    try {
      const meeting = await openStoredMeeting(id);
      historyList?.update({ selectedId: id });
      ctx.refreshTitle();
      ctx.refreshChrome();
      notify("info", `已载入《${meeting.title}》`);
      // 会议做到哪一步就停在哪一步：已经跑完的后台步骤不会被当成没跑过
      ctx.go(resumeStep());
    } catch (error) {
      notify("error", `载入会议失败 · ${describeServiceError(error)}`);
    }
  }

  paintUpload();
  void loadHistory();
}
