import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { useEffect, useState } from "react";
import { useSessionStore } from "@iz/ui";
import { LandingPage } from "./landing/LandingPage.js";
import { Shell } from "./shell/Shell.js";
import "./app.css";
// Self-hosted type (OFL-1.1; Special Elite is Apache-2.0). Latin subsets only.
import "@fontsource/space-grotesk/latin-400.css";
import "@fontsource/space-grotesk/latin-500.css";
import "@fontsource/space-grotesk/latin-700.css";
import "@fontsource/jetbrains-mono/latin-400.css";
import "@fontsource/jetbrains-mono/latin-600.css";
import "@fontsource/vt323/latin-400.css";
import "@fontsource/special-elite/latin-400.css";
import "@fontsource/rubik-glitch/latin-400.css";
// Case-room layer last, so it reframes the shared and per-service styles.
import "./caseroom.css";

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, staleTime: 5_000 } },
});

function App(): React.JSX.Element {
  const screen = useSessionStore((s) => s.screen);
  const status = useSessionStore((s) => s.status);
  const [booted, setBooted] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void useSessionStore.getState().bootstrap().finally(() => {
      if (!cancelled) setBooted(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  if (!booted) {
    return (
      <main className="iz-root iz-landing" style={{ padding: "2rem" }}>
        <p style={{ color: "var(--iz-dim)", fontFamily: "var(--iz-font-mono)" }}>establishing link…</p>
      </main>
    );
  }
  if (screen === "shell" && status === "ready") {
    return <Shell />;
  }
  return <LandingPage />;
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>
  </StrictMode>
);
