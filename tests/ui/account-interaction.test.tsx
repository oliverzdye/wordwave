import { expect, it, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { useWords } from "../../src/app/AppProvider";
import {
  AuthPage,
  AccountHome,
  AccountStudentsPage,
} from "../../src/features/parent/ParentAuthPanel";

vi.mock("../../src/app/AppProvider", () => ({ useWords: vi.fn() }));

function setup(overrides = {}) {
  const state = {
    go: vi.fn(),
    parentSignIn: vi.fn(),
    parentSendCode: vi.fn(),
    parentCheckRegister: vi.fn().mockResolvedValue(false),
    ...overrides,
  };
  vi.mocked(useWords).mockReturnValue(
    state as unknown as ReturnType<typeof useWords>,
  );
  return state;
}

it("无效输入给出聚焦提示，不能注册时不会发送验证码或提交", async () => {
  const state = setup();
  render(<AuthPage />);
  fireEvent.click(screen.getByRole("button", { name: "登录并同步" }));
  expect(screen.getByRole("alert")).toHaveTextContent("请输入 11 位手机号");
  expect(screen.getByLabelText("手机号")).toHaveFocus();
  fireEvent.change(screen.getByLabelText("手机号"), {
    target: { value: "13811116666" },
  });
  fireEvent.click(screen.getByRole("button", { name: "登录并同步" }));
  expect(screen.getByLabelText("验证码")).toHaveFocus();
  fireEvent.click(screen.getByRole("button", { name: "注册" }));
  expect(await screen.findByText(/暂未开放注册/)).toBeVisible();
  expect(screen.queryByRole("button", { name: "获取验证码" })).toBeNull();
  expect(state.parentSendCode).not.toHaveBeenCalled();
  expect(state.parentSignIn).not.toHaveBeenCalled();
});

it("账号页隐藏完整手机号，切换未完成时不能进入练习", async () => {
  const choose = vi.fn().mockResolvedValue(undefined);
  setup({
    parentUser: { id: 9, phone: "13811116666" },
    parentStudents: [
      { id: 1, nickName: "小树" },
      { id: 2, nickName: "小花" },
    ],
    parentStudentId: 1,
    parentSelectStudent: choose,
  });
  render(
    <>
      <AccountHome />
      <AccountStudentsPage />
    </>,
  );
  expect(screen.getByText("138****6666")).toBeVisible();
  expect(document.body.textContent).not.toContain("13811116666");
  fireEvent.click(screen.getByRole("button", { name: /小花/ }));
  expect(choose).toHaveBeenCalledWith(2);
  expect(screen.getByRole("button", { name: /开始学习/ })).toBeDisabled();
  expect(await screen.findByRole("status")).toHaveTextContent("已切换学员");
});

it("同步异常仅在家长登录时显示，点击重试调用统一同步入口", async () => {
  const retryParentSync = vi.fn().mockResolvedValue(undefined);
  setup({
    parentUser: { id: 3, nickName: "家长" },
    parentStudents: [],
    syncError: "词库更新失败，请联网后重试。",
    retryParentSync,
  });
  render(<AccountHome />);
  fireEvent.click(screen.getByRole("button", { name: "重新同步" }));
  expect(retryParentSync).toHaveBeenCalledOnce();
  expect(await screen.findByText("词库更新失败，请联网后重试。")).toBeVisible();
});
