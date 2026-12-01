import type { Database } from "../db";
import { HttpError } from "../http";
import { ensureMeeting, getMeeting, getRecording } from "../store";
import type { MeetingRow, RecordingRow } from "../types";

/** 取会议，不存在时返回可定位的 404（读取用）。 */
export function meetingOr404(db: Database, id: string): MeetingRow {
  const meeting = getMeeting(db, id);
  if (!meeting) throw HttpError.notFound(`会议 ${id} 不存在`);
  return meeting;
}

/** 写入子资源前先保证会议行存在（写入用）。 */
export const writableMeeting = (db: Database, id: string): MeetingRow => ensureMeeting(db, id);

export function recordingOr404(db: Database, id: string): RecordingRow {
  const recording = getRecording(db, id);
  if (!recording) throw HttpError.notFound(`录音 ${id} 不存在`);
  return recording;
}
