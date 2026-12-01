import type { ServiceContext } from "../context";
import { registerStoredFile } from "../exports";
import { HttpError } from "../http";
import {
  activateTemplate,
  appendTemplateChunk,
  finishTemplateUpload,
  listTemplates,
  removeTemplate,
  renderActiveTemplate,
  startTemplateUpload,
  templateFileInfo,
} from "../minutes-template";
import { asInt, asRecord, asString, assertId } from "../values";

/**
 * 会议纪要模板接口。
 *
 * 模板文件由服务保管（数据目录下），面板只做清单展示、上传与选用；
 * 上传按分片送，避免撞上宿主单次请求体的上限（与导出下载同一套做法）。
 */

/** 模板清单：每份带上占位符与正文预览，面板不用自己解析 docx。 */
export function listTemplatesHandler(ctx: ServiceContext): unknown {
  return listTemplates(ctx);
}

/** 开始上传一份模板。 */
export function postTemplateStartHandler(ctx: ServiceContext, body: unknown): unknown {
  const record = asRecord(body) ?? {};
  const name = asString(record.name).trim();
  const sizeBytes = asInt(record.size, -1);
  if (!name) throw HttpError.badRequest("缺少模板文件名");
  return startTemplateUpload(ctx, name, sizeBytes);
}

/** 追加一片模板内容。 */
export function putTemplateChunkHandler(_ctx: ServiceContext, rawId: string, body: unknown): unknown {
  const id = assertId(rawId, "上传 id");
  const record = asRecord(body) ?? {};
  const seq = asInt(record.seq, -1);
  if (seq < 0) throw HttpError.badRequest("缺少分片序号 seq");
  const data = asString(record.data);
  if (!data) throw HttpError.badRequest("缺少分片内容 data");
  return appendTemplateChunk(id, seq, data);
}

/** 收尾：校验并落盘，新上传的模板直接设为启用。 */
export function postTemplateFinishHandler(ctx: ServiceContext, rawId: string): unknown {
  const id = assertId(rawId, "上传 id");
  return finishTemplateUpload(ctx, id);
}

/** 启用某一份模板。 */
export function putTemplateActiveHandler(ctx: ServiceContext, rawId: string): unknown {
  const id = assertId(rawId, "模板 id");
  return activateTemplate(ctx, id);
}

/** 删除模板。 */
export function deleteTemplateHandler(ctx: ServiceContext, rawId: string): unknown {
  const id = assertId(rawId, "模板 id");
  return removeTemplate(ctx, id);
}

/** 下载模板本体：登记一次性下载地址，让用户拿回 Word 里改。 */
export function postTemplateExportHandler(ctx: ServiceContext, rawId: string): unknown {
  const id = assertId(rawId, "模板 id");
  const info = templateFileInfo(ctx, id);
  return registerStoredFile(
    ctx,
    info.name.toLowerCase().endsWith(".docx") ? info.name : `${info.name}.docx`,
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    info.path,
    info.size,
  );
}

/**
 * 用当前启用的模板渲染一份会议纪要；没有启用模板时返回 null，面板回退到内置排版。
 *
 * 除了 docx 本体，服务端还把同一份模板画好的 PDF 一并送回（`pdfBase64`）：
 * 两边都出自模板自己的版式，因此 PDF 与 Word 里看到的一致。画不出来时它是 null，
 * 面板沿用内置排版。
 */
export function postTemplateRenderHandler(ctx: ServiceContext, body: unknown): unknown {
  const record = asRecord(body) ?? {};
  const result = renderActiveTemplate(ctx, record.values);
  if (!result) return { rendered: null };
  return {
    rendered: {
      name: result.name,
      templateId: result.template.id,
      sizeBytes: result.sizeBytes,
      base64: result.base64,
      pdfBase64: result.pdf ? result.pdf.toString("base64") : null,
    },
  };
}
