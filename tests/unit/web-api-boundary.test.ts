import type { IncomingMessage, ServerResponse } from "node:http";
import { expect, it, vi, afterEach } from "vitest";
import { handleFeedArt } from "../../server/feed-art";
import { handlePolly } from "../../server/polly";

const env = {
  POLLY_API_KEY: "mock",
  POLLY_API_BASE_URL: "https://example.test",
  POLLY_MODEL: "mock",
  POLLY_IMAGE_MODEL: "mock",
};

function call(contentType: string, text: string, detail = false) {
  const req = {
    method: "POST",
    headers: { "content-type": contentType },
    socket: { remoteAddress: "example" },
    async *[Symbol.asyncIterator]() {
      yield Buffer.from(text);
    },
  } as unknown as IncomingMessage;
  const response = {
    code: 0,
    body: "",
    writeHead(code: number) {
      this.code = code;
      return this;
    },
    end(value?: string) {
      this.body = value ?? "";
    },
  };
  const res = response as unknown as ServerResponse;
  return (
    detail ? handlePolly(req, res, env, "detail") : handleFeedArt(req, res, env)
  ).then(() => response);
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("接口只接收 JSON，拒绝损坏或非 JSON 的请求时不调用外部服务", async () => {
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  for (const detail of [true, false]) {
    expect((await call("application/jsonp", "{}", detail)).code).toBe(403);
    expect(
      (await call("application/json; charset=utf-8", "{", detail)).code,
    ).toBe(400);
  }
  expect(fetch).not.toHaveBeenCalled();
});

it("例句请求异常不会将网关内容写进日志或页面响应", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValue(new Response("mock private payload", { status: 503 })),
  );
  const res = await call(
    "application/json",
    JSON.stringify({ word: "bird", meaning: "鸟" }),
    true,
  );
  expect(res.code).toBe(502);
  expect(res.body).toContain("例句暂时无法加载");
  expect(res.body).not.toContain("mock private payload");
  expect(log.mock.calls.flat().join(" ")).not.toContain("mock private payload");
});

it("仅在服务端启用后允许 Android 内置页面预检和提交，不放开其他跨站请求", async () => {
  const origin = "https://appassets.androidplatform.net";
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  async function send(method: string, site: string, enabled: boolean) {
    const req = {
      method,
      headers: {
        origin: site,
        "sec-fetch-site": "cross-site",
        "access-control-request-method": "POST",
        "content-type": "application/json",
      },
    };
    const res = {
      headers: new Map<string, string>(),
      status: 0,
      setHeader(name: string, value: string) {
        this.headers.set(name, value);
      },
      writeHead(status: number) {
        this.status = status;
        return this;
      },
      end() {},
    };
    await handlePolly(
      req as unknown as IncomingMessage,
      res as unknown as ServerResponse,
      { POLLY_ALLOW_ANDROID_WEBVIEW: String(enabled) },
      "photo",
    );
    return res;
  }
  expect((await send("OPTIONS", origin, false)).status).toBe(405);
  expect((await send("POST", origin, false)).status).toBe(403);
  const preflight = await send("OPTIONS", origin, true);
  expect(preflight.status).toBe(204);
  expect(preflight.headers.get("Access-Control-Allow-Origin")).toBe(origin);
  // The request reaches the normal configuration check, without real credentials.
  expect((await send("POST", origin, true)).status).toBe(503);
  const other = await send("POST", origin + ".example.test", true);
  expect(other.status).toBe(403);
  expect(other.headers.size).toBe(0);
  expect(fetch).not.toHaveBeenCalled();
});
