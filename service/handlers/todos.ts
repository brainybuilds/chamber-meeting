import type { ServiceContext } from "../context";
import { requireDb } from "../context";
import { listTodos, replaceTodos } from "../store";
import { asArray, asRecord, assertId } from "../values";
import { readTodoInput, toTodo } from "../types";
import { writableMeeting } from "./common";

/** 待办事项：全量替换，待办人按姓名解析到人员目录。 */
export function putTodosHandler(ctx: ServiceContext, rawId: string, body: unknown): unknown {
  const db = requireDb(ctx);
  const id = assertId(rawId, "会议 id");
  writableMeeting(db, id);
  const inputs = asArray(asRecord(body)?.todos)
    .map(readTodoInput)
    .filter((input) => input !== null);
  replaceTodos(db, id, inputs);
  return { todos: listTodos(db, id).map(({ row, ownerName }) => toTodo(row, ownerName)) };
}
