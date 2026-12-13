import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  ArrowUp,
  ArrowDown,
  Plus,
  ArchiveRestore,
  Archive,
} from "lucide-react";
import { useWorkspace, useWorkspaceAction } from "../../hooks/useWorkspace";
import { workspaceService } from "../../services/workspace";
import { LanguageForm } from "./LanguageForm";
import { ErrorNotice } from "../../components/feedback/Feedback";
import { useQueryClient } from "@tanstack/react-query";
export function LanguagesPage() {
  const { data } = useWorkspace();
  const cache = useQueryClient();
  const [params, setParams] = useSearchParams();
  const [editor, setEditor] = useState<string | null>(null);
  const adding = params.get("add") === "1";
  function changeEditor(next: string | null) {
    setEditor(next === "new" ? null : next);
    if (next === "new" || params.has("add")) {
      setParams(
        (previous) => {
          const updated = new URLSearchParams(previous);
          if (next === "new") updated.set("add", "1");
          else updated.delete("add");
          return updated;
        },
        { replace: true },
      );
    }
  }
  const archive = useWorkspaceAction(
    ({ id, value }: { id: string; value: boolean }) =>
      workspaceService.archive(id, value),
  );
  const reorder = useWorkspaceAction(workspaceService.reorder);
  if (!data) return null;
  const active = data.languages.filter((l) => !l.is_archived);
  async function move(id: string, offset: number) {
    const ids = active.map((l) => l.id);
    const i = ids.indexOf(id);
    [ids[i], ids[i + offset]] = [ids[i + offset], ids[i]];
    reorder.mutate(ids);
  }
  return (
    <>
      <Link className="back-link" to="/settings">
        ← Cài đặt
      </Link>
      <header className="page-heading">
        <h1>Ngôn ngữ của bạn</h1>
        <p>Mỗi ngôn ngữ là một cánh cửa. Sắp xếp hành trình theo ý bạn.</p>
      </header>
      <button
        className="primary"
        onClick={() => changeEditor(adding ? null : "new")}
      >
        <Plus size={18} />
        Thêm ngôn ngữ
      </button>
      {adding && (
        <section className="card editor">
          <h2>Workspace mới</h2>
          <LanguageForm
            onSave={async (l, g) => {
              await workspaceService.add(l, g);
              changeEditor(null);
              await dataRefresh();
            }}
          />
          <button className="text-button" onClick={() => changeEditor(null)}>
            Hủy
          </button>
        </section>
      )}
      {archive.error && <ErrorNotice error={archive.error} />}
      {reorder.error && <ErrorNotice error={reorder.error} />}
      <div className="stack language-list">
        {!active.length && (
          <p className="card">
            Chưa có workspace hoạt động. Thêm hoặc khôi phục ngôn ngữ bên dưới.
          </p>
        )}
        {data.languages.map((l) => (
          <section className="card language-card" key={l.id}>
            <div className="language-card-heading">
              <div className="language-glyph">{l.native_name.slice(0, 2)}</div>
              <div>
                <h2>{l.name}</h2>
                <p>
                  {l.native_name} ·{" "}
                  {l.proficiency_level || "Chưa chọn trình độ"}{" "}
                  {l.is_archived ? "· Đã lưu trữ" : ""}
                </p>
              </div>
            </div>
            {!adding && editor === l.id ? (
              <>
                <LanguageForm
                  language={{
                    ...l,
                    proficiency_level: l.proficiency_level ?? "",
                  }}
                  goals={data.goals.find((g) => g.language_id === l.id)}
                  onSave={async (language, goals) => {
                    await workspaceService.edit(l.id, language, goals);
                    changeEditor(null);
                    await dataRefresh();
                  }}
                />
                <button
                  className="text-button"
                  onClick={() => changeEditor(null)}
                >
                  Hủy
                </button>
              </>
            ) : (
              <div className="language-actions">
                <button onClick={() => changeEditor(l.id)}>Chỉnh sửa</button>
                <button
                  disabled={archive.isPending}
                  onClick={() =>
                    archive.mutate({ id: l.id, value: !l.is_archived })
                  }
                >
                  {l.is_archived ? (
                    <ArchiveRestore size={17} />
                  ) : (
                    <Archive size={17} />
                  )}
                  {l.is_archived ? "Khôi phục" : "Lưu trữ"}
                </button>
                {!l.is_archived && (
                  <>
                    <button
                      aria-label={`Đưa ${l.name} lên`}
                      disabled={reorder.isPending || active[0]?.id === l.id}
                      onClick={() => void move(l.id, -1)}
                    >
                      <ArrowUp size={18} />
                    </button>
                    <button
                      aria-label={`Đưa ${l.name} xuống`}
                      disabled={reorder.isPending || active.at(-1)?.id === l.id}
                      onClick={() => void move(l.id, 1)}
                    >
                      <ArrowDown size={18} />
                    </button>
                  </>
                )}
              </div>
            )}
          </section>
        ))}
      </div>
    </>
  );
  async function dataRefresh() {
    await cache.invalidateQueries({ queryKey: ["workspace"] });
  }
}
