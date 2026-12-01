import { notify } from "../openchamber/host";
import { describeServiceError } from "../openchamber/service";
import { state } from "../state/meeting";
import { picConversationText, picFileName } from "./meeting-text";
import { deliverToPic, loadPicStatus, serviceReady } from "./repository";

/**
 * 会议整理完成后自动投递到 PIC。
 *
 * 「会议产物也是个人材料」的落地：一场会整理完就顺手交给 PIC，不必每次再手工点一次。
 * 投到哪个目录、要不要自动投，都在本地服务的配置里（后台管理 → 服务与数据库），
 * 面板只负责把材料送过去。
 *
 * 失败不打断流程：会议本身已经保存好了，这里出问题只作为提示说出来，用户可以回到
 * 「获取会议文件」页手工补投一次。
 */
export async function autoDeliverToPic(): Promise<void> {
  // 服务不可用、没有可投递的内容、自动投递已关闭：都不是错误，安静跳过
  if (!serviceReady()) return;
  const text = picConversationText();
  if (!text.trim()) return;

  let status;
  try {
    status = await loadPicStatus();
  } catch {
    // 连配置都读不到就不投：自动流程不该在这时候弹错，手工投递仍会如实报错
    return;
  }
  if (!status.resolved.ready) {
    // 目标目录不可用是「用户需要知道」的事：说清楚它现在指的是哪儿
    notify("info", `会议没有投递到 PIC：${status.resolved.reason}`);
    return;
  }
  if (!status.autoDeliver) return;

  try {
    const record = await deliverToPic({
      name: picFileName(),
      meetingId: state.id,
      content: new Blob([text], { type: "text/markdown;charset=utf-8" }),
    });
    notify(
      record.written ? "success" : "info",
      record.written ? `已投递给 PIC：${record.name}` : "PIC 里已有这场会议的材料，未重复写入",
    );
  } catch (error) {
    notify("error", `投递给 PIC 失败 · ${describeServiceError(error)}；可在「获取会议文件」页重投`);
  }
}
