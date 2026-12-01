import { access, getSettings, getSystemAsr, health, putSettings, status } from "./handlers/system";
import { deleteMeetingHandler, getMeetingHandler, listMeetingsHandler, putMeetingHandler } from "./handlers/meetings";
import { getParticipantsHandler, putParticipantsHandler } from "./handlers/participants";
import { deleteSegmentsHandler, getSegmentsHandler, postSegmentsHandler } from "./handlers/transcript";
import { putTodosHandler } from "./handlers/todos";
import { postRunHandler } from "./handlers/processing";
import {
  abortUploadHandler,
  deleteRecordingHandler,
  finishUploadHandler,
  listRecordingsHandler,
  putChunkHandler,
  startRecordingHandler,
} from "./handlers/recordings";
import {
  captureStatusHandler,
  pauseCaptureHandler,
  pollCaptureHandler,
  recordingAudioHandler,
  resumeCaptureHandler,
  startCaptureHandler,
  stopCaptureHandler,
} from "./handlers/capture";
import {
  asrStopHandler,
  transcribeCancelHandler,
  transcribeStartHandler,
  transcribeStatusHandler,
} from "./handlers/asr";
import {
  deleteVoiceprintHandler,
  learnVoiceprintHandler,
  listSpeakersHandler,
  listVoiceprintsHandler,
  putSpeakersHandler,
  rematchSpeakersHandler,
  voiceprintStatsHandler,
} from "./handlers/speakers";
import { diarizeCancelHandler, diarizeStartHandler, diarizeStatusHandler } from "./handlers/diarize";
import { getLlmModels, getLlmProviders, postLlmTest, postMinutesGenerate, postMinutesRender } from "./handlers/minutes";
import {
  deleteTemplateHandler,
  listTemplatesHandler,
  postTemplateExportHandler,
  postTemplateFinishHandler,
  postTemplateRenderHandler,
  postTemplateStartHandler,
  putTemplateActiveHandler,
  putTemplateChunkHandler,
} from "./handlers/minutes-template";
import {
  postExportFinishHandler,
  postExportStartHandler,
  postRecordingExportHandler,
  putExportChunkHandler,
} from "./handlers/exports";
import { getPicHandler, postPicDeliverHandler, postPicFinishHandler, putPicChunkHandler } from "./handlers/pic";
import type { Route } from "./http";

/**
 * 服务 API。
 *
 * 服务只监听 127.0.0.1，访问路径有两条：扩展方式走宿主的 postMessage 代理，
 * 独立访问时面板由本服务托管、同源直连。写入都设计成幂等或全量替换，
 * 便于面板在失败后重试。
 */
export function createRoutes(): Route[] {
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
      handler: (ctx) => putTemplateChunkHandler(ctx.service, ctx.params.templateId, ctx.body),
    },
    {
      method: "POST",
      pattern: "/minutes/templates/:templateId/finish",
      handler: (ctx) => postTemplateFinishHandler(ctx.service, ctx.params.templateId),
    },
    {
      method: "PUT",
      pattern: "/minutes/templates/:templateId/active",
      handler: (ctx) => putTemplateActiveHandler(ctx.service, ctx.params.templateId),
    },
    {
      method: "DELETE",
      pattern: "/minutes/templates/:templateId",
      handler: (ctx) => deleteTemplateHandler(ctx.service, ctx.params.templateId),
    },
    {
      method: "POST",
      pattern: "/minutes/templates/:templateId/export",
      handler: (ctx) => postTemplateExportHandler(ctx.service, ctx.params.templateId),
    },
    { method: "POST", pattern: "/minutes/templates/render", handler: (ctx) => postTemplateRenderHandler(ctx.service, ctx.body) },

    { method: "GET", pattern: "/meetings", handler: (ctx) => listMeetingsHandler(ctx.service, ctx.query) },
    { method: "PUT", pattern: "/meetings/:id", handler: (ctx) => putMeetingHandler(ctx.service, ctx.params.id, ctx.body) },
    { method: "GET", pattern: "/meetings/:id", handler: (ctx) => getMeetingHandler(ctx.service, ctx.params.id) },
    { method: "DELETE", pattern: "/meetings/:id", handler: (ctx) => deleteMeetingHandler(ctx.service, ctx.params.id) },

    {
      method: "GET",
      pattern: "/meetings/:id/participants",
      handler: (ctx) => getParticipantsHandler(ctx.service, ctx.params.id),
    },
    {
      method: "PUT",
      pattern: "/meetings/:id/participants",
      handler: (ctx) => putParticipantsHandler(ctx.service, ctx.params.id, ctx.body),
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
      handler: (ctx) => rematchSpeakersHandler(ctx.service, ctx.params.id, ctx.body),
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
      handler: (ctx) => startRecordingHandler(ctx.service, ctx.params.id, ctx.body),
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
      handler: (ctx) => recordingAudioHandler(ctx.service, ctx.params.recordingId, ctx.query),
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
      handler: (ctx) => postRecordingExportHandler(ctx.service, ctx.params.recordingId, ctx.body),
    },

    // 投递到 PIC：会议材料落进 PIC 的 inbox/conversations（与导出下载同一套分片通道）
    { method: "GET", pattern: "/pic", handler: (ctx) => getPicHandler(ctx.service) },
    { method: "POST", pattern: "/pic/deliver", handler: (ctx) => postPicDeliverHandler(ctx.service, ctx.body) },
    { method: "PUT", pattern: "/pic/deliver/:deliveryId/chunks", handler: (ctx) => putPicChunkHandler(ctx.service, ctx.params.deliveryId, ctx.body) },
    { method: "POST", pattern: "/pic/deliver/:deliveryId/finish", handler: (ctx) => postPicFinishHandler(ctx.service, ctx.params.deliveryId) },

    { method: "PUT", pattern: "/uploads/:uploadId", handler: (ctx) => putChunkHandler(ctx.service, ctx.params.uploadId, ctx.body) },
    { method: "POST", pattern: "/uploads/:uploadId/finish", handler: (ctx) => finishUploadHandler(ctx.service, ctx.params.uploadId) },
    { method: "DELETE", pattern: "/uploads/:uploadId", handler: (ctx) => abortUploadHandler(ctx.service, ctx.params.uploadId, ctx.body) },
  ];
}
