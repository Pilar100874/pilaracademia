import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import "./index.css";
import { startRemindersLoop } from "@/lib/reminders";

createRoot(document.getElementById("root")!).render(<App />);

// Start local reminders loop (only fires if user opted in & granted permission)
if (typeof window !== "undefined") {
  try { startRemindersLoop(); } catch { /* ignore */ }
}
