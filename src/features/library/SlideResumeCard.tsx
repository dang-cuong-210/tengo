import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { ArrowRight, Bookmark } from "lucide-react";
import { knowledgeService } from "../../services/knowledge";
import { useLibraryContext } from "./LibraryLayout";
import { clearSlideResume, readSlideResume } from "./slideResume";
import { slideSource } from "./slideNavigation";

export function SlideResumeCard() {
  const { userId, workspaceId, language } = useLibraryContext();
  const scope = { userId, workspaceId };
  const [resume, setResume] = useState(() => readSlideResume(scope));
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const refresh = () => setResume(readSlideResume({ userId, workspaceId }));
    window.addEventListener("storage", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      window.removeEventListener("storage", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, [userId, workspaceId]);
  const query = useQuery({
    queryKey: ["library", userId, workspaceId, "slide-resume", resume?.itemId],
    queryFn: () => knowledgeService.get(workspaceId, resume!.itemId),
    enabled: !!resume,
    staleTime: 15000,
    retry: false,
  });
  const item = query.data;
  if (!resume || !item || query.isError || item.deleted_at || item.memorized_at ||
    item.user_id !== userId || item.language_id !== workspaceId) return null;
  const source = slideSource(resume.returnTo);
  if (!source || (source.type === "items" && (source.filters.favorite && !item.favorite_at ||
      !!source.kind && source.kind !== item.kind))) return null;
  return <section className="card slide-resume-card" aria-label="Vị trí đọc gần nhất">
    <div className="slide-resume-info">
      <Bookmark size={20} aria-hidden="true" />
      <div><small>Tiếp tục xem</small><strong lang={language.language_code}>{item.title}</strong></div>
    </div>
    <div className="slide-resume-actions">
      <Link className="button primary" to={`/library/items/${item.id}`}
        state={{ libraryReturn: resume.returnTo, librarySlideIds: resume.ids, librarySlideResume: true }}>
        Tiếp tục <ArrowRight size={16} aria-hidden="true" />
      </Link>
      <button type="button" aria-label="Bỏ vị trí đã lưu" onClick={() => {
        if (clearSlideResume(scope)) { setResume(undefined); setFailed(false); }
        else setFailed(true);
      }}>Bỏ vị trí</button>
    </div>
    {failed && <p role="alert">Chưa xóa được vị trí trên thiết bị.</p>}
  </section>;
}
