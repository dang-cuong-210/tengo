import { libraryScope, result } from "./libraryScope";
import { libraryIdSchema } from "../lib/validation/knowledge";

export const bulkActions = {
  level: "Đổi cấp độ",
  add_topic: "Thêm vào chủ đề",
  remove_topic: "Bỏ khỏi chủ đề",
  add_tag: "Gắn tag",
  remove_tag: "Bỏ tag",
  favorite: "Thêm yêu thích",
  unfavorite: "Bỏ yêu thích",
  remember: "Đánh dấu đã nhớ",
  relearn: "Học lại",
} as const;
export type BulkAction = keyof typeof bulkActions;
export const bulkLimit = 1000;
export function needsTarget(action: BulkAction) {
  return (
    action === "level" || action.endsWith("_topic") || action.endsWith("_tag")
  );
}
export async function bulkKnowledgeEdit(
  workspaceId: string,
  ids: string[],
  action: BulkAction,
  target: string,
) {
  if (
    !ids.length ||
    ids.length > bulkLimit ||
    new Set(ids).size !== ids.length ||
    !Object.hasOwn(bulkActions, action)
  ) {
    throw new Error("Lựa chọn không hợp lệ");
  }
  const { client, languageId } = await libraryScope(workspaceId);
  return result(
    await client.rpc("bulk_knowledge_edit", {
      p_language_id: languageId,
      p_ids: ids.map((id) => libraryIdSchema.parse(id)),
      p_action: action,
      p_target: needsTarget(action) ? libraryIdSchema.parse(target) : null,
    }),
  );
}
