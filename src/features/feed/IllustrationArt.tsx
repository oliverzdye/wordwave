import { useState } from "react";
import type { Entry } from "../../content/types";
import atlasImages from "./atlas-images.json";
import localAtlasImages from "./local-atlas-images.json";
import generatedImages from "./generated-images.json";

const atlas: Record<string, string> = atlasImages;
const generated: Record<string, string> = generatedImages;
const localAtlas = new Set(localAtlasImages);
const fallbackScenes = [
  "hill",
  "coast",
  "garden",
  "village",
  "river",
  "orchard",
];

function illustrationFor(entry: Entry) {
  const slug = atlas[entry.english.trim().toLowerCase()];
  if (localAtlas.has(slug)) return `/feed/atlas/${slug}.webp`;
  return Object.hasOwn(generated, entry.id) ? generated[entry.id] : undefined;
}

export function feedIllustration(
  entry: Entry | undefined,
  entries: Entry[],
  unitKey: string,
) {
  // Use the full unit so hiding a learned word keeps the other backgrounds stable.
  const index = entry
    ? entries
        .slice(0, entries.indexOf(entry))
        .filter((word) => !illustrationFor(word)).length
    : 0;
  const scenes = [...fallbackScenes];
  let seed = 0;
  for (const character of unitKey)
    seed = (Math.imul(seed, 31) + character.charCodeAt(0)) | 0;
  for (let i = scenes.length - 1; i > 0; i--) {
    seed = (Math.imul(seed, 1664525) + 1013904223) | 0;
    const j = (seed >>> 0) % (i + 1);
    [scenes[i], scenes[j]] = [scenes[j], scenes[i]];
  }

  return {
    image: entry && illustrationFor(entry),
    fallback: `/feed/comic/${scenes[index % scenes.length]}.jpg`,
  };
}

export const previewIllustration = {
  image: "/feed/atlas/school.webp",
  fallback: "/feed/comic/hill.jpg",
};

export function IllustrationArt({
  image,
  fallback,
}: ReturnType<typeof feedIllustration>) {
  const [loaded, setLoaded] = useState(false);

  return (
    <div
      className="feed-illustration-art"
      data-atlas={
        loaded && image?.startsWith("/feed/atlas/") ? "true" : undefined
      }
      aria-hidden="true"
    >
      {!loaded && <img src={fallback} alt="" />}
      {image && (
        <img
          className="feed-illustration-word"
          src={image}
          alt=""
          data-loaded={loaded}
          onLoad={() => setLoaded(true)}
          onError={() => setLoaded(false)}
        />
      )}
    </div>
  );
}
