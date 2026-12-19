import { afterEach, expect, it, vi } from "vitest";
import { handlePolly } from "../../server/polly";

const env = {
  POLLY_API_KEY: "test-key",
  POLLY_API_BASE_URL: "https://polly.example.test",
  POLLY_MODEL: "vision-test",
};
const image = "data:image/jpeg;base64,AAAA";

function call(body: unknown, client = "test-client") {
  const req = {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "sec-fetch-site": "same-origin",
    },
    socket: { remoteAddress: client },
    async *[Symbol.asyncIterator]() {
      yield Buffer.from(JSON.stringify(body));
    },
  };
  const res = {
    status: 0,
    payload: "" as unknown,
    writeHead(status: number) {
      this.status = status;
    },
    end(payload: string) {
      this.payload = JSON.parse(payload);
    },
  };
  return handlePolly(
    req as unknown as Parameters<typeof handlePolly>[0],
    res as unknown as Parameters<typeof handlePolly>[1],
    env,
    "photo",
  ).then(() => res);
}

function upstream(objects: unknown[]) {
  return {
    ok: true,
    json: async () => ({
      choices: [{ message: { content: JSON.stringify({ objects }) } }],
    }),
  };
}

afterEach(() => vi.unstubAllGlobals());

it("点击未标注位置时把坐标交给模型并只保留离点击点最近的物品", async () => {
  const fetchMock = vi.fn().mockResolvedValue(
    upstream([
      { label: "sky", zh: "天空", sentence: "The sky is blue.", x: 0, y: 0, width: 0.2, height: 0.2 },
      { label: "window", zh: "窗户", sentence: "Open the window.", x: 0.4, y: 0.4, width: 0.2, height: 0.2 },
      { label: "roof", zh: "屋顶", sentence: "The roof is red.", x: 0.7, y: 0.6, width: 0.2, height: 0.2 },
    ]),
  );
  vi.stubGlobal("fetch", fetchMock);

  const res = await call({ image, point: { x: 0.5, y: 0.5 } }, "point-client");

  expect(res.status).toBe(200);
  expect(res.payload).toEqual({
    objects: [
      { label: "window", zh: "窗户", sentence: "Open the window.", x: 0.4, y: 0.4, width: 0.2, height: 0.2 },
    ],
  });
  const request = JSON.parse(
    String((fetchMock.mock.calls[0]?.[1] as { body: string }).body),
  );
  expect(request.max_tokens).toBe(500);
  expect(request.messages[0].content[0].text).toContain("x=0.500, y=0.500");
});

it("不接受超出范围的点击坐标", async () => {
  const fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);

  const res = await call({ image, point: { x: 1.2, y: 0.5 } }, "invalid-client");

  expect(res.status).toBe(400);
  expect(fetchMock).not.toHaveBeenCalled();
});
