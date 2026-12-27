import {
  BrowserRouter,
  Routes,
  Route,
  Navigate,
  Outlet,
  Link,
  useLocation,
} from "react-router-dom";
import { useAuth } from "../providers/AuthProvider";
import { useWorkspace } from "../../hooks/useWorkspace";
import { Loading, ErrorNotice } from "../../components/feedback/Feedback";
import { configured } from "../../lib/supabase/client";
import { AppLayout } from "../layouts/AppLayout";
import { lazy, Suspense } from "react";
const AuthPage = lazy(() =>
  import("../../features/auth/AuthPage").then((module) => ({
    default: module.AuthPage,
  })),
);
const CallbackPage = lazy(() =>
  import("../../features/auth/CallbackPage").then((module) => ({
    default: module.CallbackPage,
  })),
);
const Dashboard = lazy(() =>
  import("../../features/dashboard/Dashboard").then((module) => ({
    default: module.Dashboard,
  })),
);
const Onboarding = lazy(() =>
  import("../../features/onboarding/Onboarding").then((module) => ({
    default: module.Onboarding,
  })),
);
const SettingsPage = lazy(() =>
  import("../../features/settings/SettingsPage").then((module) => ({
    default: module.SettingsPage,
  })),
);
const AccountPage = lazy(() =>
  import("../../features/settings/AccountPage").then((module) => ({
    default: module.AccountPage,
  })),
);
const LanguagesPage = lazy(() =>
  import("../../features/languages/LanguagesPage").then((module) => ({
    default: module.LanguagesPage,
  })),
);
const TagManager = lazy(() => import("../../features/library/MetadataManager"));
const Library = lazy(() => import("../../features/library/Library"));
const LibraryLayout = lazy(() =>
  import("../../features/library/LibraryLayout").then((module) => ({
    default: module.LibraryLayout,
  })),
);
const CategoryView = lazy(() => import("../../features/library/CategoryView"));
const KnowledgeDetail = lazy(
  () => import("../../features/library/KnowledgeDetail"),
);
const KnowledgeEditor = lazy(
  () => import("../../features/library/KnowledgeEditor"),
);
const KnowledgeRestore = lazy(() => import("../../features/library/KnowledgeRestore"));
const KnowledgeExport = lazy(() => import("../../features/library/KnowledgeExport"));
const StudyHistoryExport = lazy(() => import("../../features/library/StudyHistoryExport"));
const StudyHistoryRestore = lazy(() => import("../../features/library/StudyHistoryRestore"));
const KnowledgeImport = lazy(() => import("../../features/library/KnowledgeImport"));
const CollectionsView = lazy(() =>
  import("../../features/library/CollectionsView").then((module) => ({
    default: module.CollectionsView,
  })),
);
const CollectionView = lazy(() =>
  import("../../features/library/CollectionsView").then((module) => ({
    default: module.CollectionView,
  })),
);
const Practice = lazy(() => import("../../features/practice/Practice"));
const SpeakingPractice = lazy(() => import("../../features/practice/SpeakingPractice"));
const DifficultPractice = lazy(() => import("../../features/practice/DifficultPractice"));
const ExamHistory = lazy(() => import("../../features/practice/ExamHistory"));
import AiTutor from "../../features/ai-tutor/AiTutor";
const Statistics = lazy(() => import("../../features/statistics/Statistics"));
import { ThemeSync } from "../providers/ThemeSync";
function Protected() {
  const { session, loading, failed } = useAuth();
  if (loading) return <Loading />;
  if (failed)
    return (
      <div className="status">
        <ErrorNotice error={new Error()} retry={() => location.reload()} />
        <Link to="/login">Đăng nhập lại</Link>
      </div>
    );
  if (!session) return <Navigate to="/login" replace />;
  if (sessionStorage.getItem("tengo-recovery") === "1")
    return <Navigate to="/reset-password" replace />;
  return <WorkspaceGuard />;
}
function WorkspaceGuard() {
  const query = useWorkspace();
  const location = useLocation();
  if (query.isPending) return <Loading />;
  if (query.error)
    return (
      <div className="status">
        <ErrorNotice error={query.error} retry={() => void query.refetch()} />
        <Link to="/login">Về đăng nhập</Link>
      </div>
    );
  if (!query.data.profile.display_name && location.pathname !== "/onboarding")
    return <Navigate to="/onboarding" replace />;
  return (
    <>
      <ThemeSync />
      <Outlet />
    </>
  );
}
function MissingConfiguration() {
  return (
    <main className="setup-page">
      <div className="wordmark">
        <img className="brand-image" src="/tengo-brand.png" width={436} height={159} alt="Tengo" />
      </div>
      <p className="eyebrow">BEYOND WORDS.</p>
      <h1>
        Không gian học của bạn,
        <br />
        sắp sẵn sàng.
      </h1>
      <p>Ứng dụng cần kết nối Supabase để bảo vệ và đồng bộ dữ liệu.</p>
      <section className="card">
        <h2>Thiết lập môi trường</h2>
        <ol>
          <li>
            Sao chép <code>.env.example</code> thành <code>.env.local</code>.
          </li>
          <li>
            Điền <code>VITE_SUPABASE_URL</code> và{" "}
            <code>VITE_SUPABASE_PUBLISHABLE_KEY</code>.
          </li>
          <li>
            Chạy migration trên Supabase thử nghiệm, cấu hình Auth redirect
            URLs.
          </li>
          <li>Khởi động lại Vite.</li>
        </ol>
        <p>Hướng dẫn đầy đủ nằm trong README của dự án.</p>
      </section>
    </main>
  );
}
export function Router() {
  if (!configured) return <MissingConfiguration />;
  return (
    <BrowserRouter>
      <Suspense fallback={<Loading />}>
        <Routes>
          <Route path="/" element={<Navigate to="/dashboard" replace />} />
          {["login", "register", "forgot-password", "reset-password"].map(
            (p) => (
              <Route key={p} path={p} element={<AuthPage key={p} />} />
            ),
          )}
          <Route path="/auth/callback" element={<CallbackPage />} />
          <Route element={<Protected />}>
            <Route path="/onboarding" element={<Onboarding />} />
            <Route element={<AppLayout />}>
              <Route path="/dashboard" element={<Dashboard />} />
              <Route
                path="/library"
                element={
                  <Suspense fallback={<Loading />}>
                    <LibraryLayout />
                  </Suspense>
                }
              >
                <Route index element={<Library />} />
                <Route path="new" element={<KnowledgeEditor />} />
                <Route path="import" element={<KnowledgeImport />} />
                <Route path="export" element={<KnowledgeExport />} />
                <Route path="history-export" element={<StudyHistoryExport />} />
                <Route path="history-restore" element={<StudyHistoryRestore />} />
                <Route path="restore" element={<KnowledgeRestore />} />
                <Route path="items/:id/edit" element={<KnowledgeEditor />} />
                <Route path="category/:kind" element={<CategoryView />} />
                <Route path="items/:id" element={<KnowledgeDetail />} />
                <Route path="tags" element={<TagManager key="tags" />} />
                <Route
                  path="levels"
                  element={<TagManager key="levels" type="levels" />}
                />
                <Route
                  path="topics"
                  element={<TagManager key="topics" type="topics" />}
                />
                <Route path="collections" element={<CollectionsView />} />
                <Route path="collections/:id" element={<CollectionView />} />
              </Route>
              <Route path="/practice" element={<Practice />} />
              <Route path="/practice/speaking" element={<SpeakingPractice />} />
              <Route path="/practice/difficult" element={<DifficultPractice />} />
              <Route path="/practice/history" element={<ExamHistory />} />
              <Route path="/ai-tutor" element={<AiTutor />} />
              <Route path="/statistics" element={<Statistics />} />
              <Route path="/settings" element={<SettingsPage />} />
              <Route path="/settings/languages" element={<LanguagesPage />} />
              <Route path="/settings/account" element={<AccountPage />} />
            </Route>
          </Route>
          <Route
            path="*"
            element={
              <main className="status">
                <h1>404 · Không tìm thấy trang</h1>
                <Link to="/dashboard">Về Dashboard</Link>
              </main>
            }
          />
        </Routes>
      </Suspense>
    </BrowserRouter>
  );
}
