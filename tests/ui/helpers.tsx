import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import App from "../../src/app/App";
import { openRepository } from "../../src/storage/repository";
import { parseLexicon } from "../../src/content/schema";
import { fixture } from "../fixtures/lexicon";
import { providedBook } from "../fixtures/provided";
export async function setup() {
  window.location.hash = "#progress";
  const repo = await openRepository(crypto.randomUUID());
  await repo.importLexicon(parseLexicon(fixture));
  render(
    <App
      repository={repo}
      catalog={[
        {
          ...providedBook,
          readiness: "pending",
          lexiconUrl: null,
          contentVersion: null,
        },
      ]}
    />,
  );
  await screen.findByRole("heading", { name: /^我的$/ });
  return { repo, user: userEvent.setup() };
}
export async function openSelectedUnits(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole("link", { name: /^练习$/ }));
  await user.click(await screen.findByRole("button", { name: "单元练习" }));
}

export async function pickLibrary(user: ReturnType<typeof userEvent.setup>, title: string, unit?: string) {
  await user.click(await screen.findByRole("link", { name: /^刷词$/ }));
  await user.click(await screen.findByRole("button", { name: "更换词库或单元" }));
  await user.click(await screen.findByRole("button", { name: title }));
  if (unit) await user.click(await screen.findByRole("button", { name: unit }));
}

export async function openFixtureUnits(user: ReturnType<typeof userEvent.setup>) {
  await pickLibrary(user, "我的生活词表");
  await openSelectedUnits(user);
}

export async function begin() {
  const ctx = await setup();
  await openFixtureUnits(ctx.user);
  await ctx.user.click(await screen.findByRole("button", { name: "开始练习" }));
  await screen.findByLabelText("输入英文");
  return ctx;
}
