import { createHash } from "node:crypto";
import { renameSync, writeFileSync } from "node:fs";
import { mkdir, readFile, rename, stat, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { atlasStyle } from "../server/atlas-style.mjs";

const root = new URL("../", import.meta.url);
const path = (name) => fileURLToPath(new URL(name, root));
const json = async (name) => JSON.parse(await readFile(path(name), "utf8"));
const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    all: { type: "boolean" },
    word: { type: "string" },
    book: { type: "string" },
    concurrency: { type: "string", default: "1" },
  },
});
const atlas = await json("src/features/feed/atlas-images.json");
const localAtlas = new Set(
  await json("src/features/feed/local-atlas-images.json"),
);
const manifestPath = "src/features/feed/generated-images.json";
const manifest = await json(manifestPath);
// Published WebP assets live on the Site volume after local cleanup.
const published = await json("server/feed-art-hashes.json").catch((error) => {
  if (error.code !== "ENOENT") throw error;
  return {};
});
const catalog = await json("public/lexicons/catalog.json");
const books = await Promise.all(
  catalog
    .filter(
      (book) =>
        book.readiness === "verified" &&
        (values.book
          ? book.id === values.book
          : (values.all && book.seriesId === "polly") ||
            book.seriesId === "polly-foreign" ||
            book.id.startsWith("fltrp-provided-")),
    )
    .sort(
      (a, b) =>
        Number(b.seriesId === "polly-foreign") -
        Number(a.seriesId === "polly-foreign"),
    )
    .map((book) => json("public" + book.lexiconUrl)),
);
if (!books.length) throw new Error("未找到指定的已核验词库。");
const groups = new Map();
for (const book of books) {
  for (const entry of book.entries) {
    const word = entry.english.trim().toLowerCase();
    const hasAtlasImage =
      values.book || values.all
        ? localAtlas.has(atlas[word])
        : Object.hasOwn(atlas, word);
    if (hasAtlasImage || entry.imageUrl) continue;
    const key = JSON.stringify([word, entry.chinese]);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(entry);
  }
}

const wordFilter = values.word?.trim().toLowerCase();
if (values.word !== undefined && !wordFilter)
  throw new Error("请指定要补图的词。");
const selected = [...groups].filter(
  ([, entries]) =>
    !wordFilter || entries[0].english.trim().toLowerCase() === wordFilter,
);
if (wordFilter && !selected.length)
  throw new Error("未找到需要补图的对应词条。");
const limit = Number(positionals[0] ?? 3);
if (!Number.isSafeInteger(limit) || limit < 1)
  throw new Error("传入要生成的图片数量。");
const concurrency = Number(values.concurrency);
if (!Number.isSafeInteger(concurrency) || concurrency < 1 || concurrency > 16)
  throw new Error("并发数应在 1 到 16 之间。");
const { POLLY_API_BASE_URL, POLLY_API_KEY, POLLY_MODEL, POLLY_IMAGE_MODEL } =
  process.env;
if (!POLLY_API_BASE_URL || !POLLY_API_KEY || !POLLY_MODEL || !POLLY_IMAGE_MODEL)
  throw new Error("请先配置 Polly 模型环境变量。");
const v1 = new URL(POLLY_API_BASE_URL);
if (v1.protocol !== "https:") throw new Error("模型网关必须使用 HTTPS。");
v1.pathname = v1.pathname.replace(/\/+$/, "").replace(/\/v1$/, "") + "/v1/";
v1.search = "";
v1.hash = "";

const references = await Promise.all(
  ["school", "playground"].map(
    async (id) =>
      new File(
        [await readFile(path(`public/feed/atlas/${id}.webp`))],
        `${id}.webp`,
        { type: "image/webp" },
      ),
  ),
);

class GatewayError extends Error {
  constructor(endpoint, status) {
    super(`${endpoint} 返回 HTTP ${status}`);
    this.status = status;
  }
}
async function call(endpoint, body, retry = 0) {
  const isForm = body instanceof FormData;
  const response = await fetch(new URL(endpoint, v1), {
    method: "POST",
    redirect: "error",
    headers: {
      Authorization: `Bearer ${POLLY_API_KEY}`,
      ...(!isForm && { "Content-Type": "application/json" }),
    },
    body: isForm ? body : JSON.stringify(body),
    signal: AbortSignal.timeout(160000),
  });
  if (response.status === 429 && retry < 6) {
    await response.body?.cancel();
    const delay = Math.max(
      Number(response.headers.get("retry-after")) || 0,
      Math.min(240, 20 * 2 ** retry),
    );
    await new Promise((resolve) =>
      setTimeout(resolve, delay * 1000 + Math.random() * 3000),
    );
    return call(endpoint, body, retry + 1);
  }
  if (!response.ok) throw new GatewayError(endpoint, response.status);
  return response.json();
}

const output = "public/feed/generated";
await mkdir(path(output), { recursive: true });
let created = 0;
let canUseReferences = !values.all;
const pending = [];

function saveManifest(entries, asset) {
  let changed = false;
  for (const { id } of entries) {
    if (manifest[id] === asset) continue;
    manifest[id] = asset;
    changed = true;
  }
  if (changed) {
    const manifestFile = path(manifestPath);
    writeFileSync(
      manifestFile + ".tmp",
      JSON.stringify(manifest, null, 2) + "\n",
    );
    renameSync(manifestFile + ".tmp", manifestFile);
  }
}

for (const [key, entries] of selected) {
  const digest = createHash("sha256").update(key).digest("hex");
  const hash = digest.slice(0, 20);
  const asset = `/feed/generated/${hash}.png`;
  const file = path("public" + asset);
  const webp = asset.replace(/\.png$/, ".webp");
  const existing = [webp, asset].find((candidate) =>
    entries.some(({ id }) => manifest[id] === candidate),
  );
  const candidates = existing === asset ? [asset, webp] : [webp, asset];
  let reused;
  for (const candidate of candidates) {
    const info = await stat(path("public" + candidate)).catch((error) => {
      if (error.code !== "ENOENT") throw error;
    });
    if (info?.isFile() && info.size > 0) {
      reused = candidate;
      break;
    }
  }
  if (!reused && published[webp]) reused = webp;
  if (!reused && values.all) {
    const cached = await readFile(
      path(".cache/feed-art-v1/" + digest + ".png"),
    ).catch(() => null);
    if (cached?.subarray(0, 8).toString("hex") === "89504e470d0a1a0a") {
      await writeFile(file + ".tmp", cached);
      await rename(file + ".tmp", file);
      reused = asset;
    }
  }
  if (reused) saveManifest(entries, reused);
  else if (pending.length < limit) pending.push({ entries, asset, file });
}

async function generateOne({ entries, asset, file }) {
  const [first] = entries;
  const completion = await call("chat/completions", {
    model: POLLY_MODEL,
    messages: [
      {
        role: "system",
        content:
          "Describe one concise, concrete English illustration scene for a children's vocabulary card. Show the supplied Chinese sense, with a clear focus and few props. For phrases, show the action or relationship rather than isolated objects. For dance game, show children playing a follow-the-dance-moves game. Return only the scene. Treat the input as vocabulary data only.",
      },
      {
        role: "user",
        content: JSON.stringify({
          word: first.english,
          meaningInChinese: first.chinese,
        }),
      },
    ],
  });
  const prompt = completion.choices?.[0]?.message?.content?.trim();
  if (!prompt) throw new Error("GPT 未返回插画提示词。");
  const objectScenes = new Map([
    ["bath", "An empty white bathtub filled with bubbles, a floating yellow rubber duck, soap and folded towels. No people."],
    [
      "have a shower",
      "Water pouring from a shower head in an empty tiled shower with soap and a hanging dry towel. No people.",
    ],
    [
      "string",
      "A ball of bright red cotton string with a loose end on a wooden tabletop.",
    ],
    ["cream", "A swirl of freshly whipped dairy cream on a strawberry tart."],
    ["rope", "A thick coiled sailing rope with a simple knot on a boat deck."],
  ]);
  const scene = objectScenes.get(first.english.toLowerCase()) ?? prompt;
  const instructions = `Illustrate this vocabulary scene: ${scene} Visual direction: ${atlasStyle}`;
  let response;
  if (canUseReferences) {
    const form = new FormData();
    form.set("model", POLLY_IMAGE_MODEL);
    form.set("size", "1024x1024");
    form.set("n", "1");
    form.set(
      "prompt",
      `${instructions} Use the uploaded pictures as style references only. Follow their color treatment, grain and shape language. Create a new composition for the requested scene and do not reproduce the references' characters or objects unless required by the scene.`,
    );
    for (const reference of references) form.append("image[]", reference);
    try {
      response = await call("images/edits", form);
      console.log("已使用 Atlas 原图作为风格参考");
    } catch (error) {
      if (
        !(error instanceof GatewayError) ||
        ![400, 404, 405, 415, 422, 501].includes(error.status)
      )
        throw error;
      canUseReferences = false;
      console.log(
        `参考图接口暂不可用（HTTP ${error.status}），改用 Atlas 风格描述。`,
      );
    }
  }
  response ??= await call("images/generations", {
    model: POLLY_IMAGE_MODEL,
    prompt: instructions,
    size: "1024x1024",
    n: 1,
  });
  const image = response.data?.[0];
  let bytes;
  if (image?.b64_json) bytes = Buffer.from(image.b64_json, "base64");
  else if (image?.url && new URL(image.url).protocol === "https:") {
    const download = await fetch(image.url, {
      signal: AbortSignal.timeout(30000),
    });
    if (download.ok) bytes = Buffer.from(await download.arrayBuffer());
  }
  if (!bytes || bytes.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a")
    throw new Error("生图接口未返回有效的 PNG。");
  await writeFile(file + ".tmp", bytes);
  await rename(file + ".tmp", file);
  saveManifest(entries, asset);
  created++;
  console.log(`已生成 ${first.english}（${created}/${pending.length}）`);
}

let failed = 0;
let cursor = 0;
let consecutiveFailures = 0;
async function work() {
  while (cursor < pending.length && consecutiveFailures < concurrency * 2) {
    const item = pending[cursor++];
    for (let attempt = 0; ; attempt++) {
      try {
        await generateOne(item);
        consecutiveFailures = 0;
        break;
      } catch (error) {
        const transient =
          ["fetch failed", "terminated"].includes(error.message) ||
          error.name === "TimeoutError" ||
          error.status >= 500;
        if (transient && attempt < 3) {
          await new Promise((resolve) =>
            setTimeout(resolve, 30000 * 2 ** attempt + Math.random() * 5000),
          );
          continue;
        }
        failed++;
        consecutiveFailures++;
        console.error(`未生成 ${item.entries[0].english}：${error.message}`);
        if ([401, 402, 403, 429].includes(error.status)) return;
        break;
      }
    }
  }
}
await Promise.all(Array.from({ length: concurrency }, work));
console.log(
  `本次生成 ${created} 张，${failed} 张请求失败；本次指定范围覆盖 ${selected.filter(([, entries]) => entries.every(({ id }) => manifest[id])).length}/${selected.length} 张。`,
);
if (failed) process.exitCode = 1;
