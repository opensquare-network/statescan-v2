import api from "./api";

const crawler =
  /bot\b|spider|crawler|headless|lighthouse|\blightpanda\b|facebookexternalhit/i;
const recent = new Map();

function currentPath() {
  const { pathname, hash } = window.location;
  const path = hash.startsWith("#/") ? hash.slice(1) : pathname;
  return path.split(/[?#]/)[0].slice(0, 300);
}

export async function reportClientError(error, componentStack) {
  try {
    if (
      process.env.NODE_ENV !== "production" ||
      crawler.test(navigator.userAgent) ||
      error?.name === "AbortError"
    ) {
      return;
    }

    const message = String(error?.message || error || "Unknown error").slice(
      0,
      600,
    );
    const path = currentPath();
    const key = `${path}\n${message}`;
    const now = Date.now();
    for (const [id, time] of recent) {
      if (now - time >= 60000) {
        recent.delete(id);
      }
    }
    if (recent.has(key) || recent.size >= 10) {
      return;
    }
    recent.set(key, now);
    await api.post("client-errors", {
      message,
      path,
      stack: error?.stack?.slice(0, 1500),
      componentStack: componentStack?.slice(0, 1000),
    });
  } catch {
    // Reporting failures must not trigger another unhandled rejection.
  }
}

if (process.env.NODE_ENV === "production") {
  window.addEventListener("error", (event) => {
    if (event.error || (event.message && event.message !== "Script error.")) {
      reportClientError(event.error || event.message);
    }
  });
  window.addEventListener("unhandledrejection", (event) => {
    reportClientError(event.reason);
  });
}
