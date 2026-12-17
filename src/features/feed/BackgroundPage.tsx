import { useWords } from "../../app/AppProvider";
import { routes } from "../../app/routes";
import { readFeedAppearance, saveFeedAppearance } from "./AmbientArt";
import { ScenePicker } from "./ScenePicker";

export function BackgroundPage({
  returnTo,
}: {
  returnTo: typeof routes.feed | typeof routes.progress;
}) {
  const { go } = useWords();
  return (
    <ScenePicker
      current={readFeedAppearance()}
      onSave={(next) => {
        saveFeedAppearance(next);
        go(returnTo);
      }}
      onBack={() => go(returnTo)}
    />
  );
}
