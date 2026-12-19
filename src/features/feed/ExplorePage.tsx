import { canRecognizePhotos, feedEndpoint, feedSignal } from "./endpoint";
import {
  ArrowLeft,
  Bookmark,
  Camera,
  Check,
  ChevronRight,
  ImagePlus,
  Plus,
  Volume2,
} from "lucide-react";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ChangeEvent,
  type MouseEvent,
} from "react";
import { useWords, act } from "../../app/AppProvider";
import { playWord, stopWordAudio } from "../../learning/word-audio";
import { bookRoute } from "../../app/routes";

type ObjectWord = {
  label: string;
  zh: string;
  sentence: string;
  x: number;
  y: number;
  width: number;
  height: number;
};

const breakfastPhoto = "/explore/breakfast.jpg";

// Polly Explorer 的早餐桌场景。原始热点使用百分比坐标。
const breakfastWords: ObjectWord[] = [
  { label: "apple", zh: "苹果", sentence: "This apple is red.", x: .16, y: .18, width: .17, height: .20 },
  { label: "cup", zh: "杯子", sentence: "This is my cup.", x: .60, y: .15, width: .25, height: .27 },
  { label: "spoon", zh: "勺子", sentence: "I eat with a spoon.", x: .54, y: .43, width: .35, height: .11 },
  { label: "bowl", zh: "碗", sentence: "The bowl is empty.", x: .12, y: .39, width: .27, height: .27 },
  { label: "banana", zh: "香蕉", sentence: "A banana is yellow.", x: .07, y: .65, width: .36, height: .25 },
  { label: "plate", zh: "盘子", sentence: "The spoon is next to the plate.", x: .50, y: .56, width: .39, height: .37 },
];

async function encodeImage(image: HTMLImageElement) {
  const scale = Math.min(
    1,
    1280 / Math.max(image.naturalWidth, image.naturalHeight),
  );
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("照片打不开，请换一张试试。");
  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.82);
}

async function preparePhoto(file: File) {
  if (file.size > 20_000_000)
    throw new Error("照片太大，请选择 20 MB 以内的照片。");
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return await encodeImage(image);
  } finally {
    URL.revokeObjectURL(url);
  }
}

const normalize = (value: string) => value.trim().toLowerCase();

export function ExplorePage() {
  const { go, lexicons, favorites, toggleFavorite, addExploredWords } = useWords();
  const camera = useRef<HTMLInputElement>(null);
  const upload = useRef<HTMLInputElement>(null);
  const request = useRef<AbortController | null>(null);
  const pointRequest = useRef<AbortController | null>(null);
  const returnFocus = useRef<"example" | "camera" | "heading" | null>(null);
  const cameraButton = useRef<HTMLButtonElement>(null);
  const clip = useRef(0);
  const selection = useRef(0);
  const exampleHeading = useRef<HTMLHeadingElement>(null);
  const exampleCard = useRef<HTMLButtonElement>(null);
  const [photo, setPhoto] = useState("");
  const [example, setExample] = useState(false);
  const [words, setWords] = useState<ObjectWord[]>([]);
  const [selected, setSelected] = useState(0);
  const [loading, setLoading] = useState(false);
  const [locating, setLocating] = useState<{ x: number; y: number } | null>(null);
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);
  const [saved, setSaved] = useState("");
  const [savingWord, setSavingWord] = useState<string | null>(null);
  useLayoutEffect(
    () => () => {
      request.current?.abort();
      pointRequest.current?.abort();
      clip.current++;
      stopWordAudio();
    },
    [],
  );
  useEffect(() => {
    const target = returnFocus.current;
    if (!target) return;
    returnFocus.current = null;
    const element = target === "heading"
      ? exampleHeading.current
      : target === "camera" ? cameraButton.current : exampleCard.current;
    element?.focus();
  }, [example, photo, loading]);

  const exploreLexicon = lexicons.find((l) => l.id === "custom:explore");
  const exploreEntryId = (label: string) =>
    exploreLexicon?.entries.find(
      (e) => normalize(e.english) === normalize(label),
    )?.id;
  const demoOnly = !canRecognizePhotos();
  const image = example ? breakfastPhoto : photo;

  function resetSelection(index: number) {
    pointRequest.current?.abort();
    clip.current++;
    selection.current++;
    stopWordAudio();
    setSelected(index);
    setLocating(null);
    setFailed(false);
    setMessage("");
    setSaved("");
  }

  function toggleExample(open: boolean) {
    request.current?.abort();
    resetSelection(0);
    returnFocus.current = open ? "heading" : example ? "example" : "camera";
    setExample(open);
    setPhoto("");
    setWords(open ? breakfastWords : []);
    setLoading(false);
  }

  async function recognize(image: string, signal: AbortSignal) {
    setExample(false);
    setPhoto(image);
    setLoading(true);
    resetSelection(0);
    setWords([]);
    try {
      const response = await fetch(feedEndpoint("/api/explore"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ image }),
        signal: feedSignal(signal),
      });
      const data = await response.json();
      if (signal.aborted) return;
      if (!response.ok || !Array.isArray(data.objects)) {
        setFailed(true);
        setMessage("暂时没能识别照片，请重试。");
        return;
      }
      setWords(data.objects);
      if (!data.objects.length)
        setMessage("没有看清可识别的物品，试试靠近一点再拍。");
    } catch {
      if (!signal.aborted) {
        setFailed(true);
        setMessage("暂时没能识别照片，请重试。");
      }
    } finally {
      if (!signal.aborted) setLoading(false);
    }
  }

  async function locateAt(x: number, y: number) {
    if (demoOnly || example || !photo || loading || locating) return;
    resetSelection(selected);
    const controller = new AbortController();
    pointRequest.current = controller;
    setLocating({ x, y });
    try {
      const response = await fetch(feedEndpoint("/api/explore"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ image: photo, point: { x, y } }),
        signal: feedSignal(controller.signal),
      });
      const data = await response.json();
      if (controller.signal.aborted) return;
      if (!response.ok || !Array.isArray(data.objects)) {
        setMessage("暂时没能识别这里，请重试。");
        return;
      }
      if (!data.objects.length) {
        setMessage("这里没有看清可识别的物品，换个地方试试。");
        return;
      }
      const merged = [...words];
      let index = selected;
      for (const item of data.objects as ObjectWord[]) {
        const existing = merged.findIndex(
          (word) => normalize(word.label) === normalize(item.label),
        );
        if (existing >= 0) {
          index = existing;
        } else {
          merged.push(item);
          index = merged.length - 1;
        }
      }
      setWords(merged);
      resetSelection(index);
    } catch {
      if (!controller.signal.aborted)
        setMessage("暂时没能识别这里，请重试。");
    } finally {
      if (!controller.signal.aborted) setLocating(null);
    }
  }

  function clickPhoto(event: MouseEvent<HTMLDivElement>) {
    if ((event.target as HTMLElement).closest(".explore-pin")) return;
    const rect = event.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const x = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
    const y = Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height));
    void locateAt(x, y);
  }

  async function choose(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    request.current?.abort();
    returnFocus.current = "heading";
    resetSelection(0);
    setExample(false);
    setPhoto("");
    setWords([]);
    const controller = new AbortController();
    request.current = controller;
    setLoading(true);
    try {
      const image = await preparePhoto(file);
      if (!controller.signal.aborted) await recognize(image, controller.signal);
    } catch {
      if (!controller.signal.aborted) {
        setFailed(true);
        setMessage(
          file.size > 20_000_000
            ? "照片太大，请选择 20 MB 以内的照片。"
            : "照片打不开，请试试 JPG 或 PNG。",
        );
        setLoading(false);
      }
    }
  }

  const word = words[selected];
  const favoriteId = word && exploreEntryId(word.label);
  const favorite = !!favoriteId && favorites.includes(favoriteId);

  async function speak(value: string) {
    const current = ++clip.current;
    setMessage("");
    if (!(await playWord(value)) && clip.current === current)
      setMessage("暂时无法播放发音，请重试。");
  }

  async function addSelectedWord() {
    if (!word || favoriteId || savingWord) return;
    const current = selection.current;
    setSavingWord(normalize(word.label));
    setSaved("");
    try {
      await addExploredWords([{ english: word.label, chinese: word.zh, context: word.sentence }]);
      if (selection.current === current) setSaved(`${word.label} 已加入词表`);
    } catch {
      if (selection.current === current) setSaved("未能加入词表，请重试。");
    } finally {
      setSavingWord(null);
    }
  }

  const captureActions = (
      <div className={image ? "polly-controls" : "polly-controls explore-capture-actions"}>
        <button ref={cameraButton} className="primary" type="button" onClick={() => camera.current?.click()}>
          <Camera size={19} aria-hidden="true" />
          {photo ? "重新拍照" : "打开相机"}
        </button>
        <button className="secondary" type="button" onClick={() => upload.current?.click()}>
          <ImagePlus size={19} aria-hidden="true" />
          从相册选照片
        </button>
      </div>
  );

  return (
    <>
      <h1 className="polly-title">拍照探索</h1>
      {!demoOnly && !image && !loading && <p className="polly-subtitle">拍一张照片，认识身边物品的英文。</p>}
      {(image || loading) && (
        <div className="explore-example-heading">
          <h2 ref={exampleHeading} tabIndex={-1}>{example ? "早餐桌" : "我的照片"}</h2>
          <button className="text-button" type="button" onClick={() => toggleExample(false)}>
            <ArrowLeft aria-hidden="true" /> 返回探索
          </button>
        </div>
      )}
      <input
        ref={camera}
        hidden
        type="file"
        accept="image/*"
        capture="environment"
        onChange={choose}
      />
      <input
        ref={upload}
        hidden
        type="file"
        accept="image/*"
        onChange={choose}
      />
      {image && (
        <div
          className={example ? "explore-photo is-example" : "explore-photo"}
          role="group"
          onClick={demoOnly || example ? undefined : clickPhoto}
          aria-label={demoOnly || example ? "点击数字学习单词" : "点击照片里的物品，没标出的地方也可以点"}
        >
          <img
            src={image}
            alt={example ? "早餐桌上的水果和餐具" : "用于识词的照片"}
            width={example ? 900 : undefined}
            height={example ? 675 : undefined}
          />
          {words.map((item, index) => (
            <button
              type="button"
              className="explore-pin"
              key={item.label + index}
              aria-label={item.label}
              aria-pressed={index === selected}
              style={{
                left: `${item.x * 100}%`,
                top: `${item.y * 100}%`,
                width: `${item.width * 100}%`,
                height: `${item.height * 100}%`,
              }}
              onClick={(event) => {
                event.stopPropagation();
                resetSelection(index);
              }}
            >
              <span className="explore-pin-index" aria-hidden="true">
                {index + 1}
              </span>
            </button>
          ))}
          {locating && (
            <span
              className="explore-locating"
              aria-hidden="true"
              style={{
                left: `${locating.x * 100}%`,
                top: `${locating.y * 100}%`,
              }}
            />
          )}
        </div>
      )}
      {!example && (demoOnly ? (
        <p className="polly-subtitle">暂不支持识别新照片，可以用早餐桌示例学习单词。</p>
      ) : captureActions)}
      {!image && !loading && (
        <section className="explore-example" aria-labelledby="explore-example-title">
          <header className="explore-example-heading">
            <h2 id="explore-example-title">示例场景</h2>
            <button ref={exampleCard} className="explore-example-link" type="button" onClick={() => toggleExample(true)}>
              试试早餐桌 <ChevronRight size={16} aria-hidden="true" />
            </button>
          </header>
          <img className="explore-example-image" src={breakfastPhoto} alt="早餐桌上的苹果和餐具" width="900" height="675" />
          <div className="explore-word">
            <div>
              <h3 lang="en">{breakfastWords[0].label}</h3>
              <p className="explore-translation">{breakfastWords[0].zh}</p>
            </div>
            <button type="button" className="polly-icon" aria-label="朗读示例单词" onClick={() => void speak(breakfastWords[0].label)}>
              <Volume2 size={20} aria-hidden="true" />
            </button>
          </div>
          <button type="button" className="explore-example-sentence" onClick={() => void speak(breakfastWords[0].sentence)}>
            <Volume2 size={17} aria-hidden="true" />
            <span lang="en">{breakfastWords[0].sentence}</span>
          </button>
        </section>
      )}
      {loading && <p className="notice" role="status">正在识别照片…</p>}
      {locating && <p className="notice" role="status">正在识别这里…</p>}
      {message && (
        <p className={failed ? "form-error" : "notice"} role={failed ? "alert" : "status"}>
          {message}
        </p>
      )}
      {failed && photo && !loading && (
        <div className="polly-controls">
          <button
            className="secondary"
            onClick={() => {
              request.current = new AbortController();
              void recognize(photo, request.current.signal);
            }}
          >
            重新识别
          </button>
        </div>
      )}
      {word && (
        <section className="explore-result" aria-label="识词结果">
          <div className="explore-list" aria-label="照片中的英文词">
            {words.map((item, index) => (
              <button
                key={index}
                type="button"
                lang="en"
                aria-pressed={selected === index}
                onClick={() => resetSelection(index)}
              >
                {item.label}
                {exploreEntryId(item.label) && <Check size={14} aria-label="已加入" />}
              </button>
            ))}
          </div>
          <div className="explore-word">
            <div>
              <h2 lang="en">{word.label}</h2>
              <p className="explore-translation">{word.zh}</p>
            </div>
            <button
              type="button"
              className="polly-icon"
              aria-label="播放识词发音"
              onClick={() => void speak(word.label)}
            >
              <Volume2 size={20} />
            </button>
          </div>
          {word.sentence && <p className="explore-sentence" lang="en">{word.sentence}</p>}
          <div className="polly-controls explore-word-actions">
            {favoriteId ? (
              <>
                <span className="explore-added"><Check size={16} aria-hidden="true" /> 已加入词表</span>
                <button
                  className="secondary"
                  type="button"
                  aria-pressed={favorite}
                  onClick={() => act(toggleFavorite(favoriteId))}
                >
                  <Bookmark size={17} fill={favorite ? "currentColor" : "none"} aria-hidden="true" />
                  {favorite ? "已收藏" : "收藏单词"}
                </button>
              </>
            ) : (
              <button
                className="primary"
                type="button"
                disabled={savingWord !== null}
                onClick={() => void addSelectedWord()}
              >
                <Plus size={18} aria-hidden="true" />
                {savingWord === normalize(word.label) ? "正在加入…" : "加入词表"}
              </button>
            )}
          </div>
          {saved && <p className="explore-save-status" role="status">{saved}</p>}
          {exploreLexicon && (
            <div className="polly-controls">
              <button
                className="text-button explore-open-list"
                type="button"
                onClick={() => go(bookRoute(exploreLexicon.id, "explore"))}
              >
                打开「探索发现的词」
                <ChevronRight size={15} aria-hidden="true" />
              </button>
            </div>
          )}
        </section>
      )}
      {example && !demoOnly && captureActions}
    </>
  );
}
