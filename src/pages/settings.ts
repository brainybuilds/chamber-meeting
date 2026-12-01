import { mountBadge, mountButton, mountSelect, mountSwitch, mountTabs, mountTextField } from "@openchamber/sdk/ui";
import { onUnmount, track } from "../app/lifecycle";
import { addSection, card, chipNode, headContent, iconButton, railCard, strip } from "../components/blocks";
import { confirmAction } from "../components/confirm";
import { icon } from "../components/icons";
import { host, hostConnection, notify, subscribeConnection } from "../openchamber/host";
import { openStandalone } from "../openchamber/environment";
import { hostCall, isHostReady } from "../openchamber/host";
import {
  clearDirectService,
  describeServiceError,
  describeServiceUnavailable,
  directAccess,
  directAccessSource,
  setDirectService,
} from "../openchamber/service";
import {
  PROMPT_KINDS,
  PROMPT_KIND_LABELS,
  activateMinutesTemplate,
  deleteMinutesTemplate,
  exportMinutesTemplate,
  listMinutesTemplates,
  loadAccessInfo,
  loadCaptureStatus,
  loadLlmModels,
  loadLlmProviders,
  loadServiceSettings,
  loadServiceStatus,
  loadSystemAsr,
  saveServiceSettings,
  serviceReady,
  testLlm,
  uploadMinutesTemplate,
} from "../services/repository";
import type {
  CaptureEnvironment,
  LlmProviderRecord,
  LlmSource,
  MinutesTemplateList,
  MinutesTemplateRecord,
  PicStatusRecord,
  PromptKind,
  SystemSttSnapshot,
} from "../services/repository";
import { resetProviderCache } from "../services/minutes-ai";
import {
  DEFAULT_LLM_SETTINGS,
  DEFAULT_PROMPTS,
  loadMinutesConfig,
  minutesLlm,
  minutesPrompts,
  saveMinutesConfig,
  subscribeMinutesConfig,
} from "../state/minutes-config";
import {
  ASR_LANGUAGES,
  ASR_MODES,
  ASR_SOURCES,
  DEFAULT_MODEL_CONFIG,
  MODEL_SECRET_LOCATION,
  asrDriverOptions,
  asrReady,
  cloneModelConfig,
  isLocalDriver,
  recordingModelConfig,
  saveModelConfig,
  subscribeModelConfig,
} from "../state/model-config";
import { loadVoiceprintLibrary, removeVoiceprint } from "../services/speakers";
import { TEMPLATE_FIELDS } from "../state/minutes-template";
import type { AsrDriverId, AsrMode, AsrSource, RecordingModelConfig } from "../state/model-config";
import type { ViewContext, Voiceprint } from "../types";
import { el } from "../utils/dom";
import { safeFileName, saveBlob } from "../utils/download";
import { formatBytes, formatStamp, formatTimer, pad2 } from "../utils/format";

/**
 * 后台管理页。
 *
 * 一条页签一块卡片，共用一个右侧说明栏：
 * - 录音设置：语音转文字（模式 → 驱动 → 模型）与录音设备；
 * - 纪要整理设置：纪要模型与提示词（存在本地服务里）；
 * - 声纹库管理：声纹向量化接口、两档相似度阈值与跨会议复用的声纹库；
 * - 服务与数据库：本地服务接入、数据库与录音文件的位置，会议材料的去向（投递到 PIC）。
 *
 * 切换模式会重算驱动下拉的可选项，切换驱动会显示/隐藏本地模型路径。
 * 录音与声纹配置写入宿主扩展存储，纪要配置写入本地服务，密钥始终由宿主的集成配置托管。
 */
export function mountSettingsPage(ctx: ViewContext): void {
  type TabId = "record" | "minutes" | "template" | "voiceprint" | "service";

  const TAB_ORDER: readonly TabId[] = ["record", "minutes", "template", "voiceprint", "service"];

  /* ---------------- 页签 ---------------- */

  const nav = el("div", "cm-subnav");
  const navTabs = el("div", "cm-subnav-tabs");
  const navMeta = el("div", "cm-subnav-meta");
  nav.append(el("span", "cm-subnav-title", "后台管理"), navTabs, navMeta);

  const wrap = el("div");
  const rail = el("div", "cm-rail");
  ctx.workspace.append(nav, wrap, rail);

  let draft: RecordingModelConfig = cloneModelConfig(recordingModelConfig());
  let dirty = false;

  /* ---------------- 每个页签一块卡片 ---------------- */

  /** 建一块带页头的卡片：页头写这一页管什么、配置存在哪。 */
  const tabCard = (kicker: string, title: string, sub: string, storage: string): HTMLElement => {
    const panel = card();
    const pill = headContent(panel.headText, kicker, "idle", title, sub);
    pill.appendChild(icon("sparkles", 13));
    pill.appendChild(el("span", undefined, storage));
    panel.head.appendChild(pill);
    wrap.appendChild(panel.section);
    return panel.section;
  };

  const recordCard = tabCard(
    "模型配置",
    "录音设置",
    "语音转文字的模型来源（默认跟随 OpenChamber 系统语音录入）、模式与驱动、录音设备。保存后立即生效。",
    "宿主扩展存储",
  );
  const minutesCard = tabCard(
    "本地服务",
    "纪要整理设置",
    "纪要模型的来源（OpenChamber 服务商 / 内置模型 / 自定义端点）与提示词，存在本地服务里。",
    "service-config.json",
  );
  const templateCard = tabCard(
    "会议纪要",
    "会议纪要模板管理",
    "上传自己的 .docx 纪要模板，用占位符标记要填的会议内容；导出的纪要按模板排版。",
    "本地服务数据目录",
  );
  const voiceprintCard = tabCard(
    "声纹识别",
    "声纹库管理",
    "声纹向量化接口、两档相似度阈值，以及跨会议复用的声纹库。",
    "宿主存储 + 本地服务",
  );
  const serviceCard = tabCard(
    "本地服务",
    "服务与数据库",
    "本地服务的接入方式、数据库与录音文件的位置。",
    "本机数据目录",
  );

  /* 未保存状态跟着宿主存储里的录音 / 声纹配置走，放在页签栏右侧：哪一页都能看见 */
  const stateBox = el("span", "cm-slot");
  navMeta.appendChild(stateBox);
  const stateBadge = track(mountBadge(stateBox, { label: "已保存", tone: "neutral" }));

  /* ---- ① 语音转文字 ---- */

  const asrSection = addSection(recordCard, "① 语音转文字（ASR）");
  const asrBadgeBox = el("span");
  asrSection.meta.appendChild(asrBadgeBox);
  const asrBadge = track(mountBadge(asrBadgeBox, { label: "待配置", tone: "warning" }));

  const asrGrid = el("div", "cm-form-grid");
  asrSection.body.appendChild(asrGrid);

  const field = (wide = false): HTMLElement => el("div", wide ? "cm-field cm-field-wide" : "cm-field");
  /** 数字输入：非法值回落默认，越界夹回区间。 */
  const numberInRange = (value: string, min: number, max: number, fallback: number): number => {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? Math.min(max, Math.max(min, parsed)) : fallback;
  };
  const asrSourceBox = field(true);
  // 系统语音录入的详情块：模型下拉 + 状态说明，只在来源为「系统」时出现
  const systemBox = field(true);
  const modeBox = field();
  const driverBox = field();
  const endpointBox = field(true);
  const modelNameBox = field();
  const modelPathBox = field(true);
  const languageBox = field();
  const diarizationBox = field();
  const diarizeEndpointBox = field(true);
  const autoMinutesBox = field(true);
  // 声纹向量化接口与两档阈值属于「声纹库管理」页，稍后挂到那一页的表单里
  const embedEndpointBox = field(true);
  const voiceprintAcceptBox = field();
  const voiceprintPossibleBox = field();
  asrGrid.append(
    asrSourceBox,
    systemBox,
    modeBox,
    driverBox,
    endpointBox,
    modelNameBox,
    modelPathBox,
    languageBox,
    diarizationBox,
    diarizeEndpointBox,
    autoMinutesBox,
    el("div", "cm-field cm-field-wide cm-note", "声纹向量化接口与两档相似度阈值在「声纹库管理」页里配置。"),
  );

  /* ---- 系统语音录入：从 OpenChamber 读取模型，不再手填地址 ---- */

  const systemStrip = strip("warning", "正在读取 OpenChamber 系统语音录入…", "sparkles");
  systemBox.appendChild(systemStrip.node);
  const systemGrid = el("div", "cm-form-grid");
  systemGrid.style.marginTop = "10px";
  const systemModelBox = el("div", "cm-field");
  const systemActionBox = el("div", "cm-field");
  const systemPathNote = el("div", "cm-field cm-field-wide cm-note", "");
  systemGrid.append(systemModelBox, systemActionBox, systemPathNote);
  systemBox.appendChild(systemGrid);

  let systemStt: SystemSttSnapshot | null = null;
  let systemLoading = false;
  let systemError = "";

  const systemModelSelect = track(
    mountSelect(systemModelBox, {
      label: "系统语音模型",
      value: draft.asr.modelName,
      options: [],
      onChange: (id) => {
        if (!id || id === "__none__") return;
        draft.asr.modelName = id;
        systemModelSelect.update({ value: id });
        markDirty();
      },
    }),
  );

  const systemRefreshButton = track(
    mountButton(systemActionBox, {
      label: "重新读取",
      variant: "outline",
      size: "sm",
      onClick: () => void refreshSystemAsr(true),
    }),
  );

  const sourceSelect = track(
    mountSelect(asrSourceBox, {
      label: "模型来源",
      value: draft.asr.source,
      options: [...ASR_SOURCES],
      onChange: (id) => {
        draft.asr.source = id as AsrSource;
        sourceSelect.update({ value: draft.asr.source });
        paintStructure();
        markDirty();
        // 切到系统来源时立刻读一次：用户可能刚在 OpenChamber 里换过模型
        if (draft.asr.source === "system") void refreshSystemAsr(true);
      },
    }),
  );

  const modeSelect = track(
    mountSelect(modeBox, {
      label: "转写模式",
      value: draft.asr.mode,
      options: [...ASR_MODES],
      onChange: (id) => {
        draft.asr.mode = id as AsrMode;
        const options = asrDriverOptions(draft.asr.mode);
        if (!options.some((option) => option.id === draft.asr.driver)) {
          draft.asr.driver = (options[0]?.id ?? draft.asr.driver) as AsrDriverId;
        }
        // 受控组件：必须把选中的值写回，触发器上的文字才会跟着变。
        modeSelect.update({ value: draft.asr.mode });
        driverSelect.update({ options: [...options], value: draft.asr.driver });
        paintStructure();
        markDirty();
      },
    }),
  );

  const driverSelect = track(
    mountSelect(driverBox, {
      label: "转写驱动",
      value: draft.asr.driver,
      options: [...asrDriverOptions(draft.asr.mode)],
      onChange: (id) => {
        draft.asr.driver = id as AsrDriverId;
        driverSelect.update({ value: draft.asr.driver });
        paintStructure();
        markDirty();
      },
    }),
  );

  const endpointField = track(
    mountTextField(endpointBox, {
      label: "模型地址",
      value: draft.asr.endpoint,
      placeholder: "如 ws://192.168.71.71:8082/v1/realtime",
      mono: true,
      onChange: (value) => {
        draft.asr.endpoint = value;
        markDirty();
      },
    }),
  );

  const modelNameField = track(
    mountTextField(modelNameBox, {
      label: "模型名称",
      value: draft.asr.modelName,
      placeholder: "如 confucius4-r2t2",
      onChange: (value) => {
        draft.asr.modelName = value;
        markDirty();
      },
    }),
  );

  const modelPathField = track(
    mountTextField(modelPathBox, {
      label: "模型文件路径",
      value: draft.asr.modelPath,
      placeholder: "本地驱动的模型文件或目录，如 D:\\models\\ggml-large-v3.bin",
      mono: true,
      onChange: (value) => {
        draft.asr.modelPath = value;
        markDirty();
      },
    }),
  );

  const languageSelect = track(
    mountSelect(languageBox, {
      label: "转写语言",
      value: draft.asr.language,
      options: [...ASR_LANGUAGES],
      onChange: (id) => {
        draft.asr.language = id;
        languageSelect.update({ value: draft.asr.language });
        markDirty();
      },
    }),
  );

  const diarizationSwitch = track(
    mountSwitch(diarizationBox, {
      label: "区分说话人",
      description: "开启后按声纹切分说话人、逐轮转写，并用声纹库自动认人",
      checked: draft.asr.diarization,
      onChange: (checked) => {
        draft.asr.diarization = checked;
        diarizationSwitch.update({ checked: draft.asr.diarization });
        paintStructure();
        markDirty();
      },
    }),
  );

  /*
   * 说话人分离接口：识别服务的实时（WebSocket）端口只给文字，转写走这个 HTTP 端口，
   * 所以单独配一个地址；说话人本身由「声纹库管理」里的「声纹向量化接口」按声纹切分。
   */
  const diarizeEndpointField = track(
    mountTextField(diarizeEndpointBox, {
      label: "说话人分离接口",
      value: draft.asr.diarizeEndpoint,
      placeholder: "如 http://192.168.71.71:8080（转写接口）",
      mono: true,
      helper: "填服务地址即可，转写路径会自动补成 /v1/audio/transcriptions；说话人由「声纹库管理」里的「声纹向量化接口」按声纹切分",
      onChange: (value) => {
        draft.asr.diarizeEndpoint = value;
        markDirty();
      },
    }),
  );

  /* ---- 声纹库管理：① 声纹识别服务与阈值 ---- */

  const vpSection = addSection(voiceprintCard, "① 声纹识别服务与阈值");
  const vpBadgeBox = el("span");
  vpSection.meta.appendChild(vpBadgeBox);
  const vpBadge = track(mountBadge(vpBadgeBox, { label: "待配置", tone: "warning" }));

  // 「区分说话人」关着时这一节的输入都不生效：直接说明去哪打开，别让人对着空值猜
  const vpOffStrip = strip(
    "warning",
    "「区分说话人」还关着：在「录音设置」里打开它，向量化接口与两档阈值才会被用来切分说话人、自动认人。",
    "sparkles",
  );
  vpSection.body.appendChild(vpOffStrip.node);

  const vpGrid = el("div", "cm-form-grid");
  vpGrid.style.marginTop = "12px";
  vpSection.body.appendChild(vpGrid);
  vpGrid.append(embedEndpointBox, voiceprintAcceptBox, voiceprintPossibleBox);

  /*
   * 声纹向量化接口：说话人切分与认人都靠它。
   *
   * 识别服务的说话人标签不可靠（实测一段两人对话只给一个标签），因此服务侧用这台
   * CAM++ 服务的向量自己聚类切分说话人；留空才退回识别服务自带的声纹与标签。
   */
  const embedEndpointField = track(
    mountTextField(embedEndpointBox, {
      label: "声纹向量化接口",
      value: draft.asr.embedEndpoint,
      placeholder: "如 http://192.168.71.81:8090（FunASR CAM++ 服务）",
      mono: true,
      helper: "服务侧按它的向量切分说话人、并给每位发言人算声纹；留空则用识别服务自带的声纹与标签",
      onChange: (value) => {
        draft.asr.embedEndpoint = value;
        markDirty();
      },
    }),
  );

  /*
   * 声纹识别：相似度按这两档阈值分档，「确认参与人」页的筛选项直接由它们决定。
   * 数值与向量模型有关，默认按 CAM++ 标定。
   */
  const voiceprintAcceptField = track(
    mountTextField(voiceprintAcceptBox, {
      label: "声纹规范值（0 - 1）",
      value: String(draft.asr.voiceprintAccept),
      placeholder: "0.5",
      helper: "相似度达到它即判定「已匹配」，也是切分说话人的门限（按 CAM++ 标定，换模型需重新量）",
      onChange: (value) => {
        draft.asr.voiceprintAccept = numberInRange(value, 0, 1, DEFAULT_MODEL_CONFIG.asr.voiceprintAccept);
        markDirty();
      },
    }),
  );

  const voiceprintPossibleField = track(
    mountTextField(voiceprintPossibleBox, {
      label: "声纹可能值（0 - 1）",
      value: String(draft.asr.voiceprintPossible),
      placeholder: "0.25",
      helper: "超过它但不到规范值算「待确认」（默认按最像的人认下，同一场会议只认最像的一簇），低于它算「未识别」（要人工点名）",
      onChange: (value) => {
        draft.asr.voiceprintPossible = numberInRange(value, 0, 1, DEFAULT_MODEL_CONFIG.asr.voiceprintPossible);
        markDirty();
      },
    }),
  );

  const vpActions = el("div", "cm-form-bar");
  vpActions.style.marginTop = "12px";
  const vpSaveBox = el("div");
  vpActions.append(
    vpSaveBox,
    el(
      "div",
      "cm-note",
      "接口与阈值存在宿主的扩展存储里；保存后重新跑一次「处理声音」，或在「确认参与人」里点「用声纹库重新认一遍」即可生效。",
    ),
  );
  vpSection.body.appendChild(vpActions);

  const vpSaveButton = track(
    mountButton(vpSaveBox, {
      label: "保存声纹设置",
      size: "sm",
      disabled: true,
      onClick: () => void save("声纹设置"),
    }),
  );

  /* ---- 自动生成纪要：开关存在宿主扩展存储，随「录音设置」一起保存 ---- */

  const autoMinutesSwitch = track(
    mountSwitch(autoMinutesBox, {
      label: "自动生成纪要",
      description: "录音结束后自动用「纪要整理设置」里的模型整理要点与待办",
      checked: draft.llm.autoMinutes,
      onChange: (checked) => {
        draft.llm.autoMinutes = checked;
        autoMinutesSwitch.update({ checked: draft.llm.autoMinutes });
        markDirty();
      },
    }),
  );

  /* ---- 纪要整理设置：① 纪要模型与提示词（后台配置，存在本地服务里） ---- */

  /*
   * 纪要模型由本地服务调用：地址、模型名、密钥与提示词都在 service-config.json 里，
   * 这里只是它的可视化入口。放在本地服务而不是宿主扩展存储，是因为模型调用
   * 必须由后台进程发起（面板 iframe 访问不到本机 11434 端口）。
   */
  const llmSection = addSection(minutesCard, "① 纪要模型来源与提示词");
  const llmBadgeBox = el("span");
  llmSection.meta.appendChild(llmBadgeBox);
  const llmBadge = track(mountBadge(llmBadgeBox, { label: "读取中", tone: "neutral" }));

  const llmStateBox = el("div");
  llmSection.body.appendChild(llmStateBox);
  const llmStrip = strip("neutral", "正在读取本地服务里的纪要模型配置…", "sparkles");
  llmStateBox.appendChild(llmStrip.node);

  /** 模型配置的本地副本：服务不可用时也能编辑，保存失败会明确提示。 */
  let llmDraft = minutesLlm();
  let llmDirty = false;

  const llmGrid = el("div", "cm-form-grid");
  llmGrid.style.marginTop = "12px";
  llmSection.body.appendChild(llmGrid);

  /*
   * 模型来源排在最前：优先复用 OpenChamber 自己体系的服务商（含密钥），
   * 其次用宿主内置的 Small Model，最后才是面板里手填的自定义端点。
   */
  const sourceBox = field(true);
  const providerBox = field(true);
  const llmBaseBox = field(true);
  const llmModelBox = field();
  const temperatureBox = field();
  const tokensBox = field();
  const timeoutBox = field();
  const llmKeyBox = field(true);
  llmGrid.append(sourceBox, providerBox, llmBaseBox, llmModelBox, temperatureBox, tokensBox, timeoutBox, llmKeyBox);

  /** OpenChamber 里的服务商清单（进入本页时读一次，点「检测服务商」可重读）。 */
  let llmProviders: LlmProviderRecord[] = [];

  const LLM_SOURCE_OPTIONS: Array<{ id: LlmSource; label: string }> = [
    { id: "openchamber", label: "OpenChamber 服务商（推荐）" },
    { id: "host", label: "OpenChamber 内置模型" },
    { id: "custom", label: "自定义 OpenAI 兼容端点" },
  ];

  const llmSourceSelect = track(
    mountSelect(sourceBox, {
      label: "模型来源",
      value: llmDraft.source,
      options: LLM_SOURCE_OPTIONS,
      onChange: (id) => {
        llmDraft.source = id as LlmSource;
        llmSourceSelect.update({ value: llmDraft.source });
        refreshLlmVisibility();
        markLlmDirty();
      },
    }),
  );

  const llmProviderNote = el("div", "cm-note", "");
  const llmHostNote = el("div", "cm-note", "内置模型由 OpenChamber 宿主提供：用它的 Small Model 生成，无需密钥。请在 OpenChamber 设置里确认已配置 Small Model。");

  const llmProviderSelect = track(
    mountSelect(providerBox, {
      label: "OpenChamber 服务商",
      value: llmDraft.providerId,
      options: [],
      onChange: (id) => {
        llmDraft.providerId = id;
        llmProviderSelect.update({ value: id });
        adoptProviderModel(id);
        markLlmDirty();
      },
    }),
  );
  providerBox.appendChild(llmProviderNote);
  sourceBox.appendChild(llmHostNote);

  const llmBaseField = track(
    mountTextField(llmBaseBox, {
      label: "接口地址",
      value: llmDraft.baseUrl,
      placeholder: "如 http://192.168.71.70:11434/v1",
      mono: true,
      helper: "OpenAI 兼容端点：填到 /v1 即可，贴成 /v1/models 或 /v1/chat/completions 也会自动纠正",
      onChange: (value) => {
        llmDraft.baseUrl = value;
        markLlmDirty();
      },
    }),
  );

  const llmModelField = track(
    mountTextField(llmModelBox, {
      label: "模型名称",
      value: llmDraft.model,
      placeholder: "如 frob/qwen3.5-instruct:9b",
      mono: true,
      helper: "点「检测模型」可列出所选服务商 / 端点的可用模型，选中的 id 会写回这里",
      onChange: (value) => {
        llmDraft.model = value;
        markLlmDirty();
      },
    }),
  );

  const temperatureField = track(
    mountTextField(temperatureBox, {
      label: "温度（0 - 2）",
      value: String(llmDraft.temperature),
      placeholder: "0.2",
      onChange: (value) => {
        llmDraft.temperature = numberInRange(value, 0, 2, DEFAULT_LLM_SETTINGS.temperature);
        markLlmDirty();
      },
    }),
  );

  const tokensField = track(
    mountTextField(tokensBox, {
      label: "最大输出 Token",
      value: String(llmDraft.maxOutputTokens),
      placeholder: "2000",
      onChange: (value) => {
        llmDraft.maxOutputTokens = Math.round(numberInRange(value, 1, 32_000, DEFAULT_LLM_SETTINGS.maxOutputTokens));
        markLlmDirty();
      },
    }),
  );

  const timeoutField = track(
    mountTextField(timeoutBox, {
      label: "超时（毫秒）",
      value: String(llmDraft.timeoutMs),
      placeholder: "120000",
      onChange: (value) => {
        llmDraft.timeoutMs = Math.round(numberInRange(value, 1_000, 600_000, DEFAULT_LLM_SETTINGS.timeoutMs));
        markLlmDirty();
      },
    }),
  );

  const llmKeyField = track(
    mountTextField(llmKeyBox, {
      label: "密钥（可留空）",
      value: llmDraft.apiKey,
      placeholder: "本机 Ollama 无需填写",
      password: true,
      onChange: (value) => {
        llmDraft.apiKey = value;
        markLlmDirty();
      },
    }),
  );

  // 检测到的模型：点「检测模型」后出现，选中即写回「模型名称」
  const llmPickRow = el("div", "cm-form-grid");
  llmPickRow.classList.add("cm-hidden");
  llmPickRow.style.marginTop = "12px";
  const llmPickBox = field(true);
  llmPickRow.appendChild(llmPickBox);
  llmSection.body.appendChild(llmPickRow);

  const llmPickSelect = track(
    mountSelect(llmPickBox, {
      label: "检测到的模型",
      value: llmDraft.model,
      options: [],
      onChange: (id) => {
        llmDraft.model = id;
        llmModelField.update({ value: id });
        markLlmDirty();
      },
    }),
  );

  const llmActions = el("div", "cm-form-bar");
  llmActions.style.marginTop = "12px";
  const llmProviderDetectBox = el("div");
  const llmDetectBox = el("div");
  const llmTestBox = el("div");
  const llmSaveBox = el("div");
  const llmResetBox = el("div");
  llmActions.append(
    llmProviderDetectBox,
    llmDetectBox,
    llmTestBox,
    llmSaveBox,
    llmResetBox,
    el(
      "div",
      "cm-note",
      "纪要模型由本地服务直接调用：面板 iframe 访问不到本机模型端口，配置与调用都放在后台；选「OpenChamber 内置模型」时改由面板请求宿主。",
    ),
  );
  llmSection.body.appendChild(llmActions);

  const llmProviderDetectButton = track(
    mountButton(llmProviderDetectBox, {
      label: "检测服务商",
      variant: "outline",
      size: "sm",
      onClick: () => void reloadProviders(),
    }),
  );
  const llmDetectButton = track(
    mountButton(llmDetectBox, {
      label: "检测模型",
      variant: "outline",
      size: "sm",
      onClick: () => void detectModels(),
    }),
  );
  const llmTestButton = track(
    mountButton(llmTestBox, {
      label: "连通性检测",
      variant: "outline",
      size: "sm",
      onClick: () => void testConnection(),
    }),
  );
  const llmSaveButton = track(
    mountButton(llmSaveBox, {
      label: "保存模型配置",
      size: "sm",
      disabled: true,
      onClick: () => void saveLlm(),
    }),
  );
  const llmResetButton = track(
    mountButton(llmResetBox, {
      label: "恢复默认来源",
      variant: "ghost",
      size: "sm",
      onClick: () => {
        llmDraft = { ...DEFAULT_LLM_SETTINGS };
        applyLlmDraft();
        markLlmDirty();
        notify("info", "已恢复默认的「OpenChamber 服务商」来源，点击「保存模型配置」后生效");
      },
    }),
  );

  /* ---- 提示词模板 ---- */

  const promptNote = el(
    "div",
    "cm-note",
    "提示词存在本地服务里，保存后下次整理纪要即生效。用户提示词里的占位符会替换成本次会议的真实内容：" +
      "{{context}} 会议时间地点与参会人、{{transcript}} 逐字转写、{{speakerRule}} 发言人占位名规则、" +
      "{{ownerRule}} 待办人范围、{{title}} / {{date}} / {{location}} / {{participants}}。",
  );
  promptNote.style.marginTop = "18px";
  llmSection.body.appendChild(promptNote);

  let promptsDraft = minutesPrompts();
  let promptsDirty = false;
  const promptFields: Array<{
    kind: PromptKind;
    system: ReturnType<typeof mountTextField>;
    user: ReturnType<typeof mountTextField>;
  }> = [];

  for (const kind of PROMPT_KINDS) {
    const group = el("div", "cm-form-grid");
    group.style.marginTop = "12px";
    llmSection.body.appendChild(group);
    const systemBox = field(true);
    const userBox = field(true);
    group.append(systemBox, userBox);
    const system = track(
      mountTextField(systemBox, {
        label: `系统提示词 · ${PROMPT_KIND_LABELS[kind]}`,
        value: promptsDraft[kind].system,
        multiline: true,
        rows: 3,
        helper: "模型扮演的角色与输出约束，越简短越稳定",
        onChange: (value) => {
          promptsDraft[kind].system = value;
          markPromptsDirty();
        },
      }),
    );
    const user = track(
      mountTextField(userBox, {
        label: `用户提示词 · ${PROMPT_KIND_LABELS[kind]}`,
        value: promptsDraft[kind].user,
        multiline: true,
        rows: 14,
        helper: "支持 {{transcript}} 等占位符，务必保留「只输出 JSON」的要求",
        onChange: (value) => {
          promptsDraft[kind].user = value;
          markPromptsDirty();
        },
      }),
    );
    promptFields.push({ kind, system, user });
  }

  const promptActions = el("div", "cm-form-bar");
  promptActions.style.marginTop = "12px";
  const promptSaveBox = el("div");
  const promptResetBox = el("div");
  const promptNoteText = el("div", "cm-note", "");
  promptActions.append(promptSaveBox, promptResetBox, promptNoteText);
  llmSection.body.appendChild(promptActions);

  const promptSaveButton = track(
    mountButton(promptSaveBox, {
      label: "保存提示词",
      size: "sm",
      disabled: true,
      onClick: () => void savePrompts(),
    }),
  );
  const promptResetButton = track(
    mountButton(promptResetBox, {
      label: "恢复默认提示词",
      variant: "outline",
      size: "sm",
      onClick: () => {
        promptsDraft = clonePrompts(DEFAULT_PROMPTS);
        applyPromptsDraft();
        markPromptsDirty();
        notify("info", "已填入默认提示词，点击「保存提示词」后生效");
      },
    }),
  );

  /** 深拷贝提示词，避免把默认常量改坏。 */
  function clonePrompts(source: typeof promptsDraft): typeof promptsDraft {
    return {
      participants: { ...source.participants },
      minutes: { ...source.minutes },
      process: { ...source.process },
      todos: { ...source.todos },
    };
  }

  function markLlmDirty(): void {
    llmDirty = true;
    paintLlmState();
  }

  function markPromptsDirty(): void {
    promptsDirty = true;
    paintLlmState();
  }

  /** 把模型草稿写回控件（保存成功、恢复默认、外部载入时使用）。 */
  function applyLlmDraft(): void {
    llmSourceSelect.update({ value: llmDraft.source });
    llmProviderSelect.update({ value: llmDraft.providerId });
    llmBaseField.update({ value: llmDraft.baseUrl });
    llmModelField.update({ value: llmDraft.model });
    temperatureField.update({ value: String(llmDraft.temperature) });
    tokensField.update({ value: String(llmDraft.maxOutputTokens) });
    timeoutField.update({ value: String(llmDraft.timeoutMs) });
    llmKeyField.update({ value: llmDraft.apiKey });
    refreshLlmVisibility();
    paintProviderNote();
  }

  /** 按来源收放字段：只有自定义端点才要地址与密钥，内置模型连模型名都由宿主决定。 */
  function refreshLlmVisibility(): void {
    const source = llmDraft.source;
    providerBox.classList.toggle("cm-hidden", source !== "openchamber");
    const custom = source === "custom";
    llmBaseBox.classList.toggle("cm-hidden", !custom);
    llmKeyBox.classList.toggle("cm-hidden", !custom);
    const host = source === "host";
    llmModelBox.classList.toggle("cm-hidden", host);
    temperatureBox.classList.toggle("cm-hidden", host);
    timeoutBox.classList.toggle("cm-hidden", host);
    llmProviderNote.classList.toggle("cm-hidden", source !== "openchamber");
    llmHostNote.classList.toggle("cm-hidden", !host);
    llmDetectButton.update({ disabled: host });
    if (host) llmPickRow.classList.add("cm-hidden");
  }

  /** 换服务商时把模型跟着换成该服务商声明的第一个，避免沿用上一个服务商的模型。 */
  function adoptProviderModel(id: string): void {
    const provider = llmProviders.find((item) => item.id === id);
    if (!provider) return;
    if (provider.models.length && !provider.models.includes(llmDraft.model)) {
      llmDraft.model = provider.models[0];
      llmModelField.update({ value: llmDraft.model });
    }
    paintPickOptions(provider.models);
  }

  /** 画「检测到的模型」下拉；没有模型时收起。 */
  function paintPickOptions(models: readonly string[]): void {
    if (!models.length) {
      llmPickRow.classList.add("cm-hidden");
      return;
    }
    llmPickRow.classList.remove("cm-hidden");
    llmPickSelect.update({ options: models.map((id) => ({ id, label: id })), value: llmDraft.model || models[0] });
  }

  /** 服务商说明：地址、协议与密钥来源（密钥本体不出服务，界面也读不到）。 */
  function paintProviderNote(): void {
    const provider = llmProviders.find((item) => item.id === llmDraft.providerId);
    if (!provider) {
      llmProviderNote.textContent = "服务商来自 OpenChamber 的「设置 → 服务商」，密钥由 OpenChamber 保管，面板不读取明文。";
      return;
    }
    const protocol = provider.protocol === "anthropic" ? " · Anthropic 协议" : "";
    const keyText =
      provider.keyFrom === "env"
        ? "密钥来自环境变量"
        : provider.keyFrom === "config"
          ? "密钥写在 OpenCode 配置里"
          : provider.keyFrom === "auth"
            ? "密钥来自 OpenChamber 登录"
            : "还没有密钥";
    llmProviderNote.textContent = provider.hasKey
      ? `${provider.name} · ${provider.baseUrl}${protocol} · ${keyText}`
      : `${provider.name} · ${provider.baseUrl}${protocol} · 未读取到密钥（本机或免密钥端点可忽略；需要密钥的服务商请先在 OpenChamber 里配置）`;
  }

  /** 画服务商下拉；还没选过时默认选中第一个可用服务商，并把 OpenCode 的默认模型带过来。 */
  function paintProviderOptions(defaultModel = ""): void {
    llmProviderSelect.update({
      options: llmProviders.map((provider) => ({ id: provider.id, label: provider.name })),
      value: llmDraft.providerId,
    });

    if (!llmProviders.length) {
      llmProviderNote.textContent =
        "没有读到可用的服务商：请先在 OpenChamber 的「设置 → 服务商」里添加服务商与密钥，再点「检测服务商」。";
      return;
    }
    if (llmDraft.source === "openchamber" && !llmDraft.providerId.trim()) {
      const picked = llmProviders[0];
      llmDraft.providerId = picked.id;
      llmProviderSelect.update({ value: picked.id });
      // 之前没选过服务商，模型名多半还是默认值：优先用 OpenCode 的默认模型，
      // 其次用该服务商声明的第一个，实在没有才保留原样（由「检测模型」补上）
      const suffix = defaultModel.startsWith(`${picked.id}/`) ? defaultModel.slice(picked.id.length + 1) : "";
      const adopted = suffix || picked.models[0] || "";
      if (adopted) {
        llmDraft.model = adopted;
        llmModelField.update({ value: adopted });
      }
      paintPickOptions(picked.models);
      llmDirty = true;
    }
    paintProviderNote();
  }

  /** 读 OpenChamber 里的服务商清单；服务不可用时只给一句说明。 */
  async function loadProviders(refresh = false): Promise<void> {
    if (!serviceReady()) {
      llmProviders = [];
      llmProviderNote.textContent = "本地服务未就绪：服务商清单来自 OpenCode 配置，需要先接上本地服务。";
      return;
    }
    try {
      const list = await loadLlmProviders(refresh);
      llmProviders = list.providers;
      paintProviderOptions(list.defaultModel);
    } catch (error) {
      llmProviders = [];
      llmProviderNote.textContent = `读取 OpenChamber 服务商失败 · ${describeServiceError(error)}`;
    }
    paintLlmState();
  }

  /** 「检测服务商」：重读一遍 OpenCode 配置（用户可能刚在 OpenChamber 里加好服务商）。 */
  async function reloadProviders(): Promise<void> {
    llmProviderDetectButton.update({ loading: true, label: "检测中" });
    try {
      await loadProviders(true);
      if (llmProviders.length) notify("success", `读到 ${llmProviders.length} 个可用的 OpenChamber 服务商`);
      else notify("error", "没有读到可用的 OpenChamber 服务商，请先在 OpenChamber 的「设置 → 服务商」里配置");
    } finally {
      llmProviderDetectButton.update({ loading: false, label: "检测服务商" });
    }
  }

  function applyPromptsDraft(): void {
    for (const item of promptFields) {
      item.system.update({ value: promptsDraft[item.kind].system });
      item.user.update({ value: promptsDraft[item.kind].user });
    }
  }

  function paintLlmState(): void {
    const llm = llmDraft;
    const draftReady =
      llm.source === "host"
        ? isHostReady()
        : llm.source === "openchamber"
          ? Boolean(llm.providerId.trim() && llm.model.trim())
          : Boolean(llm.baseUrl.trim() && llm.model.trim());
    llmBadge.update({ label: draftReady ? "已就绪" : "待配置", tone: draftReady ? "success" : "warning" });
    llmSaveButton.update({ disabled: !llmDirty });
    promptSaveButton.update({ disabled: !promptsDirty });
    promptNoteText.textContent = promptsDirty ? "提示词有未保存的修改" : "";

    if (llm.source === "host") {
      llmStrip.set(
        isHostReady() ? "success" : "warning",
        isHostReady()
          ? "OpenChamber 内置模型：由宿主用它的 Small Model 生成，无需密钥"
          : "本页没有连接 OpenChamber 宿主：内置模型不可用，生成时会退回本地服务",
      );
      return;
    }
    if (!serviceReady()) {
      llmStrip.set("warning", "本地服务未就绪：纪要模型配置存在服务里，请先在「服务与数据库」页把本地服务接上。");
      return;
    }
    if (llm.source === "openchamber") {
      if (!llm.providerId.trim()) {
        llmStrip.set("warning", "还没有选择 OpenChamber 服务商：生成时会退回宿主的内置模型。");
        return;
      }
      if (!llm.model.trim()) {
        llmStrip.set("warning", `服务商「${llm.providerId}」还没有选模型，点「检测模型」列一下可用模型。`);
        return;
      }
      llmStrip.set("success", `OpenChamber 服务商 ${llm.providerId} · 模型 ${llm.model}`);
      return;
    }
    if (!llm.baseUrl.trim() || !llm.model.trim()) {
      llmStrip.set("warning", "还没有配置模型地址与名称，AI 整理纪要会因为没有模型而跳过。");
      return;
    }
    llmStrip.set("success", `自定义端点 ${llm.model} · ${llm.baseUrl}`);
  }

  /** 保存模型配置；返回是否成功。 */
  async function saveLlm(): Promise<boolean> {
    const result = await saveMinutesConfig({ llm: llmDraft });
    if (!result.ok) {
      notify("error", `模型配置未保存 · ${describeServiceError(result.reason)}`);
      return false;
    }
    // 以服务端归一化后的结果为准，避免界面与落盘内容不一致
    llmDraft = minutesLlm();
    llmDirty = false;
    // 来源 / 服务商可能变了：让生成侧重新判断走服务商还是走宿主内置模型
    resetProviderCache();
    applyLlmDraft();
    paintLlmState();
    notify("success", "纪要模型配置已保存");
    return true;
  }

  /**
   * 检测模型列表。
   *
   * - OpenChamber 服务商：直接按 provider 在线检测，不必先落盘；
   * - 自定义端点：`/llm/models` 读的是服务里已保存的地址，因此地址有改动时先落盘再检测。
   */
  async function detectModels(): Promise<void> {
    llmDetectButton.update({ loading: true, label: "检测中" });
    try {
      if (llmDraft.source === "openchamber") {
        const providerId = llmDraft.providerId.trim();
        if (!providerId) {
          notify("error", "请先选择一个 OpenChamber 服务商");
          return;
        }
        const result = await loadLlmModels(providerId);
        if (!result.models.length) {
          notify("error", "该服务商没有返回模型列表，请在 OpenChamber 里确认服务商配置，或手动填写模型名称");
          return;
        }
        paintPickOptions(result.models);
        notify("success", `检测到 ${result.models.length} 个模型，可在下拉里选择`);
        return;
      }
      if (llmDirty && !(await saveLlm())) return;
      const result = await loadLlmModels();
      if (!result.models.length) {
        notify("error", "模型服务没有返回任何模型，请先在模型服务里拉取模型");
        return;
      }
      paintPickOptions(result.models);
      notify("success", `检测到 ${result.models.length} 个模型，可在下拉里选择`);
    } catch (error) {
      notify("error", `检测模型失败 · ${describeServiceError(error)}`);
    } finally {
      llmDetectButton.update({ loading: false, label: "检测模型" });
    }
  }

  async function testConnection(): Promise<void> {
    llmTestButton.update({ loading: true, label: "检测中" });
    try {
      if (llmDraft.source === "host") {
        notify("success", `OpenChamber 内置模型可用 · ${await testHostModel()}`);
        return;
      }
      if (llmDirty && !(await saveLlm())) return;
      const result = await testLlm();
      notify("success", `${result.label || "模型"}可用 · ${result.model} · ${result.elapsedMs}ms · 回复「${result.reply}」`);
    } catch (error) {
      notify("error", `连通性检测失败 · ${describeServiceError(error)}`);
    } finally {
      llmTestButton.update({ loading: false, label: "连通性检测" });
    }
  }

  /** 内置模型自检：直接问宿主 Small Model 一句。 */
  async function testHostModel(): Promise<string> {
    if (!host || !isHostReady()) throw new Error("本页没有连接 OpenChamber 宿主");
    const started = Date.now();
    const result = await host.generate({ prompt: "请只回复：OK", maxOutputTokens: 16 });
    return `回复「${result.text.slice(0, 40)}」· ${Date.now() - started}ms`;
  }

  async function savePrompts(): Promise<void> {
    const result = await saveMinutesConfig({ prompts: promptsDraft });
    if (!result.ok) {
      notify("error", `提示词未保存 · ${describeServiceError(result.reason)}`);
      return;
    }
    promptsDraft = minutesPrompts();
    promptsDirty = false;
    applyPromptsDraft();
    paintLlmState();
    notify("success", "提示词已保存，下次整理纪要时生效");
  }

  /* ---- 声纹库管理：② 声纹库（本地数据库） ---- */

  const vpLibSection = addSection(voiceprintCard, "② 声纹库（本地数据库）");
  const vpLibBadgeBox = el("span");
  vpLibSection.meta.appendChild(vpLibBadgeBox);
  const vpLibBadge = track(mountBadge(vpLibBadgeBox, { label: "读取中", tone: "neutral" }));

  const vpLibStateBox = el("div");
  vpLibSection.body.appendChild(vpLibStateBox);
  const vpLibStrip = strip("neutral", "正在读取声纹库…", "sparkles");
  vpLibStateBox.appendChild(vpLibStrip.node);

  const vpLibBody = el("div", "cm-rows");
  vpLibSection.body.appendChild(vpLibBody);

  const vpLibActions = el("div", "cm-form-bar");
  vpLibActions.style.marginTop = "12px";
  const vpLibRefreshBox = el("div");
  vpLibActions.append(
    vpLibRefreshBox,
    el(
      "div",
      "cm-note",
      "声纹由「声纹向量化接口」那台模型算出；在「确认参与人」里把发言人姓名改对即自动录入，同一个人的多段样本会加权合并。",
    ),
  );
  vpLibSection.body.appendChild(vpLibActions);

  const vpLibRefreshButton = track(
    mountButton(vpLibRefreshBox, {
      label: "刷新",
      variant: "outline",
      size: "sm",
      onClick: () => void refreshVoiceprints(),
    }),
  );

  let voiceprints: Voiceprint[] = [];

  /** 「9月28日 23:12」：声纹最近学习的时间。 */
  function formatUpdatedAt(iso: string): string {
    const date = new Date(iso);
    if (!iso || Number.isNaN(date.getTime())) return "";
    return `${date.getMonth() + 1}月${date.getDate()}日 ${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
  }

  /** 读声纹库并把它画出来；服务不可用时把原因说清楚。 */
  async function refreshVoiceprints(): Promise<void> {
    vpLibRefreshButton.update({ loading: true, label: "读取中" });
    try {
      voiceprints = await loadVoiceprintLibrary();
      paintVoiceprints();
    } catch (error) {
      voiceprints = [];
      vpLibBadge.update({ label: "不可用", tone: "error" });
      vpLibStrip.set("warning", describeServiceError(error));
      vpLibBody.replaceChildren();
    } finally {
      vpLibRefreshButton.update({ loading: false, label: "刷新" });
    }
  }

  function paintVoiceprints(): void {
    const total = voiceprints.length;
    const samples = voiceprints.reduce((sum, entry) => sum + entry.samples, 0);
    vpLibBadge.update({ label: total ? `已收录 ${total} 份` : "空", tone: total ? "success" : "neutral" });
    vpLibBody.replaceChildren();
    if (!total) {
      vpLibStrip.set(
        "info",
        "声纹库还是空的：在「确认参与人」里把发言人的姓名改对，就会自动把这个人的声纹录进来，下次会议即可自动认人。",
      );
      vpRailCount.textContent = "0 人";
      vpRailBody.replaceChildren(el("div", "cm-rail-note", "还没有任何声纹。"));
      return;
    }
    const models = [...new Set(voiceprints.map((entry) => entry.model).filter(Boolean))];
    vpLibStrip.set(
      "success",
      `共 ${total} 份声纹 · ${samples} 个样本${models.length ? ` · 模型 ${models.join(" / ")}` : ""}；库里的人下次会议会被自动认出。`,
    );
    for (const entry of voiceprints) vpLibBody.appendChild(voiceprintRow(entry));
    paintVoiceprintRail();
  }

  /** 一行声纹：是谁、学了几段、什么时候学的，右侧可以删掉。 */
  function voiceprintRow(entry: Voiceprint): HTMLElement {
    const name = entry.name.trim() || "未命名";
    const row = el("div", "cm-vp-row");
    const main = el("div", "cm-vp-main");
    main.appendChild(el("div", "cm-vp-name", name));
    const dim = entry.dim ? ` · ${entry.dim} 维` : "";
    const updated = formatUpdatedAt(entry.updatedAt);
    main.appendChild(
      el("div", "cm-vp-sub", `${entry.samples} 个样本 · ${entry.model || "声纹"}${dim}${updated ? ` · 更新于 ${updated}` : ""}`),
    );
    row.append(main, iconButton("trash", `删除「${name}」的声纹`, () => void forgetVoiceprint(entry), "error"));
    return row;
  }

  async function forgetVoiceprint(entry: Voiceprint): Promise<void> {
    try {
      await removeVoiceprint(entry.id);
      notify("info", `已删除「${entry.name.trim() || "未命名"}」的声纹`);
      await refreshVoiceprints();
    } catch (error) {
      notify("error", `删除声纹失败 · ${describeServiceError(error)}`);
    }
  }

  /** 右侧栏的声纹库概览：几份、几个样本、多大维度、当前阈值。 */
  function paintVoiceprintRail(): void {
    const names = new Set(voiceprints.map((entry) => entry.name.trim()).filter(Boolean));
    const samples = voiceprints.reduce((sum, entry) => sum + entry.samples, 0);
    const dims = [...new Set(voiceprints.map((entry) => entry.dim).filter(Boolean))];
    vpRailCount.textContent = `${names.size} 人`;
    vpRailBody.replaceChildren();
    for (const [key, value] of [
      ["声纹条目", `${voiceprints.length} 份`],
      ["样本总数", `${samples} 个`],
      ["向量维度", dims.length ? `${dims.join(" / ")} 维` : "—"],
      ["规范值", String(draft.asr.voiceprintAccept)],
      ["可能值", String(draft.asr.voiceprintPossible)],
    ] as Array<[string, string]>) {
      const row = el("div", "cm-config-row");
      row.appendChild(el("span", "cm-config-key", key));
      row.appendChild(el("span", "cm-config-val", value));
      vpRailBody.appendChild(row);
    }
  }

  /* ---- 保存（录音设置与声纹设置共用一份宿主存储配置） ---- */

  const bar = el("div", "cm-section cm-form-bar");
  const barHint = el(
    "div",
    "cm-note",
    "语音转文字、自动生成纪要、声纹接口与阈值都保存在宿主的扩展存储里；纪要模型的来源、服务商、模型名与提示词存在本地服务中。",
  );
  bar.appendChild(barHint);
  const barActions = el("div", "cm-form-actions");
  const resetBox = el("div");
  const saveBox = el("div");
  barActions.append(resetBox, saveBox);
  bar.appendChild(barActions);
  recordCard.appendChild(bar);

  const saveButton = track(
    mountButton(saveBox, {
      label: "保存录音设置",
      size: "sm",
      disabled: true,
      onClick: () => void save("录音设置"),
    }),
  );
  const resetButton = track(
    mountButton(resetBox, {
      label: "恢复默认",
      variant: "outline",
      size: "sm",
      onClick: () => {
        draft = cloneModelConfig(DEFAULT_MODEL_CONFIG);
        applyDraft();
        markDirty();
        notify("info", "已恢复默认值，点击「保存录音设置」后生效");
      },
    }),
  );

  /* ---- 服务与数据库：① 本地数据库 ---- */

  const dbSection = addSection(serviceCard, "① 本地数据库（会议记录与录音文件）");
  const dbBadgeBox = el("span");
  dbSection.meta.appendChild(dbBadgeBox);
  const dbBadge = track(mountBadge(dbBadgeBox, { label: "检测中", tone: "neutral" }));

  const dbStateBox = el("div");
  dbSection.body.appendChild(dbStateBox);
  const dbStrip = strip("neutral", "正在检测本地服务…", "database");
  dbStateBox.appendChild(dbStrip.node);

  const dbRows = el("div", "cm-config");
  dbRows.style.marginTop = "12px";
  dbSection.body.appendChild(dbRows);
  const dbValues: Record<string, HTMLElement> = {};
  for (const [key, label] of [
    ["service", "本地服务"],
    ["sqlite", "SQLite"],
    ["db", "数据库文件"],
    ["audio", "录音目录"],
    ["panel", "独立访问地址"],
    ["local", "固定地址"],
    ["counts", "记录数量"],
  ] as Array<[string, string]>) {
    const row = el("div", "cm-config-row");
    row.appendChild(el("span", "cm-config-key", label));
    const value = el("span", "cm-config-val", "—");
    row.appendChild(value);
    dbValues[key] = value;
    dbRows.appendChild(row);
  }

  // 用自建 web 服务（如 python -m http.server）托管 panel/ 目录时，把这段参数拼到地址后打开一次即可接入。
  const attachBlock = el("div");
  attachBlock.style.marginTop = "12px";
  const attachValue = el("div", "cm-preview", "（读取中）");
  const attachNote = el(
    "div",
    "cm-note",
    "用自己的 web 服务托管 panel/ 目录（例如 python -m http.server 8000）时，把下面这段参数拼到面板地址后面打开一次，本机来源即可读写数据库；之后同一地址会记住接入信息。",
  );
  attachBlock.append(attachValue, attachNote);
  dbSection.body.appendChild(attachBlock);

  const dbActions = el("div", "cm-form-bar");
  dbActions.style.marginTop = "12px";
  const dbRefreshBox = el("div");
  const dbOpenBox = el("div");
  const dbCopyBox = el("div");
  const dbClearBox = el("div");
  dbActions.append(
    dbRefreshBox,
    dbOpenBox,
    dbCopyBox,
    dbClearBox,
    el("div", "cm-note", "会议、参与人、逐字记录与待办写入 SQLite，音频文件写入数据目录。"),
  );
  dbSection.body.appendChild(dbActions);
  const dbRefreshButton = track(
    mountButton(dbRefreshBox, {
      label: "重新检测",
      variant: "outline",
      size: "sm",
      onClick: () => void loadDatabaseStatus(),
    }),
  );
  // 独立访问地址由本地服务托管：顶层文档既能录音，也能同源读写数据库。
  const dbOpenButton = track(
    mountButton(dbOpenBox, {
      label: "在浏览器中打开",
      size: "sm",
      disabled: true,
      onClick: () => void openStandalone(),
    }),
  );

  /** 复制文本：优先用宿主的剪贴板能力，独立访问时退回浏览器剪贴板。 */
  async function copyText(text: string): Promise<void> {
    if (isHostReady()) {
      const copied = await hostCall("复制接入参数", (client) => client.writeClipboard(text));
      if (copied !== null) {
        notify("success", "接入参数已复制");
        return;
      }
      return;
    }
    try {
      await navigator.clipboard.writeText(text);
      notify("success", "接入参数已复制");
    } catch {
      notify("error", `复制失败，请手动复制：${text}`);
    }
  }

  const dbCopyButton = track(
    mountButton(dbCopyBox, {
      label: "复制接入参数",
      variant: "outline",
      size: "sm",
      disabled: true,
      onClick: () => void copyText(attachValue.textContent ?? ""),
    }),
  );
  const dbClearButton = track(
    mountButton(dbClearBox, {
      label: "清除接入信息",
      variant: "ghost",
      size: "sm",
      onClick: () => {
        clearDirectService();
        notify("info", "已清除本页保存的接入信息");
        bridgeNoteRefresh();
        void loadDatabaseStatus();
      },
    }),
  );
  dbClearBox.classList.toggle("cm-hidden", directAccessSource() !== "saved");

  const setDbValue = (key: string, text: string, empty = false): void => {
    const node = dbValues[key];
    if (!node) return;
    node.textContent = text;
    if (empty) node.dataset.empty = "true";
    else delete node.dataset.empty;
  };

  /** 读取本地服务与数据库的真实状态；不可用时说明原因与处理方式。 */
  async function loadDatabaseStatus(): Promise<void> {
    dbRefreshButton.update({ loading: true, label: "检测中" });
    if (!serviceReady()) {
      dbBadge.update({ label: "不可用", tone: "error" });
      dbStrip.set("warning", await describeServiceUnavailable());
      setDbValue("service", "未就绪", true);
      setDbValue("sqlite", "—", true);
      setDbValue("db", "—", true);
      setDbValue("audio", "—", true);
      setDbValue("panel", "不可用", true);
      setDbValue("local", "不可用", true);
      setDbValue("counts", "—", true);
      dbOpenButton.update({ disabled: true });
      attachValue.textContent = "（本地服务不可用，拿不到接入参数）";
      dbCopyButton.update({ disabled: true });
      allowSwitch.update({ disabled: true });
      allowNote.textContent = "";
      dbRefreshButton.update({ loading: false, label: "重新检测" });
      return;
    }
    try {
      const access = await loadAccessInfo();
      setDbValue("panel", access.panelUrl);
      setDbValue(
        "local",
        access.localPortBound ? access.localPanelUrl : `未监听（端口 ${access.port} 外的固定端口被占用）`,
        !access.localPortBound,
      );
      attachValue.textContent = access.attachQuery;
      dbOpenButton.update({ disabled: false });
      dbCopyButton.update({ disabled: false });
      const settings = await loadServiceSettings();
      allowSwitch.update({ checked: settings.allowLocalOrigins, disabled: false });
      allowNote.textContent = settings.allowLocalOrigins
        ? "当前已允许：本机网页（localhost / 127.0.0.1）可以直接读写数据库，公网页面仍被拦截。"
        : "当前未允许：本机网页需要「接入参数」才能读写数据库。打开后请知悉本机任意网页都能访问会议数据。";
    } catch {
      setDbValue("panel", "读取失败", true);
      setDbValue("local", "读取失败", true);
      attachValue.textContent = "（读取失败）";
      dbOpenButton.update({ disabled: true });
      dbCopyButton.update({ disabled: true });
      allowSwitch.update({ disabled: true });
      allowNote.textContent = "";
    }
    try {
      const status = await loadServiceStatus();
      dbBadge.update({
        label: status.sqlite.available ? "已就绪" : "数据库不可用",
        tone: status.sqlite.available ? "success" : "error",
      });
      if (status.sqlite.available) {
        dbStrip.set("success", `会议记录与录音文件都保存在本机：数据库 v${status.sqlite.version}`);
      } else {
        dbStrip.set("warning", status.sqlite.reason);
      }
      setDbValue("service", `v${status.version} · 运行中`);
      setDbValue("sqlite", status.sqlite.available ? `v${status.sqlite.version}` : "不可用", !status.sqlite.available);
      setDbValue("db", `${status.data.dbPath}（${formatBytes(status.data.dbBytes)}）`);
      setDbValue("audio", `${status.data.audioDir}（${formatBytes(status.data.audioBytes)}）`);
      const counts = status.data.counts;
      setDbValue(
        "counts",
        counts
          ? `会议 ${counts.meetings} · 录音 ${counts.recordings} · 参与人 ${counts.participants} · 转写 ${counts.segments} 段`
          : "—",
        !counts,
      );
    } catch (error) {
      const reason = describeServiceError(error);
      dbBadge.update({ label: "读取失败", tone: "error" });
      dbStrip.set("warning", reason);
      setDbValue("service", reason, true);
      setDbValue("sqlite", "—", true);
      setDbValue("db", "—", true);
      setDbValue("audio", "—", true);
      setDbValue("counts", "—", true);
      dbOpenButton.update({ disabled: true });
    }
    dbRefreshButton.update({ loading: false, label: "重新检测" });
  }

  // 允许本机网页免令牌访问：自建 web 服务托管的面板因此可以零配置读写数据库。
  const allowBox = el("div");
  allowBox.style.marginTop = "12px";
  dbSection.body.appendChild(allowBox);
  const allowNote = el("div", "cm-rail-note", "");
  dbSection.body.appendChild(allowNote);

  const allowSwitch = track(
    mountSwitch(allowBox, {
      label: "允许本机网页直接访问数据库",
      description: "自建 web 服务（如 python -m http.server）托管的面板无需接入参数即可使用数据库",
      checked: false,
      disabled: true,
      onChange: (checked) => void toggleAllowLocal(checked),
    }),
  );

  async function toggleAllowLocal(checked: boolean): Promise<void> {
    try {
      const next = await saveServiceSettings({ allowLocalOrigins: checked });
      allowSwitch.update({ checked: next.allowLocalOrigins });
      allowNote.textContent = next.allowLocalOrigins
        ? "已允许：本机 web 服务托管的面板刷新后即可直接读写数据库（公网页面仍被拦截）。"
        : "已关闭：本机网页需要「接入参数」才能读写数据库。";
      notify("success", next.allowLocalOrigins ? "已允许本机网页访问数据库" : "已关闭本机网页访问");
    } catch (error) {
      allowSwitch.update({ checked: !checked });
      notify("error", `设置未保存 · ${describeServiceError(error)}`);
    }
  }

  void loadDatabaseStatus();

  /* ---- ④ 录音设备（本地服务） ---- */

  // 面板在宿主的 sandbox iframe 里拿不到麦克风，录音由本地服务执行；
  // 这里能看到它找到了哪个录音程序、哪些麦克风，也能手工指定。
  const micSection = addSection(recordCard, "② 录音设备（本地服务）");
  const micBadgeBox = el("span");
  micSection.meta.appendChild(micBadgeBox);
  const micBadge = track(mountBadge(micBadgeBox, { label: "检测中", tone: "neutral" }));

  const micStateBox = el("div");
  micSection.body.appendChild(micStateBox);
  const micStrip = strip("neutral", "正在检测本机录音环境…", "mic");
  micStateBox.appendChild(micStrip.node);

  const micGrid = el("div", "cm-form-grid");
  micGrid.style.marginTop = "12px";
  micSection.body.appendChild(micGrid);
  const recorderFieldBox = el("div", "cm-field");
  const deviceFieldBox = el("div", "cm-field");
  micGrid.append(recorderFieldBox, deviceFieldBox);

  let recorderOverride = "";
  let deviceOverride = "";

  const recorderField = track(
    mountTextField(recorderFieldBox, {
      label: "录音程序",
      value: "",
      placeholder: "留空自动探测（ffmpeg / sox / arecord）",
      mono: true,
      helper: "也可以填这几个程序的绝对路径，例如 D:\\tools\\ffmpeg\\bin\\ffmpeg.exe",
      onChange: (value) => {
        recorderOverride = value;
      },
    }),
  );

  const deviceField = track(
    mountTextField(deviceFieldBox, {
      label: "采集设备",
      value: "",
      placeholder: "留空用系统默认输入",
      helper: "Windows 填 dshow 设备名；macOS 填音频设备序号；Linux 填 pulse / alsa 设备名",
      onChange: (value) => {
        deviceOverride = value;
      },
    }),
  );

  const micRows = el("div", "cm-config");
  micRows.style.marginTop = "12px";
  micSection.body.appendChild(micRows);
  const micValues: Record<string, HTMLElement> = {};
  for (const [key, label] of [
    ["backend", "当前录音程序"],
    ["command", "采集命令"],
    ["devices", "检测到的麦克风"],
    ["missing", "缺失的程序"],
  ] as Array<[string, string]>) {
    const row = el("div", "cm-config-row");
    row.appendChild(el("span", "cm-config-key", label));
    const value = el("span", "cm-config-val", "—");
    row.appendChild(value);
    micValues[key] = value;
    micRows.appendChild(row);
  }

  const micActions = el("div", "cm-form-bar");
  micActions.style.marginTop = "12px";
  const micRefreshBox = el("div");
  const micSaveBox = el("div");
  micActions.append(
    micRefreshBox,
    micSaveBox,
    el("div", "cm-note", "录音由本地服务执行：服务调用系统录音程序采集麦克风，面板只收音频与状态。"),
  );
  micSection.body.appendChild(micActions);

  const micRefreshButton = track(
    mountButton(micRefreshBox, {
      label: "重新检测",
      variant: "outline",
      size: "sm",
      onClick: () => void loadMicStatus(),
    }),
  );
  const micSaveButton = track(
    mountButton(micSaveBox, {
      label: "保存录音设备",
      size: "sm",
      disabled: true,
      onClick: () => void saveMicSettings(),
    }),
  );

  const setMicValue = (key: string, text: string, empty = false): void => {
    const node = micValues[key];
    if (!node) return;
    node.textContent = text;
    if (empty) node.dataset.empty = "true";
    else delete node.dataset.empty;
  };

  /** 把探测结论画到界面上：能不能录、用哪条命令、有哪些设备。 */
  function paintCapture(environment: CaptureEnvironment): void {
    const backend = environment.backend;
    micBadge.update(
      environment.available ? { label: "可录音", tone: "success" } : { label: "需要配置", tone: "warning" },
    );
    if (environment.available) {
      micStrip.set("success", `可以录音：${backend?.label ?? "本地服务"} · 16kHz 单声道`);
    } else {
      micStrip.set("warning", `${environment.reason}${environment.hint ? `。${environment.hint}` : ""}`);
    }
    setMicValue("backend", backend ? `${backend.label}（${backend.bin}）` : "未找到可用的录音程序", !backend);
    setMicValue("command", backend?.command ?? "—", !backend);
    setMicValue(
      "devices",
      environment.microphones.length ? environment.microphones.join(" · ") : "未枚举到（可手动填写设备名）",
      !environment.microphones.length,
    );
    const missing = environment.candidates.filter((item) => !item.found);
    setMicValue(
      "missing",
      missing.length ? missing.map((item) => `${item.bin}（${item.id}）`).join(" · ") : "无",
      !missing.length,
    );
  }

  /** 读取本机录音环境；正在录音时一并说明，避免把「检测」误当成「没在用」。 */
  async function loadMicStatus(): Promise<void> {
    micRefreshButton.update({ loading: true, label: "检测中" });
    if (!serviceReady()) {
      micBadge.update({ label: "不可用", tone: "error" });
      micStrip.set("warning", await describeServiceUnavailable());
      setMicValue("backend", "—", true);
      setMicValue("command", "—", true);
      setMicValue("devices", "—", true);
      setMicValue("missing", "—", true);
      recorderField.update({ disabled: true });
      deviceField.update({ disabled: true });
      micSaveButton.update({ disabled: true });
      micRefreshButton.update({ loading: false, label: "重新检测" });
      return;
    }
    try {
      const status = await loadCaptureStatus();
      paintCapture(status.environment);
      const settings = await loadServiceSettings();
      recorderOverride = settings.micRecorder;
      deviceOverride = settings.micDevice;
      recorderField.update({ value: settings.micRecorder, disabled: false });
      deviceField.update({ value: settings.micDevice, disabled: false });
      micSaveButton.update({ disabled: false });
      const capture = status.capture;
      if (capture.state === "recording" || capture.state === "paused") {
        micStrip.set(
          "info",
          `${capture.state === "paused" ? "录音已暂停" : "正在录音"}：${capture.name} · ${formatTimer(capture.elapsedMs)}`,
        );
      } else if (capture.state === "failed") {
        micStrip.set("warning", `上次录音中断：${capture.error}`);
      }
    } catch (error) {
      micBadge.update({ label: "读取失败", tone: "error" });
      micStrip.set("warning", describeServiceError(error));
      setMicValue("backend", "—", true);
      setMicValue("command", "—", true);
      setMicValue("devices", "—", true);
      setMicValue("missing", "—", true);
      micSaveButton.update({ disabled: true });
    }
    micRefreshButton.update({ loading: false, label: "重新检测" });
  }

  async function saveMicSettings(): Promise<void> {
    micSaveButton.update({ loading: true, label: "保存中" });
    try {
      const next = await saveServiceSettings({ micRecorder: recorderOverride, micDevice: deviceOverride });
      recorderOverride = next.micRecorder;
      deviceOverride = next.micDevice;
      notify("success", "录音设备已保存，下一次录音生效");
      await loadMicStatus();
    } catch (error) {
      notify("error", `录音设备未保存 · ${describeServiceError(error)}`);
    }
    micSaveButton.update({ loading: false, label: "保存录音设备" });
  }

  void loadMicStatus();

  /* ---- ⑤ 自建 web 服务接入 ---- */

  const bridgeSection = addSection(serviceCard, "② 自建 web 服务接入");
  const bridgeStrip = strip(
    "neutral",
    "面板不是由本地服务托管时（例如用 python -m http.server 打开 panel/index.html），在这里填入服务地址与令牌即可接入。",
    "link",
  );
  bridgeSection.body.appendChild(bridgeStrip.node);

  const bridgeGrid = el("div", "cm-form-grid");
  bridgeGrid.style.marginTop = "12px";
  bridgeSection.body.appendChild(bridgeGrid);

  let bridgeBase = directAccess()?.base ?? "";
  let bridgeToken = "";
  const baseBox = el("div", "cm-field-wide");
  const tokenBox = el("div", "cm-field-wide");
  bridgeGrid.append(baseBox, tokenBox);

  const baseField = track(
    mountTextField(baseBox, {
      label: "本地服务地址",
      value: bridgeBase,
      placeholder: "http://127.0.0.1:45917",
      mono: true,
      helper: "在 OpenChamber 的「设置 → 本地数据库」里可以看到服务地址与「复制接入参数」",
      onChange: (value) => {
        bridgeBase = value;
      },
    }),
  );
  const tokenField = track(
    mountTextField(tokenBox, {
      label: "访问令牌",
      value: "",
      password: true,
      mono: true,
      helper: "同上，面板不会把令牌发到本机之外",
      onChange: (value) => {
        bridgeToken = value;
      },
    }),
  );

  const bridgeActions = el("div", "cm-form-bar");
  bridgeActions.style.marginTop = "12px";
  const bridgeButtonBox = el("div");
  const bridgeNote = el("div", "cm-note", "");
  bridgeActions.append(bridgeButtonBox, bridgeNote);
  bridgeSection.body.appendChild(bridgeActions);
  const bridgeButton = track(
    mountButton(bridgeButtonBox, {
      label: "接入本地服务",
      size: "sm",
      onClick: () => {
        const result = setDirectService(bridgeBase, bridgeToken);
        if (!result.ok) {
          baseField.update({ error: result.reason });
          notify("error", result.reason);
          return;
        }
        baseField.update({ error: undefined });
        notify("success", `已接入本地服务 ${result.base}`);
        tokenField.update({ value: "" });
        bridgeToken = "";
        bridgeNote.textContent = `已接入 ${result.base}`;
        void loadDatabaseStatus();
      },
    }),
  );
  const bridgeNoteRefresh = (): void => {
    const info = directAccess();
    bridgeNote.textContent = info
      ? `当前接入：${info.base}${info.hasToken ? "（令牌认证）" : "（同源 Cookie）"}`
      : "当前未接入本地服务";
    bridgeButton.update({ disabled: directAccessSource() === "injected" });
    if (directAccessSource() === "injected") {
      bridgeStrip.set("success", "本页由本地服务托管，已自动接入，无需手工填写。");
    }
    // 接入信息变化后，「清除接入信息」按钮的可见性跟着变
    dbClearBox.classList.toggle("cm-hidden", directAccessSource() !== "saved");
  };
  bridgeNoteRefresh();

  /* ---- 服务与数据库：③ 投递到 PIC ---- */

  // 会议产物是「个人材料」：整理完自动投一份到 PIC 的收件箱。目标目录默认按
  // 「扩展目录上两级 / pic」推导——与「PIC 与 extensions/ 并列」的摆放一致，
  // 不用写死绝对路径；换位置就在这里填。
  const picSection = addSection(serviceCard, "③ 投递到 PIC");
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
    ["dir", "PIC 目录"],
    ["inbox", "收件箱"],
    ["origin", "位置来源"],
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

  const picForm = el("div", "cm-form-grid");
  picForm.style.marginTop = "12px";
  const picAutoBox = el("div");
  const picDirBox = el("div");
  picForm.append(picAutoBox, picDirBox);
  picSection.body.appendChild(picForm);

  const picAutoSwitch = track(
    mountSwitch(picAutoBox, {
      label: "会议整理完成后自动投递",
      description: "关闭后仍可在「获取会议文件」页手工投递",
      checked: false,
      disabled: true,
      onChange: (checked) => void togglePicAuto(checked),
    }),
  );

  let picDraftDir = "";

  const picDirField = track(
    mountTextField(picDirBox, {
      label: "PIC 目录",
      value: "",
      placeholder: "留空按默认位置：扩展目录上两级下的 pic",
      mono: true,
      helper: "填绝对路径，或相对工作区根目录的路径；改完点「保存投递设置」",
      disabled: true,
      onChange: (value) => {
        picDraftDir = value;
      },
    }),
  );

  const picActionsBar = el("div", "cm-form-bar");
  picActionsBar.style.marginTop = "12px";
  const picSaveBox = el("div");
  picActionsBar.append(
    picSaveBox,
    el(
      "div",
      "cm-note",
      "投递的是一份 Markdown（会议纪要 + 逐字记录），与「获取会议文件」里的导出同源；PIC 按内容去重，反复投递不会多出一条证据。",
    ),
  );
  picSection.body.appendChild(picActionsBar);

  const picSaveButton = track(
    mountButton(picSaveBox, {
      label: "保存投递设置",
      size: "sm",
      disabled: true,
      onClick: () => void savePic(),
    }),
  );

  /** 用服务返回的投递状态刷新这一段；编辑框回到「已保存的值」。 */
  function applyPicStatus(status: PicStatusRecord): void {
    const target = status.resolved;
    picBadge.update({
      label: target.ready ? (status.autoDeliver ? "自动投递" : "仅手动") : "不可用",
      tone: target.ready ? (status.autoDeliver ? "success" : "neutral") : "warning",
    });
    picStrip.set(
      target.ready ? "success" : "warning",
      target.ready
        ? "会议整理完成后自动投递一份到 PIC；也可以在「获取会议文件」页手工投递。"
        : target.reason,
    );
    setPicValue("dir", target.repoDir);
    setPicValue("inbox", target.inboxDir);
    setPicValue("origin", target.origin === "default" ? "默认位置（扩展目录上两级下的 pic）" : "手工指定");
    const last = status.last;
    setPicValue(
      "last",
      last
        ? `${formatStamp(new Date(last.at))} · ${last.written ? "已写入" : "内容未变"} · ${last.name}`
        : "（本次服务启动后还没投递过）",
      !last,
    );
    picDraftDir = status.repoDir;
    picDirField.update({ value: status.repoDir, disabled: false });
    picAutoSwitch.update({ checked: status.autoDeliver, disabled: false });
    picSaveButton.update({ disabled: false });
  }

  async function togglePicAuto(checked: boolean): Promise<void> {
    try {
      const next = await saveServiceSettings({ pic: { autoDeliver: checked } });
      applyPicStatus(next.pic);
      notify("success", checked ? "会议整理完成后会自动投递到 PIC" : "已关闭自动投递，仍可手工投递");
    } catch (error) {
      picAutoSwitch.update({ checked: !checked });
      notify("error", `设置未保存 · ${describeServiceError(error)}`);
    }
  }

  async function savePic(): Promise<void> {
    picSaveButton.update({ loading: true, label: "保存中" });
    try {
      const next = await saveServiceSettings({ pic: { repoDir: picDraftDir.trim() } });
      applyPicStatus(next.pic);
      notify("success", next.pic.resolved.ready ? "投递设置已保存" : "已保存，但这个位置还不可用");
    } catch (error) {
      notify("error", `投递设置未保存 · ${describeServiceError(error)}`);
    }
    picSaveButton.update({ loading: false, label: "保存投递设置" });
  }

  /** 读投递配置；服务不可用时说明原因。 */
  async function loadPicSettings(): Promise<void> {
    if (!serviceReady()) {
      picBadge.update({ label: "不可用", tone: "error" });
      picStrip.set("warning", await describeServiceUnavailable());
      picAutoSwitch.update({ disabled: true });
      picDirField.update({ disabled: true });
      picSaveButton.update({ disabled: true });
      return;
    }
    try {
      const settings = await loadServiceSettings();
      applyPicStatus(settings.pic);
    } catch (error) {
      picBadge.update({ label: "读取失败", tone: "error" });
      picStrip.set("warning", describeServiceError(error));
    }
  }

  void loadPicSettings();

  /* ---- 会议纪要模板管理：① 模板文件（独立菜单页） ---- */

  const tplSection = addSection(templateCard, "① 模板文件");
  const tplBadgeBox = el("span");
  tplSection.meta.appendChild(tplBadgeBox);
  const tplBadge = track(mountBadge(tplBadgeBox, { label: "读取中", tone: "neutral" }));

  const tplStrip = strip(
    "neutral",
    "模板是一份普通的 .docx：在要填内容的位置写占位符（如 {{title}}），导出「会议纪要.docx」时按模板排版，表格、字体与页眉页脚都保留。",
    "sparkles",
  );
  tplSection.body.appendChild(tplStrip.node);

  // 上传：隐藏的 input + 拖拽区，和落地页「上传音频转文字」同一套做法
  const tplInput = el("input", "cm-hidden");
  tplInput.type = "file";
  tplInput.accept = ".docx";
  tplInput.addEventListener("change", () => {
    const file = tplInput.files?.[0];
    if (file) void uploadTemplate(file);
    // 清空 value：同一个文件改完再传一次也要能触发 change
    tplInput.value = "";
  });
  tplSection.body.appendChild(tplInput);

  let tplUploading = false;

  const tplDrop = el("div", "cm-drop");
  tplDrop.tabIndex = 0;
  tplDrop.setAttribute("role", "button");
  tplDrop.setAttribute("aria-label", "上传会议纪要模板");
  const tplDropIcon = el("span", "cm-drop-icon");
  tplDropIcon.appendChild(icon("upload", 20));
  const tplDropTitle = el("div", "cm-drop-title", "拖拽 .docx 模板到这里");
  const tplDropHint = el("div", "cm-drop-hint", "支持 .docx，上传后直接启用；也可以点这里选择文件");
  tplDrop.append(tplDropIcon, tplDropTitle, tplDropHint);

  const tplOpen = (): void => {
    if (tplUploading) return;
    tplInput.click();
  };
  tplDrop.addEventListener("click", tplOpen);
  tplDrop.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    tplOpen();
  });
  tplDrop.addEventListener("dragover", (event) => {
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
    tplDrop.dataset.over = "true";
  });
  tplDrop.addEventListener("dragleave", () => {
    delete tplDrop.dataset.over;
  });
  tplDrop.addEventListener("drop", (event) => {
    event.preventDefault();
    delete tplDrop.dataset.over;
    const file = event.dataTransfer?.files?.[0];
    if (file) void uploadTemplate(file);
  });
  tplSection.body.appendChild(tplDrop);

  const tplUploadNote = el("div", "cm-note", "");
  tplSection.body.appendChild(tplUploadNote);

  const tplList = el("div", "cm-rows");
  tplSection.body.appendChild(tplList);

  const tplPreviewBox = el("div");
  tplSection.body.appendChild(tplPreviewBox);

  /** 区块里的挂载句柄：模板清单重画时先释放，避免监听器与节点堆积。 */
  let tplHandles: Array<{ dispose: () => void }> = [];

  function setUploading(next: boolean): void {
    tplUploading = next;
    tplDropTitle.textContent = next ? "正在上传模板…" : "拖拽 .docx 模板到这里";
    tplDropHint.textContent = next
      ? "文件按分片送到本地服务，稍等一下"
      : "支持 .docx，上传后直接启用；也可以点这里选择文件";
    tplDrop.tabIndex = next ? -1 : 0;
  }

  /** 重新读模板清单；服务不可用时如实说明，不用空列表糊过去。 */
  async function refreshTemplates(): Promise<void> {
    if (!serviceReady()) {
      tplBadge.update({ label: "不可用", tone: "error" });
      tplStrip.set("warning", `模板存放在本地服务里：${await describeServiceUnavailable()}`);
      paintTemplates(null);
      return;
    }
    try {
      const list = await listMinutesTemplates();
      tplStrip.set("neutral", "模板是一份普通的 .docx：在要填内容的位置写占位符（如 {{title}}），导出「会议纪要.docx」时按模板排版，表格、字体与页眉页脚都保留。");
      paintTemplates(list);
    } catch (error) {
      tplBadge.update({ label: "读取失败", tone: "error" });
      // 服务还是旧版本时这里会明确提示去重启，而不是让人对着空列表猜
      tplStrip.set("warning", `读取模板清单失败 · ${describeServiceError(error)}`);
      paintTemplates(null);
    }
  }

  /** 画模板清单与启用中模板的正文预览。 */
  function paintTemplates(list: MinutesTemplateList | null): void {
    for (const handle of tplHandles) handle.dispose();
    tplHandles = [];
    tplList.replaceChildren();
    tplPreviewBox.replaceChildren();

    const templates = list?.templates ?? [];
    if (!list) {
      tplBadge.update({ label: "不可用", tone: "error" });
      return;
    }
    if (!templates.length) {
      tplBadge.update({ label: "没有模板", tone: "warning" });
      tplList.appendChild(
        el("div", "cm-note", "还没有模板：上传一份 .docx 就能用它导出会议纪要；不传的话导出走内置排版。"),
      );
      return;
    }

    const active = templates.find((template) => template.active);
    tplBadge.update({
      label: active ? `共 ${templates.length} 份 · 已启用` : `共 ${templates.length} 份 · 未启用`,
      tone: active ? "success" : "warning",
    });
    for (const template of templates) tplList.appendChild(templateRow(template));

    if (active?.preview) {
      tplPreviewBox.appendChild(el("div", "cm-note", `启用中的模板正文（${active.name}）`));
      tplPreviewBox.appendChild(el("div", "cm-preview", active.preview));
    }
  }

  /** 一行一份模板：名称 / 大小 / 时间 / 用到的占位符 + 启用、下载、删除。 */
  function templateRow(template: MinutesTemplateRecord): HTMLElement {
    const row = el("div", "cm-item");
    const top = el("div", "cm-item-top");

    const main = el("div", "cm-item-main");
    main.appendChild(el("div", "cm-item-title", template.name));
    const missing = TEMPLATE_FIELDS.filter((field) => !template.placeholders.includes(field.key)).map(
      (field) => `{{${field.key}}}`,
    );
    main.appendChild(
      el(
        "div",
        "cm-item-sub",
        `${formatBytes(template.sizeBytes)} · ${formatStamp(new Date(template.createdAt))} · 用到 ${
          template.placeholders.length
        }/${TEMPLATE_FIELDS.length} 个占位符${missing.length ? `（缺 ${missing.join(" ")}）` : ""}`,
      ),
    );
    top.appendChild(main);

    const actions = el("div", "cm-file-actions");
    const primaryBox = el("div");
    actions.appendChild(primaryBox);
    if (template.active) {
      tplHandles.push(track(mountBadge(primaryBox, { label: "启用中", tone: "success" })));
    } else {
      tplHandles.push(
        track(
          mountButton(primaryBox, {
            label: "启用",
            variant: "outline",
            size: "xs",
            onClick: () => void useTemplate(template),
          }),
        ),
      );
    }
    const downloadBox = el("div");
    actions.appendChild(downloadBox);
    tplHandles.push(
      track(
        mountButton(downloadBox, {
          label: "下载",
          variant: "outline",
          size: "xs",
          onClick: () => void downloadTemplate(template),
        }),
      ),
    );
    actions.appendChild(iconButton("trash", `删除模板《${template.name}》`, () => void removeTemplate(template), "error"));
    top.appendChild(actions);
    row.appendChild(top);

    if (template.placeholders.length) {
      const meta = el("div", "cm-item-meta");
      meta.dataset.indent = "sm";
      const chips = el("div", "cm-chiprow");
      for (const key of template.placeholders) chips.appendChild(chipNode("check", `{{${key}}}`));
      meta.appendChild(chips);
      row.appendChild(meta);
    }
    return row;
  }

  /** 启用某一份模板。 */
  async function useTemplate(template: MinutesTemplateRecord): Promise<void> {
    try {
      paintTemplates(await activateMinutesTemplate(template.id));
      notify("success", `已启用模板《${template.name}》`);
    } catch (error) {
      notify("error", `启用模板失败 · ${describeServiceError(error)}`);
    }
  }

  /** 删除模板：正在启用的那份删掉后会回退到内置排版。 */
  async function removeTemplate(template: MinutesTemplateRecord): Promise<void> {
    const ok = await confirmAction({
      title: `删除模板《${template.name}》？`,
      body: "删除后导出的会议纪要会回退到内置排版；已经导出的文件不受影响。",
      confirmLabel: "删除",
      tone: "error",
    });
    if (!ok) return;
    try {
      paintTemplates(await deleteMinutesTemplate(template.id));
      notify("success", "模板已删除");
    } catch (error) {
      notify("error", `删除模板失败 · ${describeServiceError(error)}`);
    }
  }

  /** 上传一份模板：分片交给本地服务，成功后它会自动启用。 */
  async function uploadTemplate(file: File): Promise<void> {
    if (!file.name.toLowerCase().endsWith(".docx")) {
      notify("error", `模板必须是 .docx 文件 · ${file.name}`);
      return;
    }
    setUploading(true);
    try {
      paintTemplates(await uploadMinutesTemplate(file));
      notify("success", `已上传并启用《${file.name}》`);
    } catch (error) {
      notify("error", `模板上传失败 · ${describeServiceError(error)}`);
    } finally {
      setUploading(false);
    }
  }

  /** 下载模板本体：沙箱里交给宿主，独立访问直接落盘。 */
  async function downloadTemplate(template: MinutesTemplateRecord): Promise<void> {
    const name = template.name.toLowerCase().endsWith(".docx") ? template.name : `${template.name}.docx`;
    try {
      const { url } = await exportMinutesTemplate(template.id);
      if (host !== null && isHostReady()) {
        const opened = await hostCall("下载", (client) => client.openUrl(url));
        if (opened !== null) notify("success", `已在浏览器中下载《${name}》`);
        return;
      }
      const blob = await fetch(url).then((response) => response.blob());
      saveBlob(safeFileName(name), blob);
    } catch (error) {
      notify("error", `模板下载失败 · ${describeServiceError(error)}`);
    }
  }

  /* ---- 会议纪要模板管理：② 占位符与「确认会议内容」的对照 ---- */

  const tplFieldSection = addSection(templateCard, "② 占位符与「确认会议内容」的对照");
  const tplFieldTable = el("div", "cm-config");
  for (const field of TEMPLATE_FIELDS) {
    const row = el("div", "cm-config-row");
    row.appendChild(el("span", "cm-config-key", `{{${field.key}}}`));
    row.appendChild(el("span", "cm-config-val", `${field.label} · ${field.hint}`));
    tplFieldTable.appendChild(row);
  }
  tplFieldSection.body.appendChild(
    el(
      "div",
      "cm-note",
      "在 Word 里把占位符写在要填内容的位置即可，文字格式跟着那一处的格式走；参会人员、待办与结论这类多行内容会按行自动折开。认不出来的占位符保持原样留在文档里。",
    ),
  );
  tplFieldSection.body.appendChild(tplFieldTable);

  /* ---------------- 右侧：密钥与各页说明 ---------------- */

  /** 右侧说明卡：一行一条，前面带对勾图标。 */
  const helpCard = (title: string, lines: readonly string[]): HTMLElement => {
    const panel = railCard(title);
    const list = el("div", "cm-help");
    for (const line of lines) {
      const item = el("div", "cm-help-item", line);
      item.prepend(icon("check", 12));
      list.appendChild(item);
    }
    panel.node.appendChild(list);
    return panel.node;
  };

  const keyCard = railCard("模型密钥（API Key）");
  const keyBox = el("div");
  keyBox.style.marginTop = "10px";
  keyCard.node.appendChild(keyBox);
  const keyStrip = strip("warning", "尚未设置密钥");
  keyBox.appendChild(keyStrip.node);
  keyCard.node.appendChild(
    el(
      "div",
      "cm-rail-note",
      `语音转文字的密钥由 OpenChamber 托管，面板不读取明文，填写位置：${MODEL_SECRET_LOCATION}。纪要模型选「OpenChamber 服务商」时同样复用 OpenChamber 里配好的密钥；只有自定义端点才需要在「纪要整理设置」页里填。`,
    ),
  );

  const recordHelp = helpCard("录音设置说明", [
    "语音转文字先选「模型来源」：默认跟随 OpenChamber 的系统语音录入，模型与服务地址都从系统「设置 → 语音」读取。",
    "系统语音录入的模型下拉来自 OpenChamber 的听写服务；改了系统设置后点「重新读取」即可生效，不需要填模型地址。",
    "选「自定义识别服务」时才需要填模式、驱动与 realtime 地址（模型文件路径仅本地驱动需要）。",
    "打开「区分说话人」后由分离接口逐轮转写；声纹接口与两档阈值在「声纹库管理」页里配。",
    "录音设备由本地服务执行：服务调用系统录音程序采集麦克风，面板只收音频与状态。",
  ]);

  const minutesHelp = helpCard("纪要整理说明", [
    "模型来源优先「OpenChamber 服务商」：直接复用你在 OpenChamber「设置 → 服务商」里配好的服务商与密钥。",
    "服务商清单来自 OpenCode 的配置与鉴权，点「检测服务商」可重读；密钥由 OpenChamber 保管，面板不读取明文。",
    "服务商里选不出可用模型时，可改选「OpenChamber 内置模型」（宿主 Small Model），或填自定义 OpenAI 兼容端点。",
    "提示词里的占位符会替换成本次会议的真实内容，务必保留「只输出 JSON」的要求。",
    "模型配置存在本地服务里（service-config.json），「自动生成纪要」开关保存在宿主扩展存储里。",
  ]);

  const templateHelp = helpCard("会议纪要模板说明", [
    "模板是一份普通的 .docx：表格、字体、页眉页脚都按它来，导出的纪要不用再手工排版。",
    "要填内容的地方写占位符 {{字段名}}，字段与「确认会议内容」页一一对应（见卡片里的对照表）。",
    "上传后会直接启用；同名文件再传一次会替换掉旧的那份。",
    "「下载」可以把模板取回 Word 里改，改完再传回来即可。",
    "模板存在本地服务的数据目录（data/minutes-templates）里，和会议记录一起备份。",
    "模板删光、或渲染失败时，导出的会议纪要回退到内置排版，不会没有文件。",
  ]);

  const vpHelp = helpCard("声纹库说明", [
    "声纹库是跨会议的：库里的人下次会议会被自动认出，不用再点名。",
    "确认参与人时把发言人姓名改对，这一簇声纹就自动录进库里（同一个人的多段样本加权合并）。",
    "「声纹向量化接口」留空时，退回用识别服务自带的声纹与说话人标签。",
    "换向量模型（如 titanet → CAM++）后两档阈值必须重新标定，否则会认错人。",
    "删掉声纹只是不再自动认出这个人，不影响已有会议里已确认的名单。",
  ]);

  const serviceHelp = helpCard("数据与接入", [
    "面板不是由本地服务托管时（例如用 python -m http.server 打开 panel/），在本页填入服务地址与令牌。",
    "会议、参与人、逐字记录与待办写入 SQLite；音频文件写入本机数据目录。",
    "「允许本机网页直接访问数据库」会放宽限制：本机任意网页都能读到会议数据，按需开启。",
  ]);

  /** 声纹库概览：几份、几个样本、多大维度、当前阈值。 */
  const vpRailCard = railCard("声纹库概览");
  const vpRailCount = el("span", "cm-rail-count", "读取中");
  vpRailCard.head.appendChild(vpRailCount);
  const vpRailBody = el("div", "cm-config");
  vpRailCard.node.appendChild(vpRailBody);
  vpRailCard.node.appendChild(
    el("div", "cm-rail-note", "阈值就是「多像才算同一个人」：切分说话人与自动认人都用它。"),
  );

  const railCards: readonly HTMLElement[] = [
    keyCard.node,
    recordHelp,
    minutesHelp,
    templateHelp,
    vpRailCard.node,
    vpHelp,
    serviceHelp,
  ];
  /** 每一页要显示的说明卡：密钥卡在录音与纪要两页都要（密钥是它们共用的）。 */
  const railOf: Record<TabId, readonly HTMLElement[]> = {
    record: [keyCard.node, recordHelp],
    minutes: [keyCard.node, minutesHelp],
    template: [templateHelp],
    voiceprint: [vpRailCard.node, vpHelp],
    service: [serviceHelp],
  };
  rail.append(...railCards);

  /* ---------------- 页签切换 ---------------- */

  const tabCards: Record<TabId, HTMLElement> = {
    record: recordCard,
    minutes: minutesCard,
    template: templateCard,
    voiceprint: voiceprintCard,
    service: serviceCard,
  };
  const tabLabels: Record<TabId, string> = {
    record: "录音设置",
    minutes: "纪要整理设置",
    template: "会议纪要模板",
    voiceprint: "声纹库管理",
    service: "服务与数据库",
  };

  /** 切页签：只显示这一页的卡片与说明，顺手把这一页要现读的状态读一次。 */
  function selectTab(id: TabId): void {
    // 受控组件：选中的页签要写回，触发器的高亮才会跟着走
    tabs.update({ activeId: id });
    for (const tab of TAB_ORDER) tabCards[tab].classList.toggle("cm-hidden", tab !== id);
    // 按当前这一页的清单决定说明卡的去留：密钥卡两页共用，不能因为另一页没列它就收起
    const shown = railOf[id];
    for (const node of railCards) node.classList.toggle("cm-hidden", !shown.includes(node));
    // 声纹库、模板清单与服务状态都是现读的：切进来时刷新一次，免得看到的是上次的结论
    if (id === "record" && draft.asr.source === "system") void refreshSystemAsr();
    if (id === "voiceprint") void refreshVoiceprints();
    if (id === "template") void refreshTemplates();
    if (id === "service") void loadDatabaseStatus();
  }

  // 页签用宿主自带的 pill tabs：样式与键盘操作跟着 OpenChamber 走，不自己造一套
  const tabs = track(
    mountTabs(navTabs, {
      items: TAB_ORDER.map((tab) => ({ id: tab, label: tabLabels[tab] })),
      activeId: "record",
      onChange: (id) => selectTab(id as TabId),
    }),
  );

  /* ---------------- 状态渲染 ---------------- */

  function paintState(): void {
    const system = draft.asr.source === "system";
    const ready = system ? Boolean(systemStt?.available) : asrReady(draft);
    const label = system && systemLoading ? "读取中" : ready ? "已就绪" : "待配置";
    asrBadge.update({ label, tone: ready ? "success" : "warning" });
    // 声纹这一档要「开着区分说话人 + 填了向量化接口」才算配好
    const vpReady = draft.asr.diarization && Boolean(draft.asr.embedEndpoint.trim());
    vpBadge.update({ label: vpReady ? "已就绪" : "待配置", tone: vpReady ? "success" : "warning" });
    stateBadge.update({ label: dirty ? "未保存" : "已保存", tone: dirty ? "warning" : "neutral" });
    saveButton.update({ disabled: !dirty });
    vpSaveButton.update({ disabled: !dirty });
    // 右侧概览里的阈值跟着草稿走，改完先看到新数值再决定要不要保存
    if (voiceprints.length) paintVoiceprintRail();
  }

  /**
   * 驱动决定「模型文件路径」是否出现，模式决定驱动可选项，
   * 说话人开关决定「说话人分离接口」与声纹那一节是否出现。
   */
  function paintStructure(): void {
    const system = draft.asr.source === "system";
    // 系统来源下模式、驱动、地址、模型名、语言全部由 OpenChamber 决定
    systemBox.classList.toggle("cm-hidden", !system);
    for (const box of [modeBox, driverBox, endpointBox, modelNameBox, languageBox]) {
      box.classList.toggle("cm-hidden", system);
    }
    modelPathBox.classList.toggle("cm-hidden", system || !isLocalDriver(draft.asr.driver));
    // 说话人分离关闭时，分离接口、向量化接口与声纹阈值都没有意义，一起收起
    for (const box of [diarizeEndpointBox, embedEndpointBox, voiceprintAcceptBox, voiceprintPossibleBox]) {
      box.classList.toggle("cm-hidden", !draft.asr.diarization);
    }
    // 关着的时候给一句「去哪打开」，别让人对着空白的声纹页猜
    vpOffStrip.node.classList.toggle("cm-hidden", draft.asr.diarization);
    paintSystem();
    paintState();
  }

  /** 系统语音录入的状态条与模型下拉：读取失败也如实说明原因。 */
  function paintSystem(): void {
    if (draft.asr.source !== "system") return;
    const snapshot = systemStt;
    if (systemLoading) {
      systemStrip.set("warning", "正在读取 OpenChamber 系统语音录入…");
    } else if (!snapshot) {
      systemStrip.set("warning", systemError || "没有读到 OpenChamber 的系统语音录入配置");
    } else if (snapshot.available) {
      const provider = snapshot.provider === "local" ? "本地模型" : "OpenAI 兼容服务";
      const note = snapshot.notes[0] ? ` · ${snapshot.notes[0]}` : "";
      systemStrip.set("success", `已读取系统语音录入 · ${provider} · ${snapshot.model || "默认模型"}${note}`);
    } else {
      systemStrip.set("warning", snapshot.notes[0] || "OpenChamber 的系统语音录入当前不可用");
    }

    // 下拉里直接列系统可选的模型；用户不选就跟随系统当前模型（服务侧兜底）
    const models = snapshot?.models ?? [];
    const selected = draft.asr.modelName || snapshot?.model || "";
    const options = models.map((item) => ({
      id: item.id,
      label: `${item.label || item.id}${item.installed ? "" : "（未下载）"}`,
      hint: item.description || item.id,
    }));
    if (selected && !options.some((option) => option.id === selected)) {
      options.unshift({ id: selected, label: selected, hint: "系统当前模型" });
    }
    if (!options.length) {
      options.push({ id: "__none__", label: "未读取到模型", hint: "" });
    }
    systemModelSelect.update({
      options,
      value: selected || options[0].id,
      disabled: systemLoading || !snapshot?.available,
    });
    systemRefreshButton.update({ disabled: systemLoading });
    systemPathNote.textContent = snapshot?.settingsPath
      ? `读取自 ${snapshot.settingsPath}；模型与地址由 OpenChamber 的「设置 → 语音」维护，这里不需要再填模型地址。`
      : "没有找到 OpenChamber 的 settings.json：请确认 OpenChamber 已启动，并在「设置 → 语音」里启用了语音录入。";
  }

  /** 读取系统语音录入配置；`refresh` 会跳过服务端缓存。 */
  async function refreshSystemAsr(refresh = false): Promise<void> {
    if (!serviceReady()) {
      systemStt = null;
      systemLoading = false;
      systemError = "本地服务尚未接入：系统语音录入需要由本地服务读取";
      paintSystem();
      paintState();
      return;
    }
    systemLoading = true;
    systemError = "";
    paintSystem();
    paintState();
    try {
      systemStt = (await loadSystemAsr(refresh)).stt;
    } catch (error) {
      systemStt = null;
      systemError = describeServiceError(error);
    } finally {
      systemLoading = false;
      paintSystem();
      paintState();
    }
  }

  function markDirty(): void {
    dirty = true;
    paintState();
  }

  /** 把 draft 整体写回控件（恢复默认、外部载入时使用）。 */
  function applyDraft(): void {
    sourceSelect.update({ value: draft.asr.source });
    modeSelect.update({ value: draft.asr.mode });
    driverSelect.update({ options: [...asrDriverOptions(draft.asr.mode)], value: draft.asr.driver });
    endpointField.update({ value: draft.asr.endpoint });
    modelNameField.update({ value: draft.asr.modelName });
    modelPathField.update({ value: draft.asr.modelPath });
    languageSelect.update({ value: draft.asr.language });
    diarizationSwitch.update({ checked: draft.asr.diarization });
    diarizeEndpointField.update({ value: draft.asr.diarizeEndpoint });
    embedEndpointField.update({ value: draft.asr.embedEndpoint });
    voiceprintAcceptField.update({ value: String(draft.asr.voiceprintAccept) });
    voiceprintPossibleField.update({ value: String(draft.asr.voiceprintPossible) });
    // 纪要模型不在 draft 里（它存在本地服务中），这里只同步仍在宿主存储的自动生成开关
    autoMinutesSwitch.update({ checked: draft.llm.autoMinutes });
    paintStructure();
  }

  function paintKey(): void {
    const connection = hostConnection();
    keyStrip.set(
      connection.connected ? "success" : "warning",
      connection.connected ? `已连接${connection.account ? ` · ${connection.account}` : ""}` : "尚未设置密钥",
    );
  }

  /** 保存宿主存储里的那份配置：录音设置与声纹设置共用一份草稿，各页各有一个保存按钮。 */
  async function save(label: string): Promise<void> {
    // 系统语音录入配的是 OpenAI 兼容服务时，说话人分离的转写接口就是同一台服务，
    // 顺手补齐地址，省得用户在两个地方各填一遍
    if (label === "录音设置" && draft.asr.source === "system" && systemStt?.provider === "openai-compatible") {
      if (systemStt.serverUrl) draft.asr.diarizeEndpoint = systemStt.serverUrl;
    }
    const ok = await saveModelConfig(draft);
    if (!ok) {
      notify("error", "配置保存失败，请确认已连接 OpenChamber 宿主");
      return;
    }
    dirty = false;
    // 回读归一化后的结果，让界面与落盘内容一致（如温度被夹到 0-2）。
    draft = cloneModelConfig(recordingModelConfig());
    applyDraft();
    notify("success", `${label}已保存`);
  }

  const unsubscribeModel = subscribeModelConfig(() => {
    if (dirty) return;
    draft = cloneModelConfig(recordingModelConfig());
    applyDraft();
  });
  const unsubscribeConnection = subscribeConnection(paintKey);
  // 纪要模型与提示词存在本地服务里：服务侧一变就刷新，但别覆盖用户正在编辑的草稿
  const unsubscribeMinutes = subscribeMinutesConfig(() => {
    if (!llmDirty && !promptsDirty) {
      llmDraft = minutesLlm();
      applyLlmDraft();
      promptsDraft = minutesPrompts();
      applyPromptsDraft();
    }
    paintLlmState();
  });

  onUnmount(() => {
    unsubscribeModel();
    unsubscribeConnection();
    unsubscribeMinutes();
  });

  paintStructure();
  paintKey();
  refreshLlmVisibility();
  paintLlmState();
  selectTab("record");
  if (draft.asr.source === "system") void refreshSystemAsr();
  // 打开设置页时再读一次：服务可能是进入本页之后才起来的
  void loadMinutesConfig();
  // 服务商清单来自 OpenCode 配置：读一次即可，用户加了新服务商可以点「检测服务商」
  void loadProviders();
}
