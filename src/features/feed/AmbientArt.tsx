export const ambientScenes = [
  { id: "rain-window", label: "雨天窗边" },
  { id: "ember-room", label: "壁炉书房" },
  { id: "cedar-trail", label: "雪松小径" },
  { id: "alpine-lake", label: "高山静湖" },
  { id: "meadow-dawn", label: "花野晨光" },
  { id: "moon-garden", label: "月下庭院" },
  { id: "terraced-hills", label: "梯田薄雾" },
  { id: "island-lighthouse", label: "海岛灯塔" },
  { id: "autumn-bridge", label: "秋溪石桥" },
  { id: "snow-cabin", label: "雪夜小屋" },
] as const;

export type AmbientScene = (typeof ambientScenes)[number]["id"];
export type FeedAppearance = {
  mode: "illustration" | "ambient";
  scene: AmbientScene;
};

const appearanceKey = "wordtide:feed-appearance";
const legacySceneKey = "wordtide:ambient-scene";
let temporaryAppearance: FeedAppearance | undefined;

export function readFeedAppearance(): FeedAppearance {
  const defaultScene = ambientScenes[0].id;
  const defaultAppearance = {
    mode: "illustration",
    scene: defaultScene,
  } as const;
  if (temporaryAppearance) return temporaryAppearance;
  try {
    const saved = localStorage.getItem(appearanceKey);
    if (saved) {
      const { mode, scene } = (JSON.parse(saved) ??
        {}) as Partial<FeedAppearance>;
      if (mode === "illustration" || mode === "ambient") {
        return {
          mode,
          scene:
            ambientScenes.find(({ id }) => id === scene)?.id ?? defaultScene,
        };
      }
    }
    const legacyScene = localStorage.getItem(legacySceneKey);
    const scene = ambientScenes.find(({ id }) => id === legacyScene)?.id;
    if (scene) return { mode: "ambient", scene };
  } catch {
    // An invalid or unavailable preference uses the default appearance.
  }
  return defaultAppearance;
}

export function saveFeedAppearance(appearance: FeedAppearance) {
  try {
    localStorage.setItem(appearanceKey, JSON.stringify(appearance));
    temporaryAppearance = undefined;
  } catch {
    temporaryAppearance = appearance;
  }
}

export function AmbientArt({ scene }: { scene: AmbientScene }) {
  return (
    <div className="feed-ambient" data-scene={scene} aria-hidden="true">
      <img
        className="feed-ambient-scene"
        src={`/feed/ambient/${scene}.webp`}
        alt=""
      />
      <div className="feed-ambient-light" />
    </div>
  );
}
