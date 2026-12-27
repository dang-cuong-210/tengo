import { SpeechSettings } from "../speech/SpeechSettings";
import { Link } from "react-router-dom";
import { Languages, UserRound, ArrowUpRight, Download, FileUp } from "lucide-react";
import { Form } from "../../components/ui/Form";
import { useWorkspace, useWorkspaceAction } from "../../hooks/useWorkspace";
import { workspaceService } from "../../services/workspace";
import { authService } from "../../services/auth";
import type { Theme } from "../../types/domain";
import { ErrorNotice } from "../../components/feedback/Feedback";
export function SettingsPage() {
  const { data } = useWorkspace();
  const theme = useWorkspaceAction(workspaceService.theme);
  return (
    <>
      <header className="page-heading">
        <h1>Cài đặt</h1>
        <p>Một không gian phù hợp với bạn.</p>
      </header>
      <div className="settings-grid">
        <section className="card stack">
          <h2>Không gian cá nhân</h2>
          <Link className="settings-link" to="/settings/account">
            <UserRound size={20} />
            Tài khoản
            <ArrowUpRight size={18} />
          </Link>
          <Link className="settings-link" to="/settings/languages">
            <Languages size={20} />
            Ngôn ngữ & mục tiêu
            <ArrowUpRight size={18} />
          </Link>
          <label>
            Giao diện
            <select
              value={data?.settings.theme ?? "system"}
              disabled={theme.isPending}
              onChange={(e) => theme.mutate(e.target.value as Theme)}
            >
              <option value="system">Theo hệ thống</option>
              <option value="light">Sáng</option>
              <option value="dark">Tối</option>
            </select>
          </label>
          {theme.error && <ErrorNotice error={theme.error} />}
          <Form submit="Đăng xuất" onSubmit={() => authService.logout()}>
            <p className="muted">Cài đặt được đồng bộ với tài khoản.</p>
          </Form>
        </section>
        <section className="card stack">
          <h2>Sao lưu dữ liệu</h2>
          <Link className="settings-link" to="/library/export">
            <Download size={20} /> Xuất thư viện <ArrowUpRight size={18} />
          </Link>
          <Link className="settings-link" to="/library/history-export">
            <Download size={20} /> Sao lưu lịch sử học <ArrowUpRight size={18} />
          </Link>
          <Link className="settings-link" to="/library/history-restore">
            <FileUp size={20} /> Kiểm tra bản sao FSRS <ArrowUpRight size={18} />
          </Link>
        </section>
        <SpeechSettings
          languages={data?.languages ?? []}
          activeId={data?.settings.active_language_id}
        />
        <section className="card stack">
          <h2>Sắp ra mắt</h2>
          {["Tùy chỉnh FSRS", "AI Tutor", "Thông báo", "Khôi phục lịch sử FSRS"].map(
            (s) => (
              <div className="future-row" key={s}>
                <span>{s}</span>
                <small>Đang phát triển</small>
              </div>
            ),
          )}
        </section>
      </div>
    </>
  );
}
