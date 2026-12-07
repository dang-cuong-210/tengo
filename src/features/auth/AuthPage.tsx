import { Link, useLocation, useNavigate } from "react-router-dom";
import { Form, Field } from "../../components/ui/Form";
import { authService } from "../../services/auth";
import { useState } from "react";
import { useAuth } from "../../app/providers/AuthProvider";
export function AuthPage() {
  const path = useLocation().pathname;
  const navigate = useNavigate();
  const { session } = useAuth();
  const [message, setMessage] = useState("");
  const register = path === "/register",
    forgot = path === "/forgot-password",
    reset = path === "/reset-password";
  const title = register
    ? "Bắt đầu hành trình của bạn"
    : forgot
      ? "Quên mật khẩu?"
      : reset
        ? "Đặt mật khẩu mới"
        : "Chào mừng trở lại";
  return (
    <main className="auth-page">
      <div className="auth-story">
        <Link className="wordmark" to="/dashboard">
          Tengo<span>天語</span>
        </Link>
        <div>
          <p className="eyebrow">YOUR PERSONAL LANGUAGE HUB</p>
          <h1>
            Mỗi ngôn ngữ.
            <br />
            Một chân trời mới.
          </h1>
          <p>Một không gian riêng, cho hành trình vượt qua những con chữ.</p>
          <div className="seal" aria-hidden="true">
            語
          </div>
        </div>
        <p>Beyond words.</p>
      </div>
      <section className="auth-card">
        <p className="eyebrow">TENGO · FOUNDATION</p>
        <h1>{title}</h1>
        <p>
          {forgot
            ? "Chúng tôi sẽ gửi đường dẫn khôi phục qua email."
            : "Dành một chút thời gian cho ngôn ngữ bạn yêu."}
        </p>
        {reset && !session ? (
          <p role="alert">
            Mở đường dẫn khôi phục trong email trước khi đặt lại mật khẩu.{" "}
            <Link to="/forgot-password">Gửi lại email</Link>
          </p>
        ) : (
          <Form
            key={path}
            submit={
              register
                ? "Tạo tài khoản"
                : forgot
                  ? "Gửi email khôi phục"
                  : reset
                    ? "Lưu mật khẩu mới"
                    : "Đăng nhập"
            }
            onSubmit={async (data) => {
              const email = String(data.get("email") ?? ""),
                password = String(data.get("password") ?? "");
              if (register) {
                const result = await authService.register(email, password);
                if (result.session) navigate("/onboarding");
                else
                  setMessage(
                    "Kiểm tra email để xác minh tài khoản, sau đó đăng nhập.",
                  );
              } else if (forgot) {
                await authService.forgot(email);
                setMessage(
                  "Nếu email hợp lệ, bạn sẽ nhận được hướng dẫn khôi phục.",
                );
              } else if (reset) {
                await authService.reset(password);
                sessionStorage.removeItem("tengo-recovery");
                navigate("/dashboard");
              } else {
                await authService.login(email, password);
                navigate("/dashboard");
              }
            }}
          >
            {!reset && <Field label="Email" name="email" type="email" />}
            {!forgot && (
              <>
                <Field label="Mật khẩu" name="password" type="password" />
                {(register || reset) && (
                  <small>
                    Ít nhất 12 ký tự. Dùng mật khẩu riêng cho tài khoản này.
                  </small>
                )}
              </>
            )}
          </Form>
        )}
        {message && (
          <p role="status" className="success">
            {message}
          </p>
        )}
        <div className="auth-links">
          <Link to={register ? "/login" : "/register"}>
            {register ? "Đã có tài khoản? Đăng nhập" : "Tạo tài khoản mới"}
          </Link>
          <Link to={forgot || reset ? "/login" : "/forgot-password"}>
            {forgot || reset ? "Về đăng nhập" : "Quên mật khẩu?"}
          </Link>
        </div>
      </section>
    </main>
  );
}
