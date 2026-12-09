import { Outlet, Link } from "react-router-dom";
import { Settings } from "lucide-react";
import { Suspense } from "react";
import { Loading } from "../../components/feedback/Feedback";
import {
  Navigation,
  Wordmark,
  WorkspaceSelector,
} from "../../components/navigation/Navigation";
export function AppLayout() {
  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">
        Đến nội dung
      </a>
      <aside className="sidebar">
        <Wordmark />
        <p className="tagline">Beyond words.</p>
        <p className="eyebrow">KHÔNG GIAN CỦA BẠN</p>
        <WorkspaceSelector />
        <Navigation />
        <div className="sidebar-foot">
          <span>天語</span>
          <p>
            Little steps.
            <br />
            New worlds.
          </p>
          <small>TENGO · PHASE 01</small>
        </div>
      </aside>
      <header className="mobile-header">
        <Wordmark />
        <WorkspaceSelector />
        <Link to="/settings" aria-label="Cài đặt">
          <Settings size={22} />
        </Link>
      </header>
      <main id="main-content" className="main-content">
        <Suspense fallback={<Loading />}>
          <Outlet />
        </Suspense>
      </main>
      <Navigation mobile />
    </div>
  );
}
