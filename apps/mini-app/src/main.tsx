import { createRoot } from "react-dom/client";

const root = document.getElementById("root");
if (!root) throw new Error("Missing mount point");
createRoot(root).render(<h1>حکام</h1>);
