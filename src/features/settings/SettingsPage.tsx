import { SpeechSettings } from "../speech/SpeechSettings";
import { ReminderSettings } from "./ReminderSettings";
import { Link } from "react-router-dom";
import { Languages, UserRound, ArrowUpRight, Download, FileUp, SlidersHorizontal } from "lucide-react";
import { Form } from "../../components/ui/Form";
import { useWorkspace, useWorkspaceAction } from "../../hooks/useWorkspace";
import { workspaceService } from "../../services/workspace";
import { authService } from "../../services/auth";
import type { Theme } from "../../types/domain";
import { ErrorNotice } from "../../components/feedback/Feedback";
import { useAuth } from "../../app/providers/AuthProvider";
import { readBackupRequest } from "../library/backupRequest";
function backupRequestLabel(value: string | undefined, timezone: string) {
  if (!value) return "Chưa ghi nhận";
  const options = {dateStyle: "short", timeStyle: "short", timeZone: timezone} as const;
  try { return new Intl.DateTimeFormat("vi-VN", options).format(new Date(value)); }
  catch { return new Intl.DateTimeFormat("vi-VN", {...options, timeZone: "UTC"}).format(new Date(value)) + " (UTC)"; }
}

export function SettingsPage() {
  const { data } = useWorkspace();
  const { session } = useAuth();
  const language = data?.languages.find(item => item.id === data.settings.active_language_id && !item.is_archived);
  const scope = session && language ? {userId: session.user.id, workspaceId: language.id} : null;
  const retention = data?.goals.find(goal => goal.language_id === language?.id)?.desired_retention;
  const timezone = data?.settings.timezone ?? "UTC";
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
        <section className="card stack" aria-labelledby="settings-backup-heading">
          <h2 id="settings-backup-heading">Sao lưu dữ liệu</h2>
          {scope && language ? <>
            <p className="muted">{language.name} · Lần yêu cầu tải gần nhất</p>
            <dl className="settings-backup-status">
              <div><dt>Thư viện JSON đầy đủ</dt><dd>{backupRequestLabel(readBackupRequest(scope, "knowledge"), timezone)}</dd></div>
              <div><dt>Lịch sử học FSRS</dt><dd>{backupRequestLabel(readBackupRequest(scope, "history"), timezone)}</dd></div>
            </dl>
            <small className="muted">Chỉ ghi nhận thao tác tải trên trình duyệt này, không xác nhận tệp đã được lưu. Hãy giữ cả hai tệp JSON ở nơi an toàn.</small>
          </> : <p className="muted">Chọn ngôn ngữ cần sao lưu.</p>}
          <Link className="settings-link" to="/library/export">
            <Download size={20} /> Xuất thư viện <ArrowUpRight size={18} />
          </Link>
          <Link className="settings-link" to="/library/history-export">
            <Download size={20} /> Sao lưu lịch sử học <ArrowUpRight size={18} />
          </Link>
          <Link className="settings-link" to="/library/restore">
            <FileUp size={20} /> Khôi phục thư viện JSON <ArrowUpRight size={18} />
          </Link>
          <Link className="settings-link" to="/library/history-restore">
            <FileUp size={20} /> Khôi phục lịch sử FSRS <ArrowUpRight size={18} />
          </Link>
        </section>
        <section className="card stack" aria-labelledby="settings-fsrs-heading">
          <h2 id="settings-fsrs-heading">Tùy chỉnh FSRS</h2>
          {language && retention !== undefined ? <>
            <p className="muted">{language.name} · Mục tiêu ghi nhớ</p>
            <strong>{new Intl.NumberFormat("vi-VN", {style: "percent", maximumFractionDigits: 2}).format(retention)}</strong>
            <Link className="settings-link" to={"/settings/languages?edit=" + encodeURIComponent(language.id)}>
              <SlidersHorizontal size={20} /> Điều chỉnh mức ghi nhớ <ArrowUpRight size={18} />
            </Link>
          </> : <Link className="settings-link" to="/settings/languages">
            <Languages size={20} /> Chọn ngôn ngữ <ArrowUpRight size={18} />
          </Link>}
        </section>
        <section className="card stack" aria-labelledby="settings-offline-heading">
          <h2 id="settings-offline-heading">Ôn ngoại tuyến</h2>
          <p className="muted">Lưu bộ ôn từ Xuất thư viện hoặc mở tệp JSON. Có thể thêm Tengo Offline vào màn hình chính; hãy chuẩn bị và kiểm tra bộ ôn trong chính biểu tượng đó trước khi mất mạng. Không cập nhật FSRS khi ngoại tuyến.</p>
          <a className="settings-link" href="/offline/index.html">
            <Download size={20} /> Mở trang ôn ngoại tuyến <ArrowUpRight size={18} />
          </a>
        </section>
        <ReminderSettings />
        <SpeechSettings
          languages={data?.languages ?? []}
          activeId={data?.settings.active_language_id}
        />
        <section className="card stack">
          <h2>Sắp ra mắt</h2>
          {["AI Tutor", "Thông báo trực tiếp"].map(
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
