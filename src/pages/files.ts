import { mountBadge, mountButton, mountCheckbox, mountText } from "@openchamber/sdk/ui";
import { onUnmount, track } from "../app/lifecycle";
import { addSection, card, iconButton, railCard, strip } from "../components/blocks";
import { icon } from "../components/icons";
import { host, hostCall, isHostReady, notify } from "../openchamber/host";
import { describeServiceError, describeServiceUnavailable } from "../openchamber/service";
import { ensureStoredAudioUrl } from "../services/host-capture";
import { dateTag, minutesText, picConversationText, picFileName, transcriptText } from "../services/meeting-text";
import {
  createExportDownload,
  createRecordingDownload,
  deliverToPic,
  loadPicStatus,
  renderMinutesDocx,
  serviceReady,
} from "../services/repository";
import type { MinutesRenderResult, PicStatusRecord } from "../services/repository";
import { meetingTitle, nameOf, state } from "../state/meeting";
import { templateValues } from "../state/minutes-template";
import type { ViewContext } from "../types";
import { el } from "../utils/dom";
import { safeFileName, saveBlob } from "../utils/download";
import { clampText, formatBytes, formatStamp, formatTimer } from "../utils/format";
import { buildDocx, buildXlsx } from "../utils/ooxml";
import { buildTextPdf } from "../utils/pdf";
import { zipBlob, zipTextBytes, type ZipSource } from "../utils/zip";

/**
 * 步骤 4：获取会议文件。
 *
 * 这一步是整场会议处理完成之后默认进入的页面，作用就是把会议产出的文件用起来：
 * 五份文件按「转写全文 → 会议纪要 PDF → 会议纪要 → 待办清单 → 原始录音」排列，
 * 每份都带文件大小、创建时间与文件说明，可直接下载、或点「预览」在右侧看内容；
 * 勾选其中几份，还能在列表底部打包下载成一个 zip。这里没有进行中的状态：能走到
 * 这一步，说明录音、转写、纪要都已就绪。
 *
 * 页面下半部分是「投递到 PIC」：会议产物也是个人材料，整理完会按后台配置自动投递
 * 一份到 PIC 的收件箱，这里展示投递目标与上次结果，也可以随时手工再投一次。
 */

/** 打包下载时取出的一份内容：文件名 + 字节 + 文件时间。 */
type PackEntry = ZipSource;

/** 列表里的一行；`setSize` / `setNote` 用于模板渲染回来后就地刷新这一行。 */
type ExportRowNode = {
  node: HTMLElement;
  setSize: (bytes: number) => void;
  setNote: (text: string) => void;
};

/** 一份可下载、可预览的会议文件。 */
type MeetingExport = {
  id: string;
  /** 文件类型图标。 */
  icon: string;
  /** 文件名：会议标题-文件名称（日期）.扩展名。 */
  name: string;
  /** 文件说明：这份文件里装了什么。 */
  note: string;
  /** 文件大小（字节）。 */
  size: number;
  /** 创建时间（毫秒时间戳）。 */
  createdAt: number;
  /** 预览用的文本内容。 */
  preview: string;
  /** 取出内容用于打包下载；没有本体（如没有录音）时返回空数组。 */
  pack: () => Promise<PackEntry[]>;
  /** 直接下载。 */
  save: () => Promise<void>;
};

/** 统一文件名：会议标题-文件名称（日期）.扩展名，例如「产品评审-转写全文（2026-10-3）.txt」。 */
function fileLabel(label: string, ext: string): string {
  return `${safeFileName(meetingTitle())}-${label}（${dateTag()}）.${ext}`;
}

/** 待办清单：表格数据（导出为 xlsx）。 */
function todoRows(): string[][] {
  const rows: string[][] = [["事项", "待办人", "预期时间", "状态"]];
  if (!state.todos.length) rows.push(["无待办", "-", "-", "-"]);
  for (const item of state.todos) {
    rows.push([item.title || "未命名待办", nameOf(item.ownerId), item.dueAt || "未填写", item.confirmed ? "已确认" : "待跟进"]);
  }
  return rows;
}

/** 待办清单：预览用的文本表格。 */
function todoPreview(): string {
  const lines = ["## 待办事项", "", "| 事项 | 待办人 | 预期时间 | 状态 |", "| --- | --- | --- | --- |"];
  if (!state.todos.length) lines.push("| 无待办 | - | - | - |");
  for (const item of state.todos) {
    lines.push(
      `| ${item.title || "未命名待办"} | ${nameOf(item.ownerId)} | ${item.dueAt || "未填写"} | ${
        item.confirmed ? "已确认" : "待跟进"
      } |`,
    );
  }
  return lines.join("\n");
}

/** 原始录音：没有音频本体时的预览就是录音清单。 */
function audioPreview(): string {
  if (!state.recordings.length) return "（本次会议没有录音）";
  return state.recordings
    .map((recording, index) => `${index + 1}. ${recording.name} · ${formatTimer(recording.durationMs)} · ${formatBytes(recording.sizeBytes)}`)
    .join("\n");
}

/**
 * 面板是不是跑在宿主的 sandbox iframe 里。
 *
 * 这种环境下浏览器不给面板下载权限（iframe 缺 allow-downloads），`<a download>`
 * 会被静默拦掉，必须改走「本地服务落盘 + 宿主用系统浏览器打开」这条路。
 */
function sandboxedByHost(): boolean {
  return host !== null && isHostReady();
}

/** 下载一份文件：沙箱里交给宿主，独立访问直接用浏览器下载。 */
async function deliver(name: string, blob: Blob): Promise<void> {
  if (!sandboxedByHost()) {
    saveBlob(name, blob);
    return;
  }
  try {
    const { url } = await createExportDownload(name, blob.type || "application/octet-stream", blob);
    const opened = await hostCall("下载", (client) => client.openUrl(url));
    if (opened !== null) notify("success", `已在浏览器中下载《${name}》`);
  } catch (error) {
    notify("error", `下载失败 · ${describeServiceError(error)}`);
  }
}

/** 下载原始录音：音频已在数据目录里，让服务登记一个指向原文件的下载地址。 */
async function deliverRecording(name: string): Promise<void> {
  const recording = state.recordings[0];
  if (!recording) {
    notify("info", "本次会议没有录音文件");
    return;
  }
  if (sandboxedByHost()) {
    try {
      const { url } = await createRecordingDownload(recording.id, name);
      const opened = await hostCall("下载", (client) => client.openUrl(url));
      if (opened !== null) notify("success", `已在浏览器中下载《${name}》`);
    } catch (error) {
      notify("error", `下载失败 · ${describeServiceError(error)}`);
    }
    return;
  }
  const url = recording.url ?? (await ensureStoredAudioUrl(recording.id));
  if (!url) {
    notify("error", "没有找到这段录音的音频文件");
    return;
  }
  try {
    const blob = await fetch(url).then((response) => response.blob());
    saveBlob(name, blob);
    if (state.recordings.length > 1) notify("info", `共 ${state.recordings.length} 段录音，本次下载第 1 段`);
  } catch {
    notify("error", "录音下载失败");
  }
}

/** Blob → 字节：打包下载时用。 */
const blobBytes = async (blob: Blob): Promise<Uint8Array<ArrayBuffer>> => new Uint8Array(await blob.arrayBuffer());

/** 纪要字数：与「确认会议内容」页右栏同一口径（摘要 + 过程 + 结论）。 */
const minutesChars = (): number => state.summary.length + state.process.length + state.conclusion.length;

/** 转写全文里的发言人数：同一个人多次发言只算一位。 */
const speakerCount = (): number => new Set(state.segments.map((segment) => segment.speakerId).filter(Boolean)).size;

/**
 * 会议产出的五份文件，顺序固定：转写全文 → 会议纪要 PDF → 会议纪要 → 待办清单 → 原始录音。
 *
 * 四份文档（含 PDF）是此刻生成的，「创建时间」因此用同一个时刻；原始录音记的是录音
 * 当时的时刻。内容先算成字节再登记大小：列表里的「文件大小」就是这份文件真实的字节数。
 */
function buildExports(): MeetingExport[] {
  const transcript = transcriptText();
  const minutes = minutesText();
  const rows = todoRows();
  const transcriptBytes = zipTextBytes(transcript);
  const minutesBlob = buildDocx(minutes.split("\n"));
  const minutesPdf = buildTextPdf(minutes);
  const todosBlob = buildXlsx(rows, "待办清单");
  const audioBytes = state.recordings.reduce((sum, item) => sum + item.sizeBytes, 0);
  const chars = minutesChars();

  const transcriptName = fileLabel("转写全文", "txt");
  const minutesPdfName = fileLabel("会议纪要", "pdf");
  const minutesName = fileLabel("会议纪要", "docx");
  const todosName = fileLabel("待办清单", "xlsx");
  const audioName = fileLabel("原始录音", "webm");

  const generatedAt = Date.now();
  const recordedAt = state.recordings[0]?.createdAt ?? generatedAt;

  /** 原始录音：一段录音一个文件，本体在数据目录里，打包时按需读回。 */
  async function packRecordings(): Promise<PackEntry[]> {
    const picked: PackEntry[] = [];
    for (const [index, recording] of state.recordings.entries()) {
      const url = recording.url ?? (recording.archived ? await ensureStoredAudioUrl(recording.id) : null);
      if (!url) continue;
      try {
        const blob = await fetch(url).then((response) => response.blob());
        picked.push({
          name: index === 0 ? audioName : fileLabel(`原始录音 ${index + 1}`, "webm"),
          bytes: await blobBytes(blob),
          date: new Date(recording.createdAt),
        });
      } catch {
        // 某一段读不回来不影响其余文件：包里的内容与界面上的说明仍然对得上
      }
    }
    return picked;
  }

  return [
    {
      id: "transcript",
      icon: "fileText",
      name: transcriptName,
      note: `${speakerCount()} 位发言人，${state.segments.length} 段发言`,
      size: transcriptBytes.length,
      createdAt: generatedAt,
      preview: transcript,
      pack: async () => [{ name: transcriptName, bytes: transcriptBytes, date: new Date(generatedAt) }],
      save: () => deliver(transcriptName, new Blob([transcript], { type: "text/plain;charset=utf-8" })),
    },
    {
      id: "minutes-pdf",
      icon: "filePdf",
      name: minutesPdfName,
      note: `会议纪要 PDF · 共 ${minutesPdf.pages} 页 · 总计 ${chars} 字`,
      size: minutesPdf.blob.size,
      createdAt: generatedAt,
      preview: minutes,
      pack: async () => [{ name: minutesPdfName, bytes: await blobBytes(minutesPdf.blob), date: new Date(generatedAt) }],
      save: () => deliver(minutesPdfName, minutesPdf.blob),
    },
    {
      id: "minutes",
      icon: "fileDoc",
      name: minutesName,
      note: `总计 ${chars} 字`,
      size: minutesBlob.size,
      createdAt: generatedAt,
      preview: minutes,
      pack: async () => [{ name: minutesName, bytes: await blobBytes(minutesBlob), date: new Date(generatedAt) }],
      save: () => deliver(minutesName, minutesBlob),
    },
    {
      id: "todos",
      icon: "fileSheet",
      name: todosName,
      note: `${state.todos.length} 条待办`,
      size: todosBlob.size,
      createdAt: generatedAt,
      preview: todoPreview(),
      pack: async () => [{ name: todosName, bytes: await blobBytes(todosBlob), date: new Date(generatedAt) }],
      save: () => deliver(todosName, todosBlob),
    },
    {
      id: "audio",
      icon: "fileAudio",
      name: audioName,
      note: `${state.recordings.length} 段原始录音`,
      size: audioBytes,
      createdAt: recordedAt,
      preview: audioPreview(),
      pack: packRecordings,
      save: () => deliverRecording(audioName),
    },
  ];
}

/** 步骤 4：获取会议文件。 */
export function mountFilesPage(ctx: ViewContext): void {
  const workspace = ctx.workspace;
  const files = buildExports();

  const rail = el("div", "cm-rail");
  const wrap = el("div");
  workspace.append(wrap, rail);

  // 默认不占右栏：会议文件卡片铺满整宽；点「预览」时右栏才出现，卡片让到左侧
  workspace.dataset.rail = "closed";
  onUnmount(() => {
    delete workspace.dataset.rail;
  });

  // 页头那一整块（步骤名、状态、说明）与下方内容重复，去掉，保持界面简洁。
  const main = card();
  main.head.remove();
  wrap.appendChild(main.section);

  /* ---------- 会议文件：勾选 + 字段说明 + 操作 ---------- */
  const listSection = addSection(main.section, "会议文件");
  listSection.meta.appendChild(el("span", undefined, `${files.length} 个文件`));

  // 默认全选：多数情况是四份都要，打开这一页就能直接点「打包下载」
  const selected = new Set(files.map((file) => file.id));
  const rowChecks = new Map<string, ReturnType<typeof mountCheckbox>>();

  const table = el("div", "cm-file-table");
  listSection.body.appendChild(table);

  /** 表头单元格：data-field 让窄容器样式能按字段定位（见 panel/index.html 的 @container）。 */
  function headCell(field: string, text: string): HTMLElement {
    const cell = el("span", undefined, text);
    cell.dataset.field = field;
    return cell;
  }

  const head = el("div", "cm-file-head");
  const headCheck = el("div", "cm-file-check");
  head.appendChild(headCheck);
  // 图标列没有表头：留一个空位，让下面的字段与每行的内容对齐
  head.appendChild(el("span", "cm-file-head-icon"));
  head.appendChild(headCell("name", "文件名"));
  head.appendChild(headCell("size", "文件大小"));
  head.appendChild(headCell("created", "创建时间"));
  head.appendChild(headCell("note", "文件说明"));
  head.appendChild(headCell("actions", "操作"));
  table.appendChild(head);

  const selectAll = track(
    mountCheckbox(headCheck, {
      label: "",
      checked: selected.size === files.length,
      onChange: (checked) => {
        selected.clear();
        if (checked) for (const file of files) selected.add(file.id);
        for (const [id, check] of rowChecks) check.update({ checked: selected.has(id) });
        syncSelection();
      },
    }),
  );

  /* ---------- 列表底部（右对齐）：打包下载 ---------- */
  const foot = el("div", "cm-file-foot");
  const footText = el("span", "cm-file-foot-text", "");
  const footActions = el("div", "cm-file-foot-actions");
  foot.append(footText, footActions);
  listSection.body.appendChild(foot);

  const packButton = track(
    mountButton(footActions, {
      label: "打包下载",
      size: "sm",
      onClick: () => void packSelected(),
    }),
  );

  /** 勾选变化后刷新底部计数、全选框与打包按钮：没选文件时按钮不可点。 */
  function syncSelection(): void {
    const picked = files.filter((file) => selected.has(file.id));
    footText.textContent = picked.length
      ? `已选择 ${picked.length} / ${files.length} 个文件 · 合计 ${formatBytes(picked.reduce((sum, file) => sum + file.size, 0))}`
      : `未选择文件 · 共 ${files.length} 个`;
    selectAll.update({ checked: picked.length === files.length });
    packButton.update({
      label: picked.length ? `打包下载（${picked.length}）` : "打包下载",
      disabled: picked.length === 0,
    });
  }

  /** 把勾选的文件打包成一个 zip 下载。 */
  async function packSelected(): Promise<void> {
    const picked = files.filter((file) => selected.has(file.id));
    if (!picked.length) {
      notify("info", "请先勾选要打包的文件");
      return;
    }
    try {
      const entries: PackEntry[] = [];
      // 没有本体的文件（如录音已不在数据目录里）如实报出来，而不是安静地少给一份
      const missing: string[] = [];
      for (const file of picked) {
        const packed = await file.pack();
        if (packed.length) entries.push(...packed);
        else missing.push(file.name);
      }
      if (!entries.length) {
        notify("error", "选中的文件没有可下载的内容");
        return;
      }
      if (missing.length) notify("info", `有 ${missing.length} 个文件没有可下载的内容，已跳过`);
      await deliver(`${safeFileName(meetingTitle())}-会议文件（${dateTag()}）.zip`, zipBlob(entries));
    } catch (error) {
      notify("error", `打包下载失败 · ${describeServiceError(error)}`);
    }
  }

  /* ---------- 右侧：文件预览（点「预览」才弹出） ---------- */
  const previewCard = railCard("文件预览");
  previewCard.node.hidden = true;
  const previewName = el("span", "cm-preview-name", "");
  previewCard.head.append(
    previewName,
    iconButton("close", "关闭预览", () => {
      previewCard.node.hidden = true;
      // 关掉预览就把右栏收回去，会议文件卡片重新铺满整宽
      workspace.dataset.rail = "closed";
    }),
  );
  const previewBody = el("div", "cm-preview");
  previewCard.node.appendChild(previewBody);
  const previewText = track(mountText(previewBody, { text: "" }));
  rail.appendChild(previewCard.node);

  function openPreview(file: MeetingExport): void {
    previewName.textContent = file.name;
    previewText.update({ text: clampText(file.preview || "（这个文件没有可预览的内容）", 20000) });
    previewCard.node.hidden = false;
    // 让出右侧给预览：会议文件卡片缩到左边，不会被预览面板盖住
    workspace.dataset.rail = "open";
  }

  /** 一行一个文件：勾选 + 类型图标 + 文件名 / 大小 / 创建时间 / 说明 + 预览 / 下载。 */
  function exportRow(file: MeetingExport): ExportRowNode {
    const row = el("div", "cm-file-row");

    const checkSlot = el("div", "cm-file-check");
    rowChecks.set(
      file.id,
      track(
        mountCheckbox(checkSlot, {
          label: "",
          checked: selected.has(file.id),
          onChange: (checked) => {
            if (checked) selected.add(file.id);
            else selected.delete(file.id);
            // 勾选框是受控的：状态要在 handle 上同步一次才会重画
            rowChecks.get(file.id)?.update({ checked });
            syncSelection();
          },
        }),
      ),
    );
    row.appendChild(checkSlot);

    const iconSlot = el("span", "cm-export-icon");
    iconSlot.appendChild(icon(file.icon, 16));
    row.appendChild(iconSlot);

    const name = el("div", "cm-file-name", file.name);
    // 文件名较长时会省略：悬停给出完整名字
    name.title = file.name;
    row.appendChild(name);

    const size = el("div", "cm-file-size", formatBytes(file.size));
    row.appendChild(size);
    row.appendChild(el("div", "cm-file-time", formatStamp(new Date(file.createdAt))));

    const note = el("div", "cm-file-note", file.note);
    note.title = file.note;
    row.appendChild(note);

    // 预览与下载同款样式：都是这一行的操作入口，不再一主一次
    const actions = el("div", "cm-file-actions");
    track(
      mountButton(actions, {
        label: "下载",
        variant: "outline",
        size: "xs",
        onClick: () => void file.save(),
      }),
    );
    track(
      mountButton(actions, {
        label: "预览",
        variant: "outline",
        size: "xs",
        onClick: () => openPreview(file),
      }),
    );
    row.appendChild(actions);

    return {
      node: row,
      setSize: (bytes) => {
        size.textContent = formatBytes(bytes);
      },
      setNote: (text) => {
        note.textContent = text;
        note.title = text;
      },
    };
  }

  const rowNodes = new Map<string, ExportRowNode>();
  for (const file of files) {
    const row = exportRow(file);
    rowNodes.set(file.id, row);
    table.appendChild(row.node);
  }
  syncSelection();

  /* ---------- 投递到 PIC：把这场会议交给个人智能管家 ---------- */

  // 会议产物是一种「个人材料」：整理完就顺手投递到 PIC 的收件箱，由它自己入队、
  // 抽取与整理。投递目标取自后台配置（默认是同工作区里的 pic/），这里只展示它、
  // 并在需要时手工补投一次。
  const picSection = addSection(main.section, "投递到 PIC");
  const picBadgeBox = el("span");
  picSection.meta.appendChild(picBadgeBox);
  const picBadge = track(mountBadge(picBadgeBox, { label: "读取中", tone: "neutral" }));

  const picStrip = strip("neutral", "正在读取投递目标…", "sparkles");
  picSection.body.appendChild(picStrip.node);

  const picRows = el("div", "cm-config");
  picRows.style.marginTop = "12px";
  picSection.body.appendChild(picRows);
  const picValues: Record<string, HTMLElement> = {};
  for (const [key, label] of [
    ["inbox", "收件箱"],
    ["mode", "投递方式"],
    ["last", "上次投递"],
  ] as Array<[string, string]>) {
    const row = el("div", "cm-config-row");
    row.appendChild(el("span", "cm-config-key", label));
    const value = el("span", "cm-config-val", "—");
    row.appendChild(value);
    picValues[key] = value;
    picRows.appendChild(row);
  }

  function setPicValue(key: string, text: string, empty = false): void {
    const node = picValues[key];
    if (!node) return;
    node.textContent = text;
    node.title = text;
    if (empty) node.dataset.empty = "true";
    else delete node.dataset.empty;
  }

  const picActions = el("div", "cm-form-bar");
  picActions.style.marginTop = "12px";
  const picDeliverBox = el("div");
  picActions.append(
    picDeliverBox,
    el(
      "div",
      "cm-note",
      "投递给 PIC 的是一份 Markdown（会议纪要 + 逐字记录），内容与上面的导出文件同源。PIC 按内容去重：反复投递同一场会议不会多出证据。",
    ),
  );
  picSection.body.appendChild(picActions);

  const picDeliverButton = track(
    mountButton(picDeliverBox, {
      label: "投递到 PIC",
      size: "sm",
      disabled: true,
      onClick: () => void deliverToPicNow(),
    }),
  );

  let picStatus: PicStatusRecord | null = null;

  /** 把服务返回的目标与上次投递结果画到界面上。 */
  function paintPic(): void {
    if (!picStatus) return;
    const target = picStatus.resolved;
    picBadge.update({
      label: picStatus.autoDeliver ? "自动投递" : "仅手动",
      tone: picStatus.autoDeliver ? "success" : "neutral",
    });
    picStrip.set(
      target.ready ? "success" : "warning",
      target.ready
        ? "会议整理完成后自动投递一份到 PIC；也可以在这里再投一次。"
        : target.reason,
    );
    setPicValue("inbox", target.ready ? target.inboxDir : "不可用", !target.ready);
    setPicValue("mode", picStatus.autoDeliver ? "整理完成后自动投递" : "只在你点击时投递");
    const last = picStatus.last;
    if (last && last.meetingId === state.id) {
      setPicValue("last", `${formatStamp(new Date(last.at))} · ${last.written ? "已写入" : "内容未变"} · ${last.name}`);
    } else {
      setPicValue("last", "（这场会议还没投递过）", true);
    }
    picDeliverButton.update({
      loading: false,
      label: last && last.meetingId === state.id ? "再投一次" : "投递到 PIC",
      disabled: !target.ready,
    });
  }

  /** 读取投递目标；服务不可用时说明原因，而不是留一行「不可用」。 */
  async function refreshPic(): Promise<void> {
    if (!serviceReady()) {
      picBadge.update({ label: "不可用", tone: "error" });
      picStrip.set("warning", await describeServiceUnavailable());
      setPicValue("inbox", "不可用", true);
      setPicValue("mode", "—", true);
      setPicValue("last", "—", true);
      picDeliverButton.update({ disabled: true });
      return;
    }
    try {
      picStatus = await loadPicStatus();
      paintPic();
    } catch (error) {
      const reason = describeServiceError(error);
      picBadge.update({ label: "读取失败", tone: "error" });
      picStrip.set("warning", reason);
      picDeliverButton.update({ disabled: true });
    }
  }

  /** 手工投递一次；自动投递失败时这里也是补投的入口。 */
  async function deliverToPicNow(): Promise<void> {
    const text = picConversationText();
    if (!text.trim()) {
      notify("info", "这场会议还没有可投递的内容");
      return;
    }
    picDeliverButton.update({ loading: true, label: "投递中" });
    try {
      const record = await deliverToPic({
        name: picFileName(),
        meetingId: state.id,
        content: new Blob([text], { type: "text/markdown;charset=utf-8" }),
      });
      notify(
        "success",
        record.written ? `已投递给 PIC：${record.name}` : "PIC 收件箱里已有同样内容，未重复写入",
      );
      await refreshPic();
    } catch (error) {
      notify("error", `投递失败 · ${describeServiceError(error)}`);
    } finally {
      picDeliverButton.update({ loading: false });
    }
  }

  void refreshPic();

  /* ---------- 启用中的纪要模板：渲染回来后就地替换「会议纪要」这一行 ---------- */

  let disposed = false;
  onUnmount(() => {
    disposed = true;
  });
  void applyTemplateMinutes();

  /**
   * 会议纪要的两份文件（docx 与 PDF）优先用「后台管理 → 会议纪要模板」里
   * 启用中的那份模板生成：两份都由服务按模板自己的版式产出（PDF 见 service/pdf.ts），
   * 于是字体、页边距、表格与页眉页脚完全一致，而不是由面板重画一遍。
   *
   * 模板存在本地服务的数据目录里，渲染要等一次服务往返，所以列表先按内置排版建出来；
   * 拿到结果后只更新纪要这两行的大小、说明与下载/打包内容，其余文件不受影响。
   * 没有启用模板、服务不可用或模板渲染失败时都保持内置排版，不会因为模板的问题让人拿不到文件。
   */
  async function applyTemplateMinutes(): Promise<void> {
    const entry = files.find((file) => file.id === "minutes");
    if (!entry) return;

    let result: MinutesRenderResult | null;
    try {
      result = await renderMinutesDocx(templateValues());
    } catch (error) {
      notify("info", `会议纪要模板没用上，已按内置排版生成 · ${describeServiceError(error)}`);
      return;
    }
    if (!result || disposed) return;

    const blob = result.blob;
    entry.size = blob.size;
    entry.pack = async () => [{ name: entry.name, bytes: await blobBytes(blob), date: new Date(entry.createdAt) }];
    entry.save = () => deliver(entry.name, blob);
    rowNodes.get(entry.id)?.setSize(blob.size);

    const pdfEntry = files.find((file) => file.id === "minutes-pdf");
    if (pdfEntry && result.pdf) {
      // PDF 由服务端按同一份模板排好：字体、页边距、表格与页眉页脚都与 docx 一致
      const pdfBlob = result.pdf;
      const pdfName = pdfEntry.name;
      pdfEntry.size = pdfBlob.size;
      pdfEntry.note = "会议纪要 PDF · 按模板排版，与 docx 同版式";
      pdfEntry.pack = async () => [{ name: pdfName, bytes: await blobBytes(pdfBlob), date: new Date(pdfEntry.createdAt) }];
      pdfEntry.save = () => deliver(pdfName, pdfBlob);
      rowNodes.get(pdfEntry.id)?.setSize(pdfBlob.size);
      rowNodes.get(pdfEntry.id)?.setNote(pdfEntry.note);
    }

    syncSelection();
  }
}
