import { Outlet, Link, useOutletContext } from "react-router-dom";
import { useAuth } from "../../app/providers/AuthProvider";
import { useWorkspace } from "../../hooks/useWorkspace";
import type { Language } from "../../types/domain";
import { LibraryEmpty } from "./LibraryUI";
export interface LibraryContext {
  userId: string;
  workspaceId: string;
  language: Language;
  timezone: string;
}
export function useLibraryContext() {
  return useOutletContext<LibraryContext>();
}
export function LibraryLayout() {
  const { session } = useAuth();
  const { data } = useWorkspace();
  const language = data?.languages.find(
    (item) => item.id === data.settings.active_language_id && !item.is_archived,
  );
  if (!session || !data) return null;
  if (!language)
    return (
      <div className="library-page">
        <h1>Thư viện</h1>
        <LibraryEmpty
          title="Chọn một không gian học"
          text="Thư viện được sắp xếp riêng cho từng ngôn ngữ."
        >
          <Link className="button" to="/settings/languages">
            Quản lý ngôn ngữ
          </Link>
        </LibraryEmpty>
      </div>
    );
  const context = {
    userId: session.user.id,
    workspaceId: language.id,
    language,
    timezone: data.settings.timezone,
  };
  return (
    <div className="library-page">
      <Outlet key={`${session.user.id}:${language.id}`} context={context} />
    </div>
  );
}
