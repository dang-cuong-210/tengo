import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { authService } from "../../services/auth";
import { Loading, ErrorNotice } from "../../components/feedback/Feedback";
export function CallbackPage() {
  const navigate = useNavigate();
  const [error, setError] = useState<unknown>(null);
  useEffect(() => {
    let alive = true;
    authService
      .callback()
      .then(() => {
        if (alive)
          navigate(
            new URLSearchParams(location.search).get("next") ===
              "reset-password" || sessionStorage.getItem("tengo-recovery")
              ? "/reset-password"
              : "/dashboard",
            { replace: true },
          );
      })
      .catch((e) => {
        if (alive) setError(e);
      });
    return () => {
      alive = false;
    };
  }, [navigate]);
  return error ? (
    <main className="status">
      <ErrorNotice error={error} />
      <a href="/login">Về đăng nhập</a>
    </main>
  ) : (
    <Loading />
  );
}
