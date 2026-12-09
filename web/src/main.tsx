import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./app/app";
import { startAnalytics } from "@/lib/analytics";
import "./styles/global.css";

const root = document.getElementById("root");
if (!root) throw new Error("Missing #root element");

// Loads nothing and sends nothing until the visitor accepts on durables.dev (ADR 0017).
startAnalytics();

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
