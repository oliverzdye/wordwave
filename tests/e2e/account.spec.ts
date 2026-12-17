import { expect, test, type Page, type Route } from "@playwright/test";

const PASSWORD = "wordtide-e2e-only-password";
const GUEST_LIST = "游客原词表";
const ACCOUNT_A_LIST = "A账号专属词表";

interface Account {
  id: string;
  email: string;
}

interface SyncDocument {
  user_id: string;
  content: {
    schemaVersion: number;
    snapshot: {
      customLexicons: { title: string }[];
    };
  };
  revision: number;
  updated_at: string;
}

const accountA: Account = {
  id: "11111111-1111-4111-8111-111111111111",
  email: "account-a@example.test",
};
const accountB: Account = {
  id: "22222222-2222-4222-8222-222222222222",
  email: "account-b@example.test",
};

function fakeJwt(account: Account, expiresAt: number) {
  const encode = (value: object) =>
    Buffer.from(JSON.stringify(value)).toString("base64url");
  return [
    encode({ alg: "HS256", typ: "JWT" }),
    encode({
      sub: account.id,
      email: account.email,
      aud: "authenticated",
      role: "authenticated",
      iat: expiresAt - 3600,
      exp: expiresAt,
    }),
    "e2e-signature",
  ].join(".");
}

function session(account: Account) {
  const now = new Date().toISOString();
  const expiresAt = Math.floor(Date.now() / 1000) + 3600;
  const user = {
    id: account.id,
    aud: "authenticated",
    role: "authenticated",
    email: account.email,
    email_confirmed_at: now,
    phone: "",
    app_metadata: { provider: "email", providers: ["email"] },
    user_metadata: {},
    identities: [],
    created_at: now,
    updated_at: now,
  };
  return {
    access_token: fakeJwt(account, expiresAt),
    token_type: "bearer",
    expires_in: 3600,
    expires_at: expiresAt,
    refresh_token: `e2e-refresh-${account.id}`,
    user,
  };
}

function fulfillJson(route: Route, status: number, value: unknown) {
  return route.fulfill({
    status,
    contentType: "application/json",
    body: JSON.stringify(value),
  });
}

function managedList(page: Page, title: string) {
  return page.locator(".lexicon-manager").getByText(title, { exact: true });
}

async function createList(page: Page, title: string, words: string) {
  await page.getByLabel("词表名称", { exact: true }).fill(title);
  await page.getByLabel("单词与中文", { exact: true }).fill(words);
  await page.getByRole("button", { name: "保存词表", exact: true }).click();
  await expect(managedList(page, title)).toBeVisible();
  await expect(page.getByLabel("词表名称", { exact: true })).toHaveValue("");
}

async function register(page: Page, account: Account) {
  await page.getByRole("button", { name: "注册", exact: true }).click();
  await page.getByLabel("邮箱", { exact: true }).fill(account.email);
  await page.getByLabel("密码", { exact: true }).fill(PASSWORD);
  await page.getByLabel("确认密码", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "注册并登录", exact: true }).click();
  await expect(page.locator(".sync-panel strong")).toHaveText(account.email);
}

async function login(page: Page, account: Account) {
  await page.getByRole("button", { name: "登录", exact: true }).click();
  await page.getByLabel("邮箱", { exact: true }).fill(account.email);
  await page.getByLabel("密码", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "登录并同步", exact: true }).click();
  await expect(page.locator(".sync-panel strong")).toHaveText(account.email);
}

async function logout(page: Page, account: Account) {
  await page.getByRole("button", { name: "退出登录", exact: true }).click();
  await expect(page.getByLabel("邮箱", { exact: true })).toBeVisible();
  await expect(page.locator(".sync-panel")).not.toContainText(account.email);
  await expect(page.locator(".local-badge")).toHaveText("游客模式 · 记录保存在本机");
}

test("游客词表随注册上传，账号数据隔离且重新登录后恢复", async ({
  page,
}, testInfo) => {
  test.skip(
    testInfo.project.name !== "chrome-desktop",
    "账号流程仅在 chrome-desktop 运行",
  );

  const documents = new Map<string, SyncDocument>();
  const uploads: SyncDocument[] = [];
  const unexpectedRequests: string[] = [];

  await page.route(
    /https?:\/\/[^/]*\.supabase\.co(?:\/|$)/,
    async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      const method = request.method();

      if (url.pathname.endsWith("/auth/v1/signup") && method === "POST") {
        const body = request.postDataJSON() as {
          email?: string;
          password?: string;
        };
        const account = [accountA, accountB].find(
          (candidate) =>
            candidate.email === body.email && body.password === PASSWORD,
        );
        if (!account)
          return fulfillJson(route, 400, { message: "Invalid test signup" });
        return fulfillJson(route, 200, session(account));
      }

      if (
        url.pathname.endsWith("/auth/v1/token") &&
        url.searchParams.get("grant_type") === "password" &&
        method === "POST"
      ) {
        const body = request.postDataJSON() as {
          email?: string;
          password?: string;
        };
        const account = [accountA, accountB].find(
          (candidate) =>
            candidate.email === body.email && body.password === PASSWORD,
        );
        if (!account)
          return fulfillJson(route, 400, {
            error: "invalid_grant",
            error_description: "Invalid login credentials",
          });
        return fulfillJson(route, 200, session(account));
      }

      if (url.pathname.endsWith("/auth/v1/logout") && method === "POST")
        return route.fulfill({ status: 204, body: "" });

      if (url.pathname.endsWith("/rest/v1/sync_documents")) {
        const userId = url.searchParams.get("user_id")?.replace(/^eq\./, "");

        if (method === "GET") {
          const document = userId ? documents.get(userId) : undefined;
          return fulfillJson(
            route,
            200,
            document
              ? [
                  {
                    content: document.content,
                    revision: document.revision,
                    updated_at: document.updated_at,
                  },
                ]
              : [],
          );
        }

        if (method === "POST") {
          const document = request.postDataJSON() as SyncDocument;
          if (documents.has(document.user_id))
            return fulfillJson(route, 409, {
              code: "23505",
              message: "duplicate key value violates unique constraint",
            });
          documents.set(document.user_id, structuredClone(document));
          uploads.push(structuredClone(document));
          return fulfillJson(route, 201, [{ revision: document.revision }]);
        }

        if (method === "PATCH") {
          const document = request.postDataJSON() as SyncDocument;
          const current = userId ? documents.get(userId) : undefined;
          const baseRevision = Number(
            url.searchParams.get("revision")?.replace(/^eq\./, ""),
          );
          if (
            !current ||
            current.user_id !== document.user_id ||
            current.revision !== baseRevision ||
            document.revision !== baseRevision + 1
          )
            return fulfillJson(route, 200, []);
          documents.set(document.user_id, structuredClone(document));
          uploads.push(structuredClone(document));
          return fulfillJson(route, 200, [{ revision: document.revision }]);
        }
      }

      unexpectedRequests.push(`${method} ${url.pathname}`);
      return fulfillJson(route, 500, { message: "Unmocked Supabase request" });
    },
  );

  await page.goto("/#progress/data");
  await expect(
    page.getByRole("heading", { name: "账号与云端同步", exact: true }),
  ).toBeVisible();
  await expect(page.locator(".local-badge")).toHaveText("游客模式 · 记录保存在本机");

  await createList(page, GUEST_LIST, "apple = 苹果\nfriend = 朋友");

  await register(page, accountA);
  await expect
    .poll(() =>
      uploads.some(
        (upload) =>
          upload.user_id === accountA.id &&
          upload.content.snapshot.customLexicons.some(
            (lexicon) => lexicon.title === GUEST_LIST,
          ),
      ),
    )
    .toBe(true);
  const guestUpload = uploads.find((upload) => upload.user_id === accountA.id);
  expect(guestUpload).toMatchObject({ user_id: accountA.id, revision: 1 });
  expect(guestUpload?.content.schemaVersion).toBeGreaterThanOrEqual(1);
  expect(
    guestUpload?.content.snapshot.customLexicons.map((lexicon) => lexicon.title),
  ).toContain(GUEST_LIST);
  await expect(page.locator(".sync-status")).toHaveText("学习记录已同步");
  await expect(page.locator(".local-badge")).toHaveText("已登录 · 学习记录已同步");

  await createList(page, ACCOUNT_A_LIST, "orbit = 轨道");
  await expect(page.locator(".sync-status")).toHaveText("有记录等待同步");
  await expect
    .poll(() =>
      uploads.some(
        (upload) =>
          upload.user_id === accountA.id &&
          upload.revision === 2 &&
          upload.content.snapshot.customLexicons.some(
            (lexicon) => lexicon.title === ACCOUNT_A_LIST,
          ),
      ),
    )
    .toBe(true);
  await expect(page.locator(".sync-status")).toHaveText("学习记录已同步");

  await logout(page, accountA);
  await register(page, accountB);
  await expect
    .poll(() =>
      uploads.some(
        (upload) =>
          upload.user_id === accountB.id &&
          upload.content.snapshot.customLexicons.some(
            (lexicon) => lexicon.title === GUEST_LIST,
          ),
      ),
    )
    .toBe(true);
  await expect(page.locator(".sync-status")).toHaveText("学习记录已同步");
  await expect(managedList(page, GUEST_LIST)).toBeVisible();
  await expect(managedList(page, ACCOUNT_A_LIST)).toHaveCount(0);

  await logout(page, accountB);
  await login(page, accountA);
  await expect(page.locator(".sync-status")).toHaveText("学习记录已同步");
  await expect(managedList(page, ACCOUNT_A_LIST)).toBeVisible();
  await expect(managedList(page, GUEST_LIST)).toBeVisible();
  expect(unexpectedRequests).toEqual([]);
});
