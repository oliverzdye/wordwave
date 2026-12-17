import { createRoot } from "react-dom/client";
import App from "./app/App";
import { routes } from "./app/routes";

if (!location.hash) history.replaceState(history.state, "", `#${routes.feed}`);
createRoot(document.getElementById("root")!).render(<App />);
