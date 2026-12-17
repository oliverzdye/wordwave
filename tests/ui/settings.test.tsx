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
});
it("损坏的词表文件给出可操作提示，不展示解析器错误", async () => {
  const { repo, user } = await setup();
  await user.click(await screen.findByRole("link", { name: "词表与备份" }));
  await user.upload(
    screen.getByLabelText(/导入词表/),
    new File(["{broken json"], "words.json", { type: "application/json" }),
  );
  await screen.findByText(
    "词表文件无法识别，请检查文件，或直接粘贴单词创建词表。",
  );
  expect((await repo.read()).customLexicons).toHaveLength(1);
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});
it("清空本地内容需要再次确认，取消保留词库", async () => {
  const { repo, user } = await setup();
  await user.click(await screen.findByRole("link", { name: "词表与备份" }));
  await user.click(await screen.findByRole("button", { name: "清空本机数据" }));
  expect((await repo.read()).customLexicons).toHaveLength(1);
  await user.click(screen.getByRole("button", { name: "取消" }));
  expect((await repo.read()).customLexicons).toHaveLength(1);
});
it("粘贴词表后保存为自定义内容", async () => {
  const { repo, user } = await setup();
  await user.click(await screen.findByRole("link", { name: "词表与备份" }));
  await user.type(await screen.findByLabelText("词表名称"), "课堂练习");
  await user.type(screen.getByLabelText("单词与中文"), "cat = 猫\ndog = 狗");
  await user.click(screen.getByRole("button", { name: "保存词表" }));
  await screen.findByText("词表已保存，可以开始练习了。");
  expect(
    (await repo.read()).customLexicons.find((l) => l.title === "课堂练习")
      ?.entries,
  ).toHaveLength(2);
});
it("恢复备份先看摘要，取消不写入，确认才合并", async () => {
  const { parseBackup, serializeBackup } =
    await import("../../src/storage/backup");
  const { attempt, feedback } = await import("../fixtures/progress");
  const { repo, user } = await setup();
  const data = await repo.read();
  data.attempts = [attempt];
  data.sessions = [feedback];
  const json = serializeBackup(data);
  parseBackup(json);
  await user.click(await screen.findByRole("link", { name: "词表与备份" }));
  const input = await screen.findByLabelText("恢复学习备份");
  await user.upload(
    input,
    new File([json], "backup.json", { type: "application/json" }),
  );
  await screen.findByRole("dialog");
  expect((await repo.read()).attempts).toHaveLength(0);
  await user.click(screen.getByRole("button", { name: "取消" }));
  expect((await repo.read()).attempts).toHaveLength(0);
  await user.upload(
    input,
    new File([json], "backup2.json", { type: "application/json" }),
  );
  await screen.findByRole("dialog");
  await user.click(screen.getByRole("button", { name: "确认导入" }));
  await screen.findByText("导入完成，已有记录已保留。");
  expect((await repo.read()).attempts).toHaveLength(1);
});
it("分片备份必须齐全才能确认恢复，并提供每一份的下载入口", async () => {
  const { serializeBackupFiles } = await import("../../src/storage/backup");
  const { attempt, feedback } = await import("../fixtures/progress");
  const { repo, user } = await setup();
  const data = await repo.read();
  for (let i = 0; i < 6000; i++) {
    const event = {
      ...attempt,
      id: "large-event-" + i,
      sessionId: "large-session-" + i,
    };
    data.attempts.push(event);
    data.sessions.push({ ...feedback, id: event.sessionId, answers: [event] });
  }
  const files = serializeBackupFiles(data).map(
    (part) => new File([part.content], part.name, { type: "application/json" }),
  );
  await user.click(await screen.findByRole("link", { name: "词表与备份" }));
  const input = await screen.findByLabelText("恢复学习备份");
  await user.upload(input, files.slice(1));
  await screen.findByText(/备份文件不完整或已损坏/);
  expect((await repo.read()).attempts).toHaveLength(0);
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  await user.upload(input, files);
  await screen.findByRole("dialog");
  await user.click(screen.getByRole("button", { name: "确认导入" }));
  await screen.findByText("导入完成，已有记录已保留。", {}, { timeout: 5000 });
  expect((await repo.read()).attempts).toHaveLength(6000);
  await user.click(screen.getByRole("button", { name: "下载学习备份" }));
  expect(
    await screen.findAllByRole("button", { name: /下载第 \d+ \/ \d+ 份/ }),
  ).toHaveLength(files.length);
}, 10000);
