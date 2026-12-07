import { Component, type ReactNode } from "react";
import { errorMessage } from "../../services/errors";
export function Loading() {
  return (
    <div className="status" role="status">
      Đang chuẩn bị không gian học…
    </div>
  );
}
export function ErrorNotice({
  error,
  retry,
}: {
  error: unknown;
  retry?: () => void;
}) {
  return (
    <div className="error" role="alert">
      <p>{errorMessage(error)}</p>
      {retry && <button onClick={retry}>Thử lại</button>}
    </div>
  );
}
export class ErrorBoundary extends Component<
  { children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? (
      <div className="status">
        <h1>Đã xảy ra lỗi</h1>
        <p>Vui lòng tải lại trang để thử lại.</p>
        <button onClick={() => location.reload()}>Tải lại</button>
      </div>
    ) : (
      this.props.children
    );
  }
}
