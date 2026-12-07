import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { vi, it, expect } from "vitest";
import { Form, Field } from "./Form";
it("submits labeled form data and exposes network errors with a retryable form", async () => {
  const action = vi
    .fn()
    .mockRejectedValueOnce(new Error("private stack"))
    .mockResolvedValueOnce(undefined);
  render(
    <Form onSubmit={action}>
      <Field label="Tên hiển thị" name="name" />
    </Form>,
  );
  await userEvent.type(screen.getByLabelText("Tên hiển thị"), "Mai");
  await userEvent.click(screen.getByRole("button"));
  expect(await screen.findByRole("alert")).not.toHaveTextContent(
    "private stack",
  );
  await userEvent.click(screen.getByRole("button"));
  expect(await screen.findByRole("status")).toHaveTextContent("Đã hoàn tất");
  expect(action).toHaveBeenCalledTimes(2);
  expect(action.mock.calls[0][0].get("name")).toBe("Mai");
});
