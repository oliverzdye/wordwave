import { afterEach, expect, it, vi } from "vitest";
import { registerPwa } from "../../src/pwa/register";
class Worker extends EventTarget {
  state = "installed";
  postMessage = vi.fn();
}
class Registration extends EventTarget {
  active = new Worker();
  installing: Worker | null = null;
  waiting: Worker | null = null;
  update = vi.fn().mockResolvedValue(undefined);
}
class Container extends EventTarget {
  controller: Worker | null = new Worker();
  registration = new Registration();
  register = vi.fn().mockResolvedValue(this.registration);
}
const disposers: Array<() => void> = [];
afterEach(() => {
  disposers.splice(0).forEach((dispose) => dispose());
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
async function setup(container = new Container()) {
  vi.stubGlobal("navigator", { serviceWorker: container, onLine: true });
  const ready = vi.fn();
  const result = await registerPwa(ready);
  disposers.push(result.dispose);
  return { container, ready, dispose: result.dispose };
}
it("新控制器接管才通知刷新，首次安装不重复刷新", async () => {
  const initial = new Container();
  initial.controller = null;
  const { container, ready } = await setup(initial);
  container.controller = new Worker();
  container.dispatchEvent(new Event("controllerchange"));
  expect(ready).not.toHaveBeenCalled();
  container.controller = new Worker();
  container.dispatchEvent(new Event("controllerchange"));
  expect(ready).toHaveBeenCalledOnce();
  container.dispatchEvent(new Event("controllerchange"));
  expect(ready).toHaveBeenCalledOnce();
});
it("自动接管旧等待版本，不需要更新按钮", async () => {
  const initial = new Container();
  const waiting = new Worker();
  initial.registration.waiting = waiting;
  const { container, ready } = await setup(initial);
  expect(waiting.postMessage).toHaveBeenCalledWith({ type: "SKIP_WAITING" });
  expect(ready).not.toHaveBeenCalled();
  container.controller = waiting;
  container.dispatchEvent(new Event("controllerchange"));
  expect(ready).toHaveBeenCalledOnce();
});
it("自动检测已在安装的 worker，并兼容另一个标签已完成接管的竞争", async () => {
  const initial = new Container();
  const worker = new Worker();
  worker.state = "installing";
  initial.registration.installing = worker;
  const { container, ready } = await setup(initial);
  container.registration.waiting = worker;
  worker.postMessage.mockImplementation(() => {
    throw new Error("already active elsewhere");
  });
  worker.state = "installed";
  expect(() => worker.dispatchEvent(new Event("statechange"))).not.toThrow();
  container.controller = worker;
  container.dispatchEvent(new Event("controllerchange"));
  expect(ready).toHaveBeenCalledOnce();
});
it("联网与定时检测更新，卸载后清理监听和计时器", async () => {
  vi.useFakeTimers();
  const { container, ready, dispose } = await setup();
  expect(container.register).toHaveBeenCalledWith("/sw.js", {
    updateViaCache: "none",
  });
  const update = container.registration.update;
  const before = update.mock.calls.length;
  dispatchEvent(new Event("online"));
  await vi.advanceTimersByTimeAsync(5 * 60 * 1000);
  expect(update.mock.calls.length).toBe(before + 2);
  dispose();
  const stopped = update.mock.calls.length;
  dispatchEvent(new Event("focus"));
  await vi.advanceTimersByTimeAsync(5 * 60 * 1000);
  container.controller = new Worker();
  container.dispatchEvent(new Event("controllerchange"));
  expect(update.mock.calls.length).toBe(stopped);
  expect(ready).not.toHaveBeenCalled();
});
it("从桌面恢复时核对已接管版本，只响应当前控制器的不同脚本", async () => {
  const script = document.createElement("script");
  script.type = "module";
  script.src = "/ww-old.js";
  document.head.append(script);
  try {
    const { container, ready, dispose } = await setup();
    const current = container.controller!;
    current.postMessage.mockClear();
    dispatchEvent(new Event("pageshow"));
    expect(current.postMessage).toHaveBeenCalledWith({
      type: "WORDWAVE_VERSION",
    });
    const reply = (source: Worker, src: string) => {
      container.dispatchEvent(
        Object.assign(new Event("message"), {
          source,
          data: { type: "WORDWAVE_BUNDLE", src },
        }),
      );
    };
    reply(current, script.src);
    reply(new Worker(), "/ww-new.js");
    expect(ready).not.toHaveBeenCalled();
    reply(current, "/ww-new.js");
    expect(ready).toHaveBeenCalledOnce();
    dispose();
    reply(current, "/ww-new.js");
    expect(ready).toHaveBeenCalledOnce();
  } finally {
    script.remove();
  }
});
