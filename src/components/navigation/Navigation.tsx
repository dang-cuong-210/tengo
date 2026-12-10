import { NavLink, Link, useNavigate } from "react-router-dom";
import { useId } from "react";
import {
  House,
  Library,
  BookOpen,
  Sparkles,
  ChartNoAxesCombined,
  Settings,
} from "lucide-react";
import { useWorkspace, useWorkspaceAction } from "../../hooks/useWorkspace";
import { workspaceService } from "../../services/workspace";
import { ErrorNotice } from "../feedback/Feedback";
export const destinations = [
  { to: "/dashboard", label: "Home", desktop: "Dashboard", Icon: House },
  { to: "/library", label: "Library", desktop: "Library", Icon: Library },
  { to: "/practice", label: "Practice", desktop: "Practice", Icon: BookOpen },
  { to: "/ai-tutor", label: "AI Tutor", desktop: "AI Tutor", Icon: Sparkles },
  {
    to: "/statistics",
    label: "Stats",
    desktop: "Statistics",
    Icon: ChartNoAxesCombined,
  },
];
export function Wordmark() {
  return (
    <Link className="wordmark" to="/dashboard" aria-label="Tengo — Dashboard">
      Tengo<span>天語</span>
    </Link>
  );
}
export function WorkspaceSelector() {
  const id = useId();
  const navigate = useNavigate();
  const navigate = useNavigate();
  const { data } = useWorkspace();
  const action = useWorkspaceAction((id: string) =>
    workspaceService.settings({ active_language_id: id || null }),
  );
  return (
    <div className="workspace-select">
      <label className="sr-only" htmlFor={id}>
        Ngôn ngữ đang học
      </label>
      <select
        id={id}
        value={data?.settings.active_language_id ?? ""}
        disabled={action.isPending}
        onChange={(e) => {
          if (e.target.value === "__manage_languages") navigate("/settings/languages");
          else if (e.target.value === "__add_language") navigate("/settings/languages?add=1");
          else action.mutate(e.target.value);
        }}
      >
        <option value="" disabled>
          Chọn ngôn ngữ
        </option>
        {data?.languages
          .filter((l) => !l.is_archived)
          .map((l) => (
            <option value={l.id} key={l.id}>
              {l.native_name} · {l.name}
            </option>
          ))}
        <option value="__add_language">＋ Thêm ngôn ngữ</option>
        <option value="__manage_languages">⚙ Quản lý ngôn ngữ</option>
        <option value="__manage__">＋ Thêm / quản lý ngôn ngữ</option>
      </select>
      {action.error && <ErrorNotice error={action.error} />}
    </div>
  );
}
export function Navigation({ mobile = false }: { mobile?: boolean }) {
  return (
    <nav
      aria-label={mobile ? "Điều hướng di động" : "Điều hướng chính"}
      className={mobile ? "bottom-nav" : "side-nav"}
    >
      {destinations.map(({ to, label, desktop, Icon }) => (
        <NavLink to={to} key={to}>
          <Icon size={20} />
          <span>{mobile ? label : desktop}</span>
        </NavLink>
      ))}
      {!mobile && (
        <NavLink to="/settings">
          <Settings size={20} />
          Settings
        </NavLink>
      )}
    </nav>
  );
}
