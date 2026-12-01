import type { ViewId, ViewMount } from "../types";
import { mountAiStagePage } from "./ai-stage";
import { mountContentPage } from "./content";
import { mountFilesPage } from "./files";
import { mountMeetingsPage } from "./meetings";
import { mountPeoplePage } from "./people";
import { mountRecordPage } from "./record";
import { mountSettingsPage } from "./settings";
import { mountStartPage } from "./start";

/** 视图注册表：Shell 只认这个表，新增页面在此登记。 */
export const VIEWS: Record<ViewId, ViewMount> = {
  start: mountStartPage,
  record: mountRecordPage,
  audio: (ctx) => mountAiStagePage(ctx, "audio"),
  people: mountPeoplePage,
  minutes: (ctx) => mountAiStagePage(ctx, "minutes"),
  content: mountContentPage,
  output: (ctx) => mountAiStagePage(ctx, "output"),
  files: mountFilesPage,
  meetings: mountMeetingsPage,
  settings: mountSettingsPage,
};
