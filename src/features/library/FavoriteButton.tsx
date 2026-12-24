import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Star } from "lucide-react";
import { knowledgeService } from "../../services/knowledge";
import type { KnowledgeItem } from "../../types/knowledge";
import { useLibraryContext } from "./LibraryLayout";

export function FavoriteButton({ item, compact = false }: { item: KnowledgeItem; compact?: boolean }) {
  const { userId, workspaceId } = useLibraryContext();
  const cache = useQueryClient();
  const favorite = Boolean(item.favorite_at);
  const label = favorite ? "Bỏ yêu thích" : "Yêu thích";
  const mutation = useMutation({
    mutationFn: () => knowledgeService.setFavorite(workspaceId, item.id, !favorite),
    onSuccess: async () => {
      await Promise.all([
        cache.invalidateQueries({ queryKey: ["library", userId, workspaceId] }),
        cache.invalidateQueries({ queryKey: ["practice", userId, workspaceId] }),
      ]);
    },
  });
  return (
    <span className={compact ? "favorite-control favorite-compact" : "favorite-control"}>
      <button type="button" title={label} aria-label={compact ? label + ": " + item.title : label}
        aria-pressed={favorite} aria-busy={mutation.isPending} disabled={mutation.isPending}
        onClick={() => mutation.mutate()}>
        <Star size={18} aria-hidden="true" fill={favorite ? "currentColor" : "none"} />
        {!compact && (mutation.isPending ? "Đang lưu…" : label)}
      </button>
      {mutation.isError && <small role="alert" className="error">Không thể lưu. Thử lại.</small>}
    </span>
  );
}
