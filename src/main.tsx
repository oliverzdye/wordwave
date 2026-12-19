import { createRoot } from "react-dom/client";
import App from "./app/App";
import { routes } from "./app/routes";
import { applyTheme, readFeedAppearance } from "./features/feed/AmbientArt";

if (import.meta.env.MODE === "android")
  document.documentElement.classList.add("wordwave-android");

applyTheme(readFeedAppearance().theme);
if (!location.hash) history.replaceState(history.state, "", `#${routes.feed}`);
createRoot(document.getElementById("root")!).render(<App />);
