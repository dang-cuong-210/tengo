import { Link } from "react-router-dom";
import { useWorkspace, useWorkspaceAction } from "../../hooks/useWorkspace";
import { workspaceService } from "../../services/workspace";
import { Form, Field } from "../../components/ui/Form";
export function AccountPage() {
  const { data } = useWorkspace();
  const action = useWorkspaceAction(workspaceService.profile);
  return (
    <>
      <Link className="back-link" to="/settings">
        ← Cài đặt
      </Link>
      <header className="page-heading">
        <h1>Tài khoản</h1>
        <p>Bạn muốn Tengo gọi bạn là gì?</p>
      </header>
      <section className="card narrow">
        <Form
          key={data?.profile.id}
          onSubmit={(form) =>
            action.mutateAsync(String(form.get("display_name")))
          }
        >
          <Field
            name="display_name"
            label="Tên hiển thị"
            defaultValue={data?.profile.display_name}
          />
        </Form>
      </section>
    </>
  );
}
