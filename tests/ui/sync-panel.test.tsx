import { expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SyncPanel } from "../../src/features/sync/SyncPanel";
import type { useWords } from "../../src/app/AppProvider";

type SyncPanelState = Pick<
  ReturnType<typeof useWords>,
  | "supabaseReady"
  | "authUser"
  | "lastSyncAt"
  | "syncStatus"
  | "syncError"
  | "passwordRecovery"
  | "signUp"
  | "signIn"
  | "resetPassword"
  | "updatePassword"
  | "signOut"
  | "syncNow"
>;

let mockState: SyncPanelState;

vi.mock("../../src/app/AppProvider", () => ({
  useWords: () => mockState,
}));

function setup(overrides: Partial<SyncPanelState> = {}) {
  const actions = {
    signUp: vi.fn().mockResolvedValue(undefined),
    signIn: vi.fn().mockResolvedValue(undefined),
    resetPassword: vi.fn().mockResolvedValue(undefined),
    updatePassword: vi.fn().mockResolvedValue(undefined),
    signOut: vi.fn().mockResolvedValue(undefined),
    syncNow: vi.fn().mockResolvedValue(undefined),
  };
  mockState = {
    supabaseReady: true,
    authUser: null,
    lastSyncAt: null,
    syncStatus: "idle",
    syncError: null,
    passwordRecovery: false,
    ...actions,
    ...overrides,
  };
  render(<SyncPanel />);
  return { user: userEvent.setup(), ...actions };
}

it("登录时提交去除首尾空格的邮箱和密码", async () => {
  const { user, signIn, signUp } = setup();
  await user.type(screen.getByLabelText("邮箱"), "  learner@example.com  ");
  await user.type(screen.getByLabelText("密码"), "password123");
  await user.click(screen.getByRole("button", { name: "登录并同步" }));
  expect(signIn).toHaveBeenCalledWith("learner@example.com", "password123");
  expect(signUp).not.toHaveBeenCalled();
});

it("注册确认密码不一致时提示且不提交", async () => {
  const { user, signUp, signIn } = setup();
  await user.click(screen.getByRole("button", { name: "注册" }));
  await user.type(screen.getByLabelText("邮箱"), "new@example.com");
  await user.type(screen.getByLabelText("密码"), "password123");
  await user.type(screen.getByLabelText("确认密码"), "password124");
  await user.click(screen.getByRole("button", { name: "注册并登录" }));
  expect(await screen.findByText("两次输入的密码不一致。")).toBeVisible();
  expect(signUp).not.toHaveBeenCalled();
  expect(signIn).not.toHaveBeenCalled();
});

it("注册成功时提交邮箱和一致的密码", async () => {
  const { user, signUp, signIn } = setup();
  await user.click(screen.getByRole("button", { name: "注册" }));
  await user.type(screen.getByLabelText("邮箱"), "new@example.com");
  await user.type(screen.getByLabelText("密码"), "password123");
  await user.type(screen.getByLabelText("确认密码"), "password123");
  await user.click(screen.getByRole("button", { name: "注册并登录" }));
  expect(signUp).toHaveBeenCalledWith("new@example.com", "password123");
  expect(signIn).not.toHaveBeenCalled();
});

it("忘记密码提交邮箱并展示统一提示", async () => {
  const { user, resetPassword } = setup();
  await user.click(screen.getByRole("button", { name: "忘记密码？" }));
  await user.type(screen.getByLabelText("邮箱"), "learner@example.com");
  await user.click(screen.getByRole("button", { name: "发送重设邮件" }));
  expect(resetPassword).toHaveBeenCalledWith("learner@example.com");
  expect(
    await screen.findByText("如果该邮箱可以重设密码，我们会发送一封邮件，请查收。"),
  ).toBeVisible();
});

it("已登录时可立即同步并退出登录", async () => {
  const { user, syncNow, signOut } = setup({
    authUser: { id: "user-1", email: "learner@example.com" },
    syncStatus: "synced",
  });
  expect(screen.getByText("learner@example.com")).toBeVisible();
  await user.click(screen.getByRole("button", { name: "立即同步" }));
  await waitFor(() => expect(syncNow).toHaveBeenCalledOnce());
  expect(await screen.findByText("学习记录已同步。")).toBeVisible();
  await user.click(screen.getByRole("button", { name: "退出登录" }));
  await waitFor(() => expect(signOut).toHaveBeenCalledOnce());
});

it("同步冲突时显示本机备份入口并暂停手动同步", async () => {
  setup({
    authUser: { id: "user-1", email: "learner@example.com" },
    syncStatus: "conflict",
  });
  expect(screen.getByText("数据冲突，已暂停自动同步")).toBeVisible();
  expect(
    screen.getByRole("button", { name: "前往下载本机备份" }),
  ).toBeVisible();
  expect(screen.getByRole("button", { name: "立即同步" })).toBeDisabled();
});

it("密码恢复流程可提交新密码并显示成功提示", async () => {
  const { user, updatePassword } = setup({ passwordRecovery: true });
  await user.type(screen.getByLabelText("新密码"), "newpassword123");
  await user.type(screen.getByLabelText("再次输入新密码"), "newpassword123");
  await user.click(screen.getByRole("button", { name: "保存新密码" }));
  expect(updatePassword).toHaveBeenCalledWith("newpassword123");
  expect(
    await screen.findByText("密码已重设，学习记录会继续自动同步。"),
  ).toBeVisible();
});
