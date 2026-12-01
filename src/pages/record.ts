import { mountBadge, mountButton, mountEmpty } from "@openchamber/sdk/ui";
import type { Handle, Tone } from "@openchamber/sdk/ui";
import { onUnmount, track } from "../app/lifecycle";
import { addSection, bar, card, iconButton, railCard, strip } from "../components/blocks";
import { icon } from "../components/icons";
import { notify } from "../openchamber/host";
import { ensureStoredAudioUrl } from "../services/host-capture";
import {
  asrSnapshot,
  elapsedMs,
  meterLevel,
  pauseRecording,
  recorder,
  startRecording,
  stopRecording,
  subscribeRecorder,
  subscribeSegments,
} from "../services/recorder";
import type { AsrSnapshot } from "../services/recorder";
import { speakerNameOf, state, totalDuration } from "../state/meeting";
import type { ViewContext } from "../types";
import { PCM_BYTES_PER_MS } from "../utils/audio";
import { el } from "../utils/dom";
import { formatBytes, formatSegTime, formatStamp, formatTimer } from "../utils/format";

/** 识别服务状态 → 进度卡徽标。 */
function asrBadge(snapshot: AsrSnapshot, live: boolean, lagMs: number): { label: string; tone: Tone } {
  if (!live) return { label: "已同步", tone: "success" };
  if (snapshot.state === "connecting") return { label: "连接中", tone: "primary" };
  if (snapshot.state === "error") return { label: "已断开", tone: "error" };
  if (snapshot.state === "live") {
    return lagMs > 3000
      ? { label: `延迟 ${Math.round(lagMs / 1000)} 秒`, tone: "warning" }
      : { label: "已同步", tone: "success" };
  }
  return { label: "演示转写", tone: "neutral" };
}

/** 步骤 1：录音。 */
export function mountRecordPage(ctx: ViewContext): void {
  const workspace = ctx.workspace;

  const wrap = el("div");
  const rail = el("div", "cm-rail");
  workspace.append(wrap, rail);

  /* ---------- main card ---------- */
  // 页头那一整块（会议标题、录音状态、开始时刻、只读提示）与下方内容重复，去掉，保持界面简洁。
  const main = card();
  main.head.remove();
  wrap.appendChild(main.section);

  const timelineSection = addSection(main.section, "实时会议记录");
  /** 录音开始时刻：紧跟「实时会议记录」，录音开始后按真实时间刷新。 */
  const startedMeta = el("span", "cm-note", "");
  startedMeta.hidden = true;
  const timelineTitle = timelineSection.block.querySelector(".cm-section-title") as HTMLElement | null;
  timelineTitle?.after(startedMeta);
  const recordedMeta = el("span", undefined, "");
  timelineSection.meta.appendChild(recordedMeta);
  /** 记录区域自己内部滚动：新内容追加时在框内跟随到底部，整页不用跟着往下跑。 */
  const timelineBox = el("div", "cm-timeline-box");
  const timeline = el("div", "cm-timeline");
  timelineBox.appendChild(timeline);
  timelineSection.body.appendChild(timelineBox);
  const timelineFoot = el("div", "cm-timeline-foot");
  timelineSection.body.appendChild(timelineFoot);

  const filesSection = addSection(main.section, "录音文件");
  const filesMeta = el("div", "cm-section-meta");
  filesSection.meta.appendChild(filesMeta);
  const filesBody = el("div");
  filesSection.body.appendChild(filesBody);

  /* ---------- rail: recording ---------- */
  const recCard = railCard("录音状态");
  recCard.node.classList.add("cm-rail-rec");
  const meter = el("div", "cm-meter", "00:00");
  recCard.node.appendChild(meter);
  recCard.node.appendChild(el("div", "cm-meter-label", "会议已录音时长"));

  // 满宽电平条：录音时跟随麦克风音量起伏，其余状态下收敛成一条基线。
  const levelStrip = el("div", "cm-live-wave");
  levelStrip.dataset.state = "idle";
  const levelBars: HTMLElement[] = [];
  for (let i = 0; i < 28; i += 1) {
    const stub = el("i");
    levelBars.push(stub);
    levelStrip.appendChild(stub);
  }
  recCard.node.appendChild(levelStrip);

  /** 按当前麦克风电平刷新满宽波形。 */
  function drawLevel(): void {
    const level = meterLevel() / 100;
    const now = performance.now();
    for (let i = 0; i < levelBars.length; i += 1) {
      const envelope = Math.sin((i / (levelBars.length - 1)) * Math.PI);
      const noise = 0.55 + 0.45 * Math.abs(Math.sin(now / 260 + i * 0.7));
      levelBars[i].style.height = `${4 + envelope * (6 + level * 34) * noise}px`;
    }
  }

  /** 非录音状态：波形回落为基线。 */
  function resetLevel(): void {
    for (const bar of levelBars) bar.style.height = "4px";
  }

  let levelFrame = 0;
  /** 录音期间逐帧刷新波形，保证跟随音量的连贯性。 */
  function tickLevel(): void {
    if (recorder.state !== "recording") {
      levelFrame = 0;
      return;
    }
    drawLevel();
    levelFrame = requestAnimationFrame(tickLevel);
  }

  function startLevel(): void {
    if (!levelFrame) levelFrame = requestAnimationFrame(tickLevel);
  }

  function stopLevel(): void {
    if (levelFrame) cancelAnimationFrame(levelFrame);
    levelFrame = 0;
    resetLevel();
  }

  const recStrip = strip("success", "等待开始录音", "check");
  recCard.node.appendChild(recStrip.node);

  const recActions = el("div", "cm-rail-actions");
  const startBox = el("div");
  const pauseBox = el("div");
  const stopBox = el("div");
  recActions.append(startBox, pauseBox, stopBox);
  recCard.node.appendChild(recActions);
  rail.appendChild(recCard.node);

  // 未开始录音时只提供「开始录音」；录音中 / 暂停时只保留「暂停（继续录音）」与「结束会议」。
  // 三个按钮统一用标准尺寸与标准变体，并在文字前补一个图标。
  const startButton = track(
    mountButton(startBox, {
      label: "开始录音",
      onClick: () => void startRecording(),
    }),
  );
  const pauseButton = track(
    mountButton(pauseBox, {
      label: "暂停",
      variant: "outline",
      onClick: () => pauseRecording(),
    }),
  );
  const stopButton = track(
    mountButton(stopBox, {
      label: "结束会议",
      onClick: () => {
        // 本地服务采集要等它收尾（杀进程、回写 WAV 头）后再离开录音页；
        // 录音结束后自动进入「AI处理声音」，不需要用户再点一次
        void stopRecording().then(() => ctx.go("audio"));
      },
    }),
  );

  /** SDK 按钮只渲染文字，这里补上前置图标。 */
  const withIcon = (box: HTMLElement, name: string): void => {
    box.querySelector(".oc-sdk-btn")?.prepend(icon(name, 15));
  };
  withIcon(startBox, "mic");
  withIcon(pauseBox, "pause");
  withIcon(stopBox, "stop");

  /**
   * 录音已经结束（有录音、又不在录）时，这一页是只读的结果页：
   * 不能再补录，也不能删录音。只读的判断只看录音状态，与停在哪一步无关。
   */
  const readOnly = (): boolean => recorder.state === "idle" && state.recordings.length > 0;

  /* ---------- 录音期间锁定录音卡片之外的按钮 ---------- */
  const app = workspace.closest(".cm-app") as HTMLElement | null;
  let hintAt = 0;

  const blockOtherClicks = (event: MouseEvent): void => {
    if (recorder.state === "idle") return;
    const target = event.target as HTMLElement | null;
    const control = target?.closest("button, a, input, select, [role='button']") as HTMLElement | null;
    if (!control || recActions.contains(control)) return;
    event.preventDefault();
    event.stopPropagation();
    const now = performance.now();
    if (now - hintAt > 1600) {
      hintAt = now;
      notify("info", "录音进行中，请先「暂停」或点击「结束会议」");
    }
  };
  document.addEventListener("click", blockOtherClicks, true);

  /* ---------- rail: recognition ---------- */
  const progressCard = railCard("实时识别进度");
  const lagBadgeBox = el("div");
  progressCard.head.appendChild(lagBadgeBox);
  const lagBadge = track(mountBadge(lagBadgeBox, { label: "已同步", tone: "success" }));

  const progressValue = el("div", "cm-progress-value");
  const recognizedLabel = el("span", undefined, "已识别");
  const recognizedValue = el("b", undefined, "00:00");
  progressValue.append(recognizedLabel, recognizedValue);
  progressCard.node.appendChild(progressValue);

  const recognizedBar = bar(100);
  recognizedBar.node.style.marginTop = "10px";
  progressCard.node.appendChild(recognizedBar.node);
  const progressNote = el("div", "cm-rail-note", "");
  progressCard.node.appendChild(progressNote);

  /**
   * 诊断行：扩展方式下音频要经过「录音程序 → 本地服务 → 识别服务」，
   * 延迟高时先用这几个数判断是谁慢，而不是凭感觉怀疑桥接。
   * 采集/推送速率都是相对真实时间的倍数，1.00× 表示音频按实时速率流动。
   */
  const diagRow = (key: string): HTMLElement => {
    const row = el("div", "cm-config-row");
    row.appendChild(el("span", "cm-config-key", key));
    const value = el("span", "cm-config-val", "—");
    row.appendChild(value);
    diagBox.appendChild(row);
    return value;
  };
  const diagBox = el("div", "cm-config");
  const diagCapture = diagRow("采集速率");
  const diagPush = diagRow("推送速率");
  const diagFactor = diagRow("识别实时率");
  const diagBacklog = diagRow("识别积压");
  const diagNoise = diagRow("静音底噪");
  progressCard.node.appendChild(diagBox);

  /* 识别服务跟不上时给出可执行结论：链路正常，慢的是服务端 */
  const diagHint = el("div", "cm-strip cm-hidden");
  diagHint.dataset.tone = "warning";
  diagHint.appendChild(icon("alert", 13));
  const diagHintText = el("span");
  diagHint.appendChild(diagHintText);
  progressCard.node.appendChild(diagHint);

  rail.appendChild(progressCard.node);

  /* ---------- rail: anomalies ---------- */
  const anomalyCard = railCard("异常提示");
  const anomalyBody = el("div");
  anomalyBody.style.marginTop = "10px";
  anomalyCard.node.appendChild(anomalyBody);
  rail.appendChild(anomalyCard.node);

  const paintAnomalies = (): void => {
    anomalyBody.replaceChildren();
    if (!state.anomalies.length) {
      anomalyBody.appendChild(strip("neutral", "暂无异常，录音与识别均正常。").node);
      return;
    }
    for (const item of state.anomalies) {
      const alert = el("div", "cm-alert");
      alert.appendChild(icon("alert", 14));
      const text = el("div");
      text.appendChild(el("div", "cm-alert-title", item.title));
      text.appendChild(el("div", "cm-alert-body", item.body));
      alert.appendChild(text);
      anomalyBody.appendChild(alert);
    }
  };
  paintAnomalies();

  /* ---------- live wiring ---------- */
  let emptyHandle: { dispose: () => void } | null = null;


  const paintTimeline = (): void => {
    emptyHandle?.dispose();
    emptyHandle = null;
    timeline.replaceChildren();
    if (!state.segments.length) {
      const emptyBox = el("div");
      timeline.appendChild(emptyBox);
      emptyHandle = mountEmpty(emptyBox, {
        title: "还没有记录内容",
        body: "点击右侧「开始录音」，会议内容会实时转写并追加到这里。",
      });
    } else {
      // 时间是每段音频的位置；说话人只有做过分离（diarization）的会议才有。
      state.segments.forEach((segment, index) => {
        const row = el("div", "cm-seg");
        if (index === state.segments.length - 1) row.dataset.latest = "true";
        const speaker = speakerNameOf(segment.speakerId);
        if (speaker) row.dataset.speaker = "true";
        row.appendChild(el("div", "cm-seg-time", formatSegTime(segment.at)));
        if (speaker) row.appendChild(el("div", "cm-seg-speaker", speaker));
        row.appendChild(el("div", "cm-seg-text", segment.text));
        timeline.appendChild(row);
      });
    }
    recordedMeta.textContent = `已记录 ${state.segments.length} 段`;
  };

  let fileHandles: Array<Handle<Record<string, unknown>>> = [];
  /** 录音文件行里的删除按钮：录音结束后整页只读，它们要一起禁用。 */
  const deleteButtons: HTMLButtonElement[] = [];
  const paintFiles = (): void => {
    for (const handle of fileHandles) handle.dispose();
    fileHandles = [];
    deleteButtons.length = 0;
    filesBody.replaceChildren();
    filesMeta.replaceChildren();
    filesMeta.appendChild(el("span", undefined, `${state.recordings.length} 段 · 共 ${formatTimer(totalDuration())}`));
    if (!state.recordings.length) {
      filesMeta.replaceChildren(el("span", undefined, "暂无录音"));
      const emptyBox = el("div");
      filesBody.appendChild(emptyBox);
      fileHandles.push(
        mountEmpty(emptyBox, { title: "还没有录音文件", body: "开始录音后会自动分段保存。" }) as unknown as Handle<
          Record<string, unknown>
        >,
      );
      return;
    }
    const rows = el("div", "cm-rows");
    filesBody.appendChild(rows);
    for (const recording of state.recordings) {
      const item = el("div", "cm-item");
      const top = el("div", "cm-item-top");

      // 本地服务采集的录音没有现成的 Blob 地址，音频在数据目录里：点开时按分块读回
      const fetchable = !recording.url && recording.archived === true;
      const playButton = el("button", "cm-iconbtn");
      playButton.type = "button";
      playButton.title = recording.url ? "试听" : fetchable ? "试听（从本地服务读取音频）" : "这段录音没有音频文件";
      playButton.disabled = !recording.url && !fetchable;
      playButton.appendChild(icon("play", 15));
      if (recording.url || fetchable) {
        let audio: HTMLAudioElement | null = null;
        playButton.addEventListener("click", () => {
          void (async () => {
            if (!audio) {
              playButton.disabled = true;
              playButton.title = "正在读取音频…";
              const url = recording.url ?? (await ensureStoredAudioUrl(recording.id));
              playButton.disabled = false;
              playButton.title = "试听";
              if (!url) {
                notify("error", "本地服务里没有找到这段录音的音频文件");
                return;
              }
              recording.url = url;
              audio = new Audio(url);
            }
            if (audio.paused) {
              void audio.play();
              playButton.replaceChildren(icon("pause", 15));
              audio.addEventListener("ended", () => playButton.replaceChildren(icon("play", 15)), { once: true });
            } else {
              audio.pause();
              playButton.replaceChildren(icon("play", 15));
            }
          })();
        });
      }
      top.appendChild(playButton);

      const mainText = el("div", "cm-item-main");
      mainText.appendChild(el("div", "cm-item-title", recording.name));
      mainText.appendChild(
        el(
          "div",
          "cm-item-sub",
          `${formatTimer(recording.durationMs)} · ${formatBytes(recording.sizeBytes)} · ${new Date(
            recording.createdAt,
          ).toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" })}`,
        ),
      );
      top.appendChild(mainText);

      const badgeBox = el("div", "cm-slot");
      top.appendChild(badgeBox);
      fileHandles.push(mountBadge(badgeBox, { label: "已转写", tone: "success" }) as unknown as Handle<Record<string, unknown>>);

      item.appendChild(top);
      const meta = el("div", "cm-item-meta");
      const removeButton = iconButton(
        "trash",
        "删除录音",
        () => {
          state.recordings = state.recordings.filter((entry) => entry.id !== recording.id);
          paintFiles();
          paintRecorder();
        },
        "error",
      );
      deleteButtons.push(removeButton);
      meta.appendChild(removeButton);
      meta.appendChild(el("div", "cm-note", "转写文本已同步到会议记录"));
      item.appendChild(meta);

      rows.appendChild(item);
    }
  };

  /**
   * 诊断行：把「音频速率 / 发送帧率 / 服务端实时率 / 积压」摊在界面上。
   *
   * 采集与推送速率都以真实时间为基准：1.00× 说明音频是按实时速率流动的，
   * 那么积压只增不减就只能是识别服务本身处理不过来，而不是桥接或采集的问题。
   */
  function paintDiagnostics(snapshot: AsrSnapshot, lagMs: number): void {
    const set = (node: HTMLElement, text: string, empty = false): void => {
      node.textContent = text;
      node.dataset.empty = String(empty);
    };
    const host = recorder.host;
    if (recorder.state === "idle") {
      for (const node of [diagCapture, diagPush, diagFactor, diagBacklog, diagNoise]) set(node, "—", true);
      diagHint.classList.add("cm-hidden");
      return;
    }
    // 采集速率：本地服务采集时用「已收音频字节数 ÷ 服务端记录的时长」，
    // 面板自己采集时就是「已送入时长 ÷ 真实时长」
    const capturedMs = host?.capturedMs || elapsedMs();
    const pushRate = capturedMs > 0 ? snapshot.pushedMs / capturedMs : 0;
    if (host) {
      // 本地服务采集：音频字节数 ÷ 32 就是音频时长，再除以服务端记录的真实时长
      const audioRate = capturedMs > 0 ? host.audioBytes / PCM_BYTES_PER_MS / capturedMs : 0;
      const kbPerSecond = host.audioBytes / 1024 / Math.max(0.1, capturedMs / 1000);
      set(diagCapture, `${audioRate.toFixed(2)}× 实时 · ${kbPerSecond.toFixed(1)} KB/s（本地服务采集）`);
    } else {
      set(diagCapture, `${pushRate.toFixed(2)}× 实时 · 浏览器麦克风直采`);
    }
    set(
      diagPush,
      `${pushRate.toFixed(2)}× 实时 · ${snapshot.framesPerSecond} 帧/秒${
        host ? `（原始 PCM ${snapshot.chunksPerSecond} 块/秒）` : ""
      }`,
    );
    set(
      diagFactor,
      snapshot.realtimeFactor > 0 ? `${snapshot.realtimeFactor.toFixed(2)}× 音频` : "—",
      snapshot.realtimeFactor <= 0,
    );
    set(
      diagBacklog,
      `${(lagMs / 1000).toFixed(1)} 秒${snapshot.pendingTurns ? ` · ${snapshot.pendingTurns} 轮待返回` : ""}`,
    );
    // 静音不进识别服务：跳过越多，服务端每秒要处理的话音就越少（这是省算力的主要手段）
    const silenceShare = snapshot.sourceMs > 0 ? (snapshot.silenceMs / snapshot.sourceMs) * 100 : 0;
    set(
      diagNoise,
      host
        ? `${Math.round(host.noiseFloor)}% · 已跳过静音 ${silenceShare.toFixed(0)}%（不进识别服务）`
        : "浏览器已降噪（无需门限）",
      !host,
    );

    // 只有「因为识别服务追不上而真跳过话音」才需要提醒（静音跳过是正常省算力）
    const skipped = snapshot.skippedMs;
    const behind = snapshot.state === "live" && (snapshot.pendingTurns >= 2 || lagMs > 10_000);
    diagHint.classList.toggle("cm-hidden", !(skipped > 0 || behind));
    if (skipped > 0) {
      diagHintText.textContent = `识别服务跟不上实时音频，已跳过 ${(skipped / 1000).toFixed(
        1,
      )} 秒话音的实时转写，避免延迟越积越大。录音文件完整保留了全部音频，进入第二步「确认参与人」会自动补做整段转写——也可以先换更小的模型或开启 GPU 再重录。`;
    } else if (behind) {
      diagHintText.textContent = `识别服务处理不过来：已积压 ${(lagMs / 1000).toFixed(
        1,
      )} 秒（${snapshot.pendingTurns} 轮待返回）。音频按实时速率送入、静音也已经不送了，瓶颈在识别服务本身——积压超过 12 秒就会开始跳过话音以控制延迟，换更小的模型或开启 GPU 后会明显好转。`;
    }
  }

  function paintRecorder(): void {
    const live = recorder.state !== "idle";
    const total = live ? recorder.baseMs + elapsedMs() : totalDuration();
    // 还没开始录音时不占位：这一段只有真的开始录音后才出现
    const startedAt = recorder.startedAt;
    startedMeta.textContent = startedAt ? `录音开始时间 ${formatStamp(new Date(startedAt))}` : "";
    startedMeta.hidden = !startedAt;
    const snapshot = asrSnapshot();
    // 已识别 = 已返回完整结果的音频时长；延迟 = 已送入但尚未返回的部分。
    const sentMs = Math.min(snapshot.pushedMs, elapsedMs());
    const recognized = live ? recorder.baseMs + Math.min(snapshot.finalizedMs, elapsedMs()) : total;
    const lag = live ? Math.max(0, sentMs - snapshot.finalizedMs) : 0;
    paintDiagnostics(snapshot, lag);

    meter.textContent = formatTimer(total);
    meter.dataset.state = recorder.state === "idle" ? "idle" : "live";
    levelStrip.dataset.state = recorder.state === "recording" ? "live" : "idle";
    if (app) app.dataset.recording = live ? "true" : "false";

    if (recorder.state === "recording") {
      // 采集来源要说清楚：扩展方式下录音由本地服务完成，用户才能据此排错
      const source = recorder.micSource === "host" ? `本地服务采集（${recorder.captureLabel}）· ` : "";
      // 演示文本要一眼可见，避免被当成真实识别结果。
      recStrip.set(
        recorder.demo ? "warning" : "busy",
        recorder.demo ? "正在录音 · 当前为演示文本" : `正在录音 · ${source}实时转写中`,
      );
      startBox.hidden = true;
      pauseBox.hidden = false;
      pauseButton.update({ disabled: false, label: "暂停" });
      stopButton.update({ disabled: false, label: "结束会议" });
    } else if (recorder.state === "paused") {
      recStrip.set("warning", "录音已暂停 · 转写已暂停");
      startBox.hidden = true;
      pauseBox.hidden = false;
      pauseButton.update({ disabled: false, label: "继续录音" });
      stopButton.update({ disabled: false, label: "结束会议" });
    } else {
      // 录音已经结束：这一页是「录音已完成」的结果页，用来查看录了什么、转写了多少
      const recorded = state.recordings.length > 0;
      recStrip.set(
        recorded ? "success" : "neutral",
        recorded
          ? `录音已完成 · 共 ${state.recordings.length} 段 · 逐字记录 ${state.segments.length} 段`
          : "尚未开始录音",
      );
      startBox.hidden = false;
      pauseBox.hidden = true;
      // 录音已经结束时不能再补录：这一步已经是只读的结果页
      startButton.update({ disabled: readOnly(), label: "开始录音" });
      const startNode = startBox.querySelector(".oc-sdk-btn") as HTMLButtonElement | null;
      if (startNode) {
        startNode.title = readOnly() ? "本次会议录音已完成，如需重新录制请从首页开始新会议" : "";
      }
      stopButton.update({ disabled: true, label: "结束会议" });
    }

    // 整页只读：删除录音也一并关掉（试听只是回放，保持可用）
    for (const button of deleteButtons) button.disabled = readOnly();

    lagBadge.update(asrBadge(snapshot, live, lag));
    recognizedValue.textContent = formatTimer(recognized);
    recognizedBar.set(total ? (recognized / total) * 100 : 0);
    progressNote.textContent = live
      ? snapshot.state === "off"
        ? `${snapshot.detail || "未接入识别服务"}，当前记录内容为演示文本`
        : snapshot.state === "error"
          ? `${snapshot.detail}，已回落到演示文本`
          : `${snapshot.detail} · 已送入 ${formatTimer(recorder.baseMs + sentMs)}`
      : state.recordings.length
        ? `合计 ${formatTimer(totalDuration())}，全部录音已完成转写`
        : "开始录音后这里会显示识别进度";

    timelineFoot.replaceChildren();
    if (recorder.state === "recording") {
      timelineFoot.dataset.tone = "live";
      timelineFoot.appendChild(icon("sparkles", 14));
      const dots = el("span", "cm-typing");
      dots.append(el("i"), el("i"), el("i"));
      timelineFoot.appendChild(el("span", undefined, "正在监听并识别，新内容将持续追加"));
      timelineFoot.appendChild(dots);
    } else {
      timelineFoot.dataset.tone = "idle";
      timelineFoot.appendChild(icon("sparkles", 14));
      timelineFoot.appendChild(
        el(
          "span",
          undefined,
          state.recordings.length
            ? "录音已结束，逐字记录可回到本页随时查看，后续内容在「确认参与人」继续"
            : "开始录音后自动生成转写",
        ),
      );
    }
  }

  const unsubscribe = subscribeRecorder(() => {
    paintRecorder();
    paintAnomalies();
    if (recorder.state === "recording") startLevel();
    else stopLevel();
  });

  const segmentsHandler = (): void => {
    // 「用户本来就贴着底部吗」要在重绘之前判断：重绘后内容变高，事后判断会把
    // 一次追加误当成「用户在往上翻」，从而停止跟随。
    const follow = timelineBox.scrollTop + timelineBox.clientHeight >= timelineBox.scrollHeight - 80;
    paintTimeline();
    if (follow) timelineBox.scrollTop = timelineBox.scrollHeight;
    paintRecorder();
  };
  const unsubscribeSegments = subscribeSegments(segmentsHandler);

  onUnmount(() => {
    document.removeEventListener("click", blockOtherClicks, true);
    if (app) app.dataset.recording = "false";
    stopLevel();
    unsubscribe();
    unsubscribeSegments();
    emptyHandle?.dispose();
    for (const handle of fileHandles) handle.dispose();
    fileHandles = [];
  });

  paintTimeline();
  paintFiles();
  paintRecorder();
  // 重新进入这一页时（录音中或已完成）直接停在最新一段
  timelineBox.scrollTop = timelineBox.scrollHeight;
  if (recorder.state === "recording") startLevel();
}
