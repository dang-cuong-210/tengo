import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, RotateCcw } from "lucide-react";
import { knowledgeService } from "../../services/knowledge";
import type { KnowledgeItem } from "../../types/knowledge";
import { useLibraryContext } from "./LibraryLayout";

export function MemorizeButton({ item, compact = false }: { item: KnowledgeItem; compact?: boolean }) {
  const { userId, workspaceId } = useLibraryContext();
  const cache = useQueryClient();
  const remembered = Boolean(item.memorized_at);
  const label = remembered ? "Học lại" : "Đã nhớ";
  const mutation = useMutation({
    mutationFn: () => knowledgeService.setMemorized(workspaceId, item.id, !remembered),
    onSuccess: async () => {
      await Promise.all([
        cache.invalidateQueries({ queryKey: ["library", userId, workspaceId] }),
        cache.invalidateQueries({ queryKey: ["practice", userId, workspaceId] }),
      ]);
    },
  });
  return (
    <span className={compact ? "remember-control remember-compact" : "remember-control"}>
      <button type="button" title={label} aria-label={compact ? label + ": " + item.title : label}
        disabled={mutation.isPending} aria-busy={mutation.isPending} onClick={() => mutation.mutate()}>
        {remembered ? <RotateCcw size={18} aria-hidden="true" /> : <CheckCircle2 size={18} aria-hidden="true" />}
        {!compact && (mutation.isPending ? "Đang lưu…" : label)}
      </button>
      {mutation.isError && <small role="alert" className="error">Không thể lưu. Thử lại.</small>}
    </span>
  );
}
