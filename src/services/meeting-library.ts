import type { HistoryMeeting } from "../types";
import type { SegmentRecord } from "../types/persistence";
import { markPipelineSatisfied, storedStageCompletion } from "./ai-pipeline";
import { applyMeetingDetail, toHistoryEntry } from "./meeting-data";
import { loadMeetingSpeakerList } from "./speakers";
import { state } from "../state/meeting";
import { deleteMeeting, listMeetings, loadMeeting, loadSegments, saveMeeting } from "./repository";

/**
 * 会议记录库：读取本地数据库里的会议，并把它载入界面状态。
 *
 * 「最近历史会议」与「会议列表」共用这一条读取路径，
 * 载入后标记预处理为已完成——处理结果本来就在库里，不该再跑一遍。
 */

/** 单页读取的逐字记录条数：受宿主单次响应上限约束。 */
const SEGMENT_PAGE = 500;

export type StoredMeeting = HistoryMeeting;

/** 历史会议列表（按会议时间倒序）。失败时抛出 ServiceError，由页面展示原因。 */
export async function loadMeetingLibrary(limit = 100): Promise<StoredMeeting[]> {
  const meetings = await listMeetings(limit);
  return meetings.map(toHistoryEntry);
}

/** 逐字记录可能上千段：按页读回后合并。 */
async function loadAllSegments(meetingId: string, total: number): Promise<SegmentRecord[]> {
  const collected: SegmentRecord[] = [];
  for (let offset = 0; offset < total; offset += SEGMENT_PAGE) {
    const page = await loadSegments(meetingId, offset, SEGMENT_PAGE);
    collected.push(...page.segments);
    if (page.segments.length < SEGMENT_PAGE) break;
  }
  return collected;
}

/**
 * 删除一场会议及其全部子数据（名单、待办、录音、逐字记录）。
 * 录音文件由本地服务一并清理，界面侧不需要再管文件。
 */
export async function removeStoredMeeting(id: string): Promise<void> {
  await deleteMeeting(id);
}

/**
 * 把载入时补上的会议时间 / 地点写回记录库。
 *
 * 会议时间与地点是默认值（录音时间窗 / 「网络会议」）：库里还是空的时候按默认值补上
 * 之后写回去，「会议列表」里这一场与之后导出的会议纪要都不再显示「未填写」。
 * 库里本来就有值（含人工改过的）时这里什么都不做。
 */
async function persistDerivedDefaults(before: { meetingDate: string; location: string }): Promise<void> {
  if (state.date === before.meetingDate && state.location === before.location) return;
  try {
    await saveMeeting(state.id, { meetingDate: state.date, location: state.location });
  } catch {
    // 写不回去不影响这次载入：界面上已经是补好的会议时间与地点
  }
}

/** 载入一场会议的全部资料（基本信息、名单、待办、录音、逐字记录、发言人）。 */
export async function openStoredMeeting(id: string): Promise<{ title: string }> {
  const detail = await loadMeeting(id);
  const segments = await loadAllSegments(id, detail.segmentTotal);
  applyMeetingDetail(detail, segments);
  await persistDerivedDefaults(detail.meeting);
  // 发言人（声纹）单独存在一张表里：读不回来不该让「载入会议」整体失败
  const speakers = await loadMeetingSpeakerList(id).catch(() => []);
  // 按库里真实的处理进度还原后台步骤：没跑完的步骤不能被当成已完成，
  // 跑过的步骤也不会因为界面上没有而重跑一遍；最近一次处理记录用来还原每一步的
  // 真实产物与结论，回到这些页面时看到的是当时的处理结果
  markPipelineSatisfied(
    storedStageCompletion({
      segmentCount: segments.length,
      speakerCount: speakers.length,
      summary: detail.meeting.summary,
      processedAt: detail.meeting.processedAt,
    }),
    detail.latestRun?.steps ?? [],
  );
  return { title: detail.meeting.title || "未命名会议" };
}
