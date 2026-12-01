import { mountBadge, mountButton, mountEmpty, mountSelect, mountTextField } from "@openchamber/sdk/ui";
import type { Handle, Tone } from "@openchamber/sdk/ui";
import { onUnmount, track } from "../app/lifecycle";
import { avatarNode } from "../components/avatar";
import { bar, card, iconButton, railCard, strip } from "../components/blocks";
import { icon } from "../components/icons";
import { notify } from "../openchamber/host";
import { describeServiceError } from "../openchamber/service";
import { stageStatus, stageTasks, subscribePipeline } from "../services/ai-pipeline";
import { ensureStoredAudioUrl } from "../services/host-capture";
import {
  commitParticipants,
  flushParticipants,
  persistParticipants,
  subscribeParticipants,
} from "../services/participant-store";
import { confirmedCount, hasSpeakers, isPlaceholderSpeakerName, speakerStats, state } from "../state/meeting";
import { recordingModelConfig } from "../state/model-config";
import {
  assignSpeaker,
  learnSpeakerVoiceprint,
  loadVoiceprintLibrary,
  repairSpeakerLinks,
  speakerLevel,
  speakerLevelCounts,
} from "../services/speakers";
import type { SpeakerLevel } from "../services/speakers";
import type { MeetingSpeaker, Participant, Recording, Segment, ViewContext, Voiceprint } from "../types";
import { el, uid } from "../utils/dom";
import { formatSegTime } from "../utils/format";

/**
 * 步骤 2：确认参与人。
 *
 * 一页就是一份名单，一行一个人：AI 分离出的发言人在行内定姓名（从声纹库 / 已有名单里选，
 * 或直接录入文字），旁边可以标「主」（主持人，可不选）；名单里没有的人用「增加参会人」补。
 *
 * 没有单独的「已确认」开关：声纹自动认出的人本来就确认了，过了「可能值」但没到规范值的
 * 默认也按「最像的人」认下（标「待确认」供复核），只有低于可能值、还挂着「发言人 N」
 * 占位名的人才要改姓名，改完也就算确认，所有人都定下姓名之后才放行下一步
 * （见 syncConfirmed 与 app/status）。
 */
export function mountPeoplePage(ctx: ViewContext): void {
  const workspace = ctx.workspace;

  const rail = el("div", "cm-rail");
  const wrap = el("div");
  workspace.append(wrap, rail);

  // 页头那一整块（步骤名、状态、说明）与下方内容重复，去掉，保持界面简洁。
  const main = card();
  main.head.remove();
  wrap.appendChild(main.section);

  /* ---------- 参会名单（发言人 + 手动补充） ---------- */

  const speakerSection = el("div", "cm-section");
  main.section.appendChild(speakerSection);

  // 只在真的特殊时才说明一句：界面演示数据的改动不会写进数据库
  const sourceStrip = strip("neutral", "", "sparkles");
  sourceStrip.node.classList.add("cm-hidden");

  // 有发言人却一位都没拿到声纹时说明原因：声纹来自向量化服务，配错或没起来就只会看到「未识别」
  const voiceprintStrip = strip("warning", "", "sparkles");
  voiceprintStrip.node.classList.add("cm-hidden");

  /* AI 检测到的发言人按声纹分档：这几个数字本身就是筛选条件，默认列出全部。 */
  const speakerFilters = el("div", "cm-chiprow");
  const speakerChips = el("div", "cm-tagrow");
  speakerFilters.append(el("span", undefined, "AI检测到"), speakerChips);

  const speakerBox = el("div");

  const actions = el("div", "cm-form-bar");
  actions.style.marginTop = "12px";
  const addPersonBox = el("div");
  actions.append(addPersonBox);

  speakerSection.append(sourceStrip.node, voiceprintStrip.node, speakerFilters, speakerBox, actions);

  let speakerFilter: "all" | SpeakerLevel = "all";
  /** 声纹库里的人：用作「选择人员」的候选。 */
  let voiceprints: Voiceprint[] = [];
  /** 上一次画名单时用到的声纹库内容，避免重复重画。 */
  let voiceprintSignature = "";

  /**
   * 分档筛选项。
   *
   * 自己画而不是用 SDK 的 tabs：没人的那一档要真的不可点（tab 组件不支持单项禁用）。
   * 数字为 0 的档没有意义，置灰不可点；当前这一档人数变成 0 时回到「总计发言人」，
   * 不停在一个空档上。
   */
  function paintSpeakerFilters(): void {
    const counts = speakerLevelCounts();
    const items: Array<{ id: "all" | SpeakerLevel; label: string; count: number }> = [
      { id: "all", label: "总计发言人", count: counts.total },
      { id: "matched", label: "已匹配", count: counts.matched },
      { id: "pending", label: "待确认", count: counts.pending },
      { id: "unknown", label: "未识别", count: counts.unknown },
    ];
    if (!items.some((item) => item.id === speakerFilter && item.count > 0)) speakerFilter = "all";
    speakerChips.replaceChildren(
      ...items.map((item) => {
        const chip = el("button", "cm-tagbtn");
        chip.type = "button";
        chip.dataset.on = String(item.id === speakerFilter);
        chip.disabled = item.count === 0;
        chip.title = item.count === 0 ? `${item.label}：暂时没有人` : `${item.label}：${item.count} 人`;
        chip.append(el("span", undefined, item.label), el("span", "cm-tagbtn-count", String(item.count)));
        chip.addEventListener("click", () => {
          speakerFilter = item.id;
          paintSpeakerFilters();
          paintPeople();
        });
        return chip;
      }),
    );
  }

  /* ---------- rail ---------- */

  const progressCard = railCard("确认进度");
  const progressValue = el("div", "cm-progress-value");
  const progressLabel = el("span", undefined, "已确认");
  const progressStrong = el("b", undefined, "0 / 0");
  progressValue.append(progressLabel, progressStrong);
  progressCard.node.appendChild(progressValue);
  const progressBar = bar(0, "success");
  progressBar.node.style.marginTop = "10px";
  progressCard.node.appendChild(progressBar.node);
  const progressNote = el("div", "cm-rail-note", "");
  progressCard.node.appendChild(progressNote);
  rail.appendChild(progressCard.node);

  const pendingCard = railCard("待确认名单");
  const pendingBody = el("div");
  pendingBody.style.marginTop = "10px";
  pendingCard.node.appendChild(pendingBody);
  rail.appendChild(pendingCard.node);

  /* ---------- 生命周期 ---------- */

  let rowHandles: Array<Handle<Record<string, unknown>>> = [];
  const disposeRows = (): void => {
    for (const handle of rowHandles) handle.dispose();
    rowHandles = [];
  };
  onUnmount(disposeRows);
  // 离开页面时把还没落盘的名单改动立刻写库
  onUnmount(flushParticipants);
  // 服务端回写名单（按姓名去重、分配正式 id）后重绘
  onUnmount(subscribeParticipants(paint));

  /* ---------- 行内的动作 ---------- */

  /**
   * 「选择人员」的候选：以**声纹库**里已有声纹的人为主，再补上本次名单里已填姓名的人。
   *
   * 声纹库是跨会议的（库里的人可能这场没参会），所以它排前面并标出样本数；
   * 本次名单里的人跟在后面，保证刚录入的人也能被另一个聚类选到。
   *
   * 「发言人 1」这类占位名不进候选：它们只是还没点名的聚类标签，
   * 列出来会让人以为名单里本来就有这些人。
   */
  function pickOptions(): Array<{ id: string; label: string; hint?: string }> {
    const samples = new Map<string, number>();
    for (const entry of voiceprints) {
      const name = entry.name.trim();
      // 库里若留下过占位名（早期按「发言人 N」录进去的），同样不作为候选
      if (name && !isPlaceholderSpeakerName(name)) samples.set(name, (samples.get(name) ?? 0) + entry.samples);
    }
    const options = [...samples.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "zh"))
      .map(([name, count]) => ({ id: name, label: name, hint: `声纹库 · ${count} 个样本` }));

    const taken = new Set(samples.keys());
    for (const person of state.participants) {
      const name = person.name.trim();
      if (!name || taken.has(name) || isPlaceholderSpeakerName(name)) continue;
      taken.add(name);
      options.push({ id: name, label: name, hint: "本次名单" });
    }
    return options;
  }

  /**
   * 定下这一行的姓名（下拉选中或录入后回车 / 失焦）。
   *
   * 先落名单（服务端按姓名建人并回传正式 id），再把这簇声纹固定到这个人身上：
   * 声纹一旦人工固定，之后重跑识别也不会再把它改掉，
   * 这一行也就随之算「已确认」——改名字本身就是确认。
   */
  async function applyName(
    person: Participant,
    speaker: MeetingSpeaker | null,
    next: string,
    was: string,
  ): Promise<void> {
    const name = next.trim();
    person.name = name;
    if (!name || name === was.trim()) {
      // 名字没变就不用落库；但清空姓名等于取消这一行的确认，状态要跟着重算
      syncStatuses();
      return;
    }
    // 改了名字就算确认了这一行（声纹自动认出的人本来就已经确认）
    person.confirmed = true;
    try {
      // 落库：服务端按姓名认人——新名字没人用就地改名（id 不变），已被占用则并入同名的人
      await commitParticipants();
      if (speaker) {
        // 名字被名单里已有的人占用时，这一行的人已经并到同名那条记录上（id 也跟着换了）。
        // 所以按姓名从回写后的名单里重新取人：继续用旧 id 会让这位发言人挂到一个
        // 不属于这场会议的人身上，那一行随即从名单里消失（见 speakers/repairSpeakerLinks）。
        const target = state.participants.find((entry) => entry.name.trim() === name) ?? person;
        await assignSpeaker(state.id, speaker, { participantId: target.id, displayName: name });
        // 改了名字就把这一簇声纹录进库：下次会议直接按声纹自动认人。
        // 录不进去（识别服务没给声纹等）不影响改名本身。
        if (speaker.hasEmbedding) {
          await learnSpeakerVoiceprint(speaker, target.id, name).catch(() => undefined);
          await loadVoiceprints();
        }
      }
      notify("success", `已记为 ${name}`);
      paint();
    } catch (error) {
      notify("error", `改名失败 · ${describeServiceError(error)}`);
    }
  }

  /** 主持人只能有一个：设了别人，原来的自动退回参与者。 */
  function setHost(person: Participant, isHost: boolean): void {
    const previous = state.participants.find((other) => other !== person && other.role === "主持人");
    for (const other of state.participants) {
      if (other === person) other.role = isHost ? "主持人" : "参与者";
      else if (isHost && other.role === "主持人") other.role = "参与者";
    }
    paint();
    persistParticipants();
    if (isHost && previous) notify("info", `主持人已改为 ${person.name.trim() || "该参会人"}，${previous.name} 已取消`);
  }

  /** 每一簇声纹只留一次：同一个人被多次匹配时，保留说得最久的那一簇。 */
  function speakerByPerson(): Map<Participant, MeetingSpeaker> {
    const map = new Map<Participant, MeetingSpeaker>();
    for (const speaker of state.speakers) {
      const person = speaker.participantId
        ? state.participants.find((entry) => entry.id === speaker.participantId)
        : undefined;
      if (!person) continue;
      const current = map.get(person);
      if (!current || speaker.durationMs > current.durationMs) map.set(person, speaker);
    }
    return map;
  }

  /**
   * 确认状态由姓名本身推出来，不需要用户再点一次：
   *
   * - 声纹自动认出的人（`auto`）与用户改过姓名的人（`manual`）都算确认；
   * - 相似度只过了「可能值」的（徽标标「待确认 xx%」）也默认算确认：服务侧已按
   *   「最像的人」把姓名填好，默认就是选中状态，用户复核一下即可；
   * - 低于可能值、还挂着「发言人 N」占位名的（`none`）才要改名，改完就自动确认；
   * - 手动补的参会人填上姓名即算确认。
   *
   * 返回是否发生了变化：变了才需要回写数据库与刷新外壳。
   */
  function syncConfirmed(byPerson: Map<Participant, MeetingSpeaker>): boolean {
    let changed = false;
    for (const person of state.participants) {
      const speaker = byPerson.get(person);
      // 「过了可能值」与「人工定过」一样算确认；只有未识别（低于可能值）才留成待点名
      const next = speaker
        ? speaker.matchedBy !== "none" || speakerLevel(speaker) !== "unknown"
        : person.name.trim().length > 0;
      if (person.confirmed !== next) {
        person.confirmed = next;
        changed = true;
      }
    }
    return changed;
  }

  /**
   * 把名单的最新状态同步给数据库与外壳。
   *
   * 外壳（步骤条、底部「下一步」是否可用）只读 state，不看这一页的 DOM，所以名单一动
   * 就必须让它重画一次——不能只让 `syncConfirmed` 返回值来决定：改名时 `applyName`
   * 已经就地置位过 `confirmed`，`syncConfirmed` 会说「没有变化」，只靠它触发刷新会
   * 让「下一步」一直停在改名前的禁用态。
   */
  function syncStatuses(byPerson: Map<Participant, MeetingSpeaker> = speakerByPerson()): void {
    if (syncConfirmed(byPerson)) persistParticipants();
    ctx.refreshChrome();
  }

  /** 增加参会人：先插一行空名字，姓名由用户录入或下拉选择。 */
  function addPerson(): void {
    state.participants.push({
      id: uid("p"),
      name: "",
      title: "",
      email: "",
      role: "参与者",
      confirmed: false,
      source: "手动添加",
    });
    paint();
  }

  function removePerson(person: Participant): void {
    state.participants = state.participants.filter((entry) => entry !== person);
    paint();
    persistParticipants();
    notify("info", `已移除 ${person.name.trim() || "这一行"}`);
  }

  /**
   * 读声纹库：「选择人员」的候选来自它。
   *
   * 库变了就重画名单，让选项跟着更新；读不到就退回「本次名单」这些候选——
   * 声纹库本身的状态与原因在「后台管理 → 声纹库管理」里看，这一页不重复报错。
   */
  async function loadVoiceprints(): Promise<void> {
    let library: Voiceprint[];
    try {
      library = await loadVoiceprintLibrary();
    } catch {
      library = [];
    }
    const signature = library.map((entry) => `${entry.name}:${entry.samples}`).join("\n");
    voiceprints = library;
    if (signature !== voiceprintSignature) {
      voiceprintSignature = signature;
      paintPeople();
    }
  }

  /* ---------- 渲染 ---------- */

  /** 常规情况不说明；只有界面演示数据这类特殊情形才提示一句。 */
  function paintSourceStrip(): void {
    sourceStrip.node.classList.toggle("cm-hidden", !state.demo);
    if (state.demo) {
      sourceStrip.set(
        "warning",
        "当前是界面演示数据，名单改动不会写入本地数据库；请先完成真实录音、上传音频，或从「会议列表」打开一场已有会议",
      );
    }
  }

  /**
   * 一位发言人都没有时，把「为什么」说清楚。
   *
   * 只说「去配置里打开开关」帮不上忙：可能是这次没跑过、上一次跑失败了，
   * 也可能把两个地址填串了——分离接口（8080 这类端口）负责转写，说话人与声纹
   * 是「声纹向量化接口」（8090）那台 CAM++ 服务算的，两个填反了分离就会失败。
   * 这里读分离那一步的真实结论，并把当前两个地址一并列出，省得用户在两页之间对着猜。
   */
  function describeMissingSpeakers(): string {
    const config = recordingModelConfig();
    const diarize = config.asr.diarizeEndpoint.trim();
    const embed = config.asr.embedEndpoint.trim();
    const addresses = `当前配置 —— 说话人分离接口：${diarize || "未填写"}；声纹向量化接口：${embed || "未填写"}。`;
    const task = stageTasks("audio").find((item) => item.id === "diarize");

    if (task?.status === "failed") {
      return `上一次分离失败了：${task.result || "原因未记录"}。${addresses}`;
    }
    if (task?.status === "skipped") {
      return `上一次分离没有执行：${task.result || "原因未记录"}。${addresses}`;
    }
    if (!config.asr.diarization) {
      return `「后台管理 → 录音设置」里的「区分说话人」还关着：打开它并填好分离接口，再跑一次 AI 预处理。${addresses}`;
    }
    if (!diarize) {
      return `还没有填「说话人分离接口」——转写由它完成（形如 http://host:8080），说话人与声纹由「声纹向量化接口」算。${addresses}`;
    }
    if (task?.status === "done") {
      return `上一次分离跑完了，但没有拿到发言人：${task.result || "分离服务没有返回说话人字段"}。填上「声纹向量化接口」即可改用本地声纹切分。${addresses}`;
    }
    return `这场会议还没有跑过 AI 预处理里的「说话人分离」（重新打开历史会议后也需要重跑）。${addresses}`;
  }

  /**
   * 一位声纹都没有时，把原因说出来。
   *
   * 声纹由「声纹向量化接口」那台服务算（CAM++）；它没配、没起来，或者录音解不开，
   * 结果都是「未识别 · 无声纹」。不解释的话，用户只能对着满页的未识别猜。
   */
  function paintVoiceprintStrip(): void {
    const stats = speakerStats();
    const missing = stats.total > 0 && stats.withVoiceprint === 0;
    voiceprintStrip.node.classList.toggle("cm-hidden", !missing);
    if (!missing) return;
    const config = recordingModelConfig();
    const endpoint = config.asr.embedEndpoint.trim();
    if (!endpoint) {
      voiceprintStrip.set(
        "warning",
        "这批发言人都没有声纹：还没有填「声纹向量化接口」，用的是识别服务自带的声纹（服务端需带 --diarize-embedder）。填上 CAM++ 服务的地址后重新跑一次「处理声音」即可自动认人。",
      );
      return;
    }
    voiceprintStrip.set(
      "warning",
      `这批发言人都没有声纹：向量化服务 ${endpoint} 没有给出向量。确认它在线（浏览器打开 ${endpoint}/health）、录音格式能解码，再在「后台管理 → 声纹库管理」里核对接口地址。`,
    );
  }

  function paintRail(): void {
    const total = state.participants.length;
    const done = confirmedCount();
    progressStrong.textContent = `${done} / ${total}`;
    progressBar.set(total ? (done / total) * 100 : 0);
    progressNote.textContent =
      done === total && total > 0 ? "全部参与人已确认，可以进入下一步" : `还有 ${total - done} 位参与人待确认`;

    pendingBody.replaceChildren();
    const pending = state.participants.filter((person) => !person.confirmed);
    if (!pending.length) {
      pendingBody.appendChild(strip("success", "全部已确认", "check").node);
      return;
    }
    const rows = el("div", "cm-rows");
    for (const person of pending.slice(0, 4)) {
      const item = el("div", "cm-item");
      const top = el("div", "cm-item-top");
      top.appendChild(avatarNode(person));
      const text = el("div", "cm-item-main");
      text.appendChild(el("div", "cm-item-title", person.name.trim() || "未命名"));
      text.appendChild(el("div", "cm-item-sub", `${person.title || "未填写"} · ${person.source}`));
      top.appendChild(text);
      item.appendChild(top);
      rows.appendChild(item);
    }
    pendingBody.appendChild(rows);
    if (pending.length > 4) pendingBody.appendChild(el("div", "cm-rail-note", `另有 ${pending.length - 4} 位待确认`));
  }

  /** 发言人的状态徽标：与筛选项同一套分档（只反映识别结果），并把相似度带上。 */
  function speakerBadge(speaker: MeetingSpeaker): { label: string; tone: Tone } {
    const percent = Math.round((speaker.similarity ?? 0) * 100);
    switch (speakerLevel(speaker)) {
      case "matched":
        return { label: `已匹配 ${percent}%`, tone: "success" };
      case "pending":
        return { label: `待确认 ${percent}%`, tone: "warning" };
      default:
        return { label: speaker.hasEmbedding ? `未识别 ${percent}%` : "未识别 · 无声纹", tone: "neutral" };
    }
  }

  /** 这位发言人的逐字记录段：每段对应一小段音频，可以逐段试听。 */
  const speakerSegments = (speaker: MeetingSpeaker): Segment[] =>
    speaker.participantId ? state.segments.filter((segment) => segment.speakerId === speaker.participantId) : [];

  /**
   * 把逐字记录的时间轴落到具体哪一段录音（以及段内偏移）。
   *
   * 录音按顺序拼接起来才是转写的时间轴：先按累计时长找到那一段录音，
   * 再算出它在这段录音里的位置。
   */
  function locateSample(atMs: number): { recording: Recording; offsetMs: number } | null {
    let elapsed = 0;
    for (const recording of state.recordings) {
      if (atMs < elapsed + recording.durationMs) return { recording, offsetMs: Math.max(0, atMs - elapsed) };
      elapsed += recording.durationMs;
    }
    const last = state.recordings[state.recordings.length - 1];
    if (!last) return null;
    // 时间是识别服务按音频时长给的，可能略微超出：落到最后一段录音里最接近的位置
    return {
      recording: last,
      offsetMs: Math.max(0, Math.min(last.durationMs, atMs - (elapsed - last.durationMs))),
    };
  }

  /**
   * 一行音频样本：放这位发言人的一段录音，听完可以换他的下一段，
   * 用来判断这一簇声音到底是谁，再去改姓名。
   */
  function audioRow(speaker: MeetingSpeaker): HTMLElement | null {
    const samples = speakerSegments(speaker);
    if (!samples.length) return null;

    const row = el("div", "cm-item-audio");
    row.appendChild(el("span", "cm-audio-label", "音频"));
    const playButton = el("button", "cm-iconbtn");
    playButton.type = "button";
    playButton.title = "试听这一段";
    playButton.appendChild(icon("play", 15));
    const info = el("span", "cm-audio-info", "");
    row.append(playButton, info);

    let index = 0;
    let audio: HTMLAudioElement | null = null;

    const switchButton = el("button", "cm-iconbtn");
    switchButton.type = "button";
    switchButton.title = "换一段音频";
    switchButton.appendChild(icon("refresh", 15));
    switchButton.addEventListener("click", () => {
      stop();
      index = (index + 1) % samples.length;
      paintInfo();
    });
    row.appendChild(switchButton);

    function stop(): void {
      if (audio) {
        audio.pause();
        audio.ontimeupdate = null;
      }
      playButton.replaceChildren(icon("play", 15));
    }

    function paintInfo(): void {
      const sample = samples[index];
      if (!sample) return;
      info.textContent = `${formatSegTime(sample.at)} · 第 ${index + 1} / ${samples.length} 段`;
      // 只有一段音频就没有「换一段」可言。用 cm-hidden 而不是 hidden 属性：
      // .cm-iconbtn 是 display: grid，会把 hidden 属性的 display: none 覆盖掉。
      switchButton.classList.toggle("cm-hidden", samples.length < 2);
    }

    playButton.addEventListener("click", () => {
      void (async () => {
        const sample = samples[index];
        if (!sample) return;
        if (audio && !audio.paused) {
          stop();
          return;
        }
        const located = locateSample(sample.at);
        if (!located) {
          notify("info", "这段音频不在本地录音里");
          return;
        }
        playButton.disabled = true;
        const url = located.recording.url ?? (await ensureStoredAudioUrl(located.recording.id));
        playButton.disabled = false;
        if (!url) {
          notify("error", "本地服务里没有找到这段录音的音频文件");
          return;
        }
        if (!audio) audio = new Audio();
        const seek = (): void => {
          if (!audio) return;
          try {
            audio.currentTime = located.offsetMs / 1000;
          } catch {
            /* 还没加载到可定位的状态：从头放也一样能听出是谁 */
          }
        };
        if (audio.src !== url) {
          audio.src = url;
          // 元数据就绪之后才能定位：有的浏览器在未加载时设 currentTime 会抛错
          audio.addEventListener("loadedmetadata", seek, { once: true });
        } else {
          seek();
        }
        // 只放这一段：到点自动停，方便快速听完整个人
        const stopAt = (located.offsetMs + (sample.durationMs ?? 8000)) / 1000;
        audio.ontimeupdate = () => {
          if (audio && audio.currentTime >= stopAt) stop();
        };
        void audio.play();
        playButton.replaceChildren(icon("pause", 15));
      })();
    });

    paintInfo();
    // 整页重画时把声音一起停掉，别留下还在播放的音频
    rowHandles.push({ dispose: stop } as unknown as Handle<Record<string, unknown>>);
    return row;
  }

  /** 一行一个人：姓名（录入 / 下拉）、主持人、音频与声纹操作。 */
  function personRow(person: Participant, speaker: MeetingSpeaker | null): HTMLElement {
    const item = el("div", "cm-item");
    /* 一行：姓名（可直接改）→ 选择人员 → 主（标签），最右边是识别结果徽标 */
    const head = el("div", "cm-person-head");

    const nameBox = el("div", "cm-person-name");
    /** 这一行进来时的姓名：失焦 / 回车时据此判断是否真的改过。 */
    const was = person.name;
    const nameField = mountTextField(nameBox, {
      value: person.name,
      placeholder: person.source === "手动添加" ? "录入姓名" : "核对姓名",
      onChange: (value) => {
        // 只改本地状态：逐字写库既刷屏又会打断输入，落库交给失焦 / 回车 / 离开页面
        person.name = value;
      },
    });
    rowHandles.push(nameField as unknown as Handle<Record<string, unknown>>);
    // 姓名改完（回车或点到别处）就落库：改名字等于确认这一行，也顺带录入声纹
    const nameInput = nameBox.querySelector("input");
    if (nameInput) {
      nameInput.addEventListener("blur", () => void applyName(person, speaker, nameInput.value, was));
      nameInput.addEventListener("keydown", (event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          nameInput.blur();
        }
      });
    }
    head.appendChild(nameBox);

    // 下拉：从声纹库 / 已有名单里挑人；挑完回到占位态，方便继续挑下一位
    const pickBox = el("div", "cm-person-pick");
    head.appendChild(pickBox);
    const pick = track(
      mountSelect(pickBox, {
        value: "",
        options: pickOptions(),
        placeholder: "选择人员",
        searchable: true,
        onChange: (id) => {
          pick.update({ value: "" });
          void applyName(person, speaker, id, was);
        },
      }),
    );
    rowHandles.push(pick as unknown as Handle<Record<string, unknown>>);

    // 「主」是标签：默认灰色，点一下变亮表示选它；不选也行，主持人不是必填
    const hostButton = el("button", "cm-tagbtn", "主");
    hostButton.type = "button";
    hostButton.dataset.on = String(person.role === "主持人");
    hostButton.title = person.role === "主持人" ? "取消主持人" : "设为主持人";
    hostButton.addEventListener("click", () => setHost(person, person.role !== "主持人"));
    head.appendChild(hostButton);

    // 手动补的人只在这一页存在：删除按钮紧挨着「手动添加」徽标，同一行
    if (!speaker) head.appendChild(iconButton("trash", "移除这一行", () => removePerson(person), "error"));

    const badgeBox = el("div", "cm-slot cm-person-badge");
    head.appendChild(badgeBox);
    rowHandles.push(
      track(
        mountBadge(badgeBox, speaker ? speakerBadge(speaker) : { label: "手动添加", tone: "neutral" }),
      ) as unknown as Handle<Record<string, unknown>>,
    );
    item.appendChild(head);

    // 音频：听得出来是谁，才好判断该改成什么名字
    if (speaker) {
      const audio = audioRow(speaker);
      if (audio) item.appendChild(audio);
    }

    return item;
  }

  function paintPeople(byPerson: Map<Participant, MeetingSpeaker> = speakerByPerson()): void {
    disposeRows();
    speakerBox.replaceChildren();

    // 没有分离结果时不给一排全 0 的筛选项
    speakerFilters.classList.toggle("cm-hidden", !hasSpeakers());

    /** 每一簇声纹只渲染一次：同一个人被多次匹配时留下说得最久的那一簇。 */
    const speakerRows = [...byPerson.entries()].map(([person, speaker]) => ({ person, speaker }));
    const shown =
      speakerFilter === "all"
        ? speakerRows
        : speakerRows.filter(({ speaker }) => speakerLevel(speaker) === speakerFilter);
    // 手动补的人没有声纹，不参与分档：任何筛选下都排在发言人后面
    const manualRows = state.participants
      .filter((person) => !byPerson.has(person))
      .map((person) => ({ person, speaker: null as MeetingSpeaker | null }));
    const rows = [...shown, ...manualRows];

    if (!rows.length) {
      if (!hasSpeakers()) {
        // 后台还在处理声音：说清楚马上会有结果，别让人以为这次没分离出说话人
        // （「下一步」会直接在后台起处理，见 app/shell 的 startFollowingStage）
        if (stageStatus("audio") === "running") {
          speakerBox.appendChild(
            strip("warning", "AI 正在处理声音：转写与说话人分离完成后，名单会自动出现在这里", "sparkles").node,
          );
          return;
        }
        const emptyBox = el("div");
        speakerBox.appendChild(emptyBox);
        rowHandles.push(
          mountEmpty(emptyBox, {
            title: "还没有说话人分离结果",
            body: describeMissingSpeakers(),
          }) as unknown as Handle<Record<string, unknown>>,
        );
        // 空状态多半是「没跑过」或「上次跑失败了」：给一个直接去重跑的入口
        const jumpBar = el("div", "cm-form-bar");
        jumpBar.style.justifyContent = "center";
        jumpBar.style.marginTop = "12px";
        emptyBox.appendChild(jumpBar);
        rowHandles.push(
          mountButton(jumpBar, {
            label: "去「处理声音」重新跑一次",
            variant: "outline",
            size: "sm",
            onClick: () => ctx.go("audio"),
          }) as unknown as Handle<Record<string, unknown>>,
        );
        return;
      }
      speakerBox.appendChild(el("div", "cm-rail-note", "这一档暂时没有发言人"));
      return;
    }

    const list = el("div", "cm-rows");
    for (const { person, speaker } of rows) list.appendChild(personRow(person, speaker));
    speakerBox.appendChild(list);
  }

  track(
    mountButton(addPersonBox, {
      label: "增加参会人",
      variant: "outline",
      size: "sm",
      onClick: () => addPerson(),
    }),
  );

  function paint(): void {
    // 服务端按姓名认人：把某个发言人改成名单里已有的人时，人会被并到同名那条记录上，
    // 发言人这边可能还留着旧的人员 id。先按姓名把绑定接回来，否则这一行会匹配不到参会人，
    // 整行从名单里消失（既看不到音频，也改不了名）。
    repairSpeakerLinks();
    const byPerson = speakerByPerson();
    syncStatuses(byPerson);
    paintSpeakerFilters();
    paintPeople(byPerson);
    paintRail();
    paintSourceStrip();
    paintVoiceprintStrip();
    void loadVoiceprints();
  }

  paint();

  // 后台「AI处理声音」跑完（或失败）时名单会变：这一页可能是在它还跑着的时候进来的
  // （「下一步」会直接在后台起处理，见 app/shell 的 startFollowingStage）
  let audioPhase = stageStatus("audio");
  onUnmount(
    subscribePipeline(() => {
      const phase = stageStatus("audio");
      if (phase === audioPhase) return;
      audioPhase = phase;
      paint();
    }),
  );
}
