import { createRoot } from "react-dom/client";
import App from "./app/App";
import { routes } from "./app/routes";
import { applyTheme, readFeedAppearance } from "./features/feed/AmbientArt";

applyTheme(readFeedAppearance().theme);
if (!location.hash) history.replaceState(history.state, "", `#${routes.feed}`);
createRoot(document.getElementById("root")!).render(<App />);
