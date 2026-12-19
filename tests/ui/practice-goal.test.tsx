import { it, expect } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import { setup } from "./helpers";
it("练习页提供折叠的每日练习量，并写回本地记录", async () => {
  const { repo, user } = await setup();
  await user.click(screen.getByRole("link", { name: /^练习$/ }));
  await user.click(await screen.findByText("每日目标", { exact: true }));
  expect(
    screen.getByRole("group", { name: "每日练习量" }),
  ).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "增加每日练习量" }));
  await waitFor(async () =>
    expect((await repo.read()).preferences.dailyGoal).toBe(11),
  );
  await user.click(screen.getByRole("button", { name: "20 个" }));
  await waitFor(async () =>
    expect((await repo.read()).preferences.dailyGoal).toBe(20),
  );
  const custom = screen.getByLabelText("自定义每日练习量");
  await user.clear(custom);
  await user.type(custom, "37");
  await waitFor(async () =>
    expect((await repo.read()).preferences.dailyGoal).toBe(37),
  );
});
