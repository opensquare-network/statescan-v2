const { hostname } = require("node:os");

// The public endpoint must never consume the backend's notification budget.
const recent = { frontend: new Map(), backend: new Map() };
let exiting = false;

function shouldSend(source, key) {
  const now = Date.now();
  const sent = recent[source];
  for (const [id, time] of sent) {
    if (now - time >= 60000) {
      sent.delete(id);
    }
  }
  if (sent.has(key) || sent.size >= 10) {
    return false;
  }
  sent.set(key, now);
  return true;
}

function redact(text) {
  return text
    .replace(/(\w+:\/\/)[^\s/]+@/g, "$1[redacted]@")
    .replace(/(\/open-apis\/bot\/v2\/hook\/)[^\s]+/gi, "$1[redacted]")
    .replace(/\?[^\s)]+/g, "?[redacted]")
    .replace(
      /(bearer\s+|(?:password|token|api[_-]?key)\s*[:=]\s*)[^\s,]+/gi,
      "$1[redacted]",
    )
    .replace(/<at\b[^>]*>/gi, "");
}

async function send(source, context, message, stack) {
  const webhook = process.env.FEISHU_WEBHOOK_URL;
  if (!webhook) {
    return;
  }
  try {
    const summary = redact(String(message).slice(0, 600));
    const location = redact(context.slice(0, 400));
    if (!shouldSend(source, `${location}\n${summary}`)) {
      return;
    }

    const text = [
      `[Statescan][${source}][${process.env.CHAIN || "unknown"}]`,
      new Date().toISOString(),
      location,
      summary,
      redact((stack || "").slice(0, 3000)),
    ].join("\n");
    const response = await fetch(webhook, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ msg_type: "text", content: { text } }),
      signal: AbortSignal.timeout(2500),
      redirect: "error",
    });
    const result = await response.json();
    if (!response.ok || (result.code ?? result.StatusCode) !== 0) {
      throw new Error("Feishu rejected the alert");
    }
  } catch {
    // Fetch errors may contain the webhook URL. Never report delivery failures recursively.
    console.warn(`Failed to deliver Statescan ${source} alert`);
  }
}

function isExtensionStack(stack) {
  if (typeof stack !== "string") {
    return false;
  }

  // Only the first frame identifies the origin. Site code can be called
  // from an extension, and the same error text can occur in either script.
  for (const line of stack.split("\n")) {
    const frame = line.trim();
    const source = frame.match(/^(?:at (?:.*?\()?|[^@\s]*@)([\w-]+):\/\//);
    if (source) {
      return /^(chrome|moz|safari-web)-extension$/i.test(source[1]);
    }
    if (frame.startsWith("at ")) {
      return false;
    }
  }
  return false;
}

function reportClientError({
  path,
  message,
  stack,
  componentStack,
  userAgent,
}) {
  // Older tabs can still submit extension errors. Drop them before deduplication.
  if (isExtensionStack(stack)) {
    return;
  }
  return send(
    "frontend",
    path,
    message,
    [userAgent, stack, componentStack].filter(Boolean).join("\n"),
  );
}

function reportBackendError(error, context) {
  return send(
    "backend",
    `${hostname()} / server / ${context}`,
    error?.message || error,
    error?.stack,
  );
}

function fatal(error, context) {
  if (exiting) {
    return;
  }
  exiting = true;
  console.error(context, error);
  // Bound shutdown time even if delivery hangs.
  setTimeout(() => process.exit(1), 3000).unref();
  reportBackendError(error, context).finally(() => process.exit(1));
}

function installErrorAlerts() {
  if (process.env.FEISHU_WEBHOOK_URL) {
    process.on("uncaughtException", (error) =>
      fatal(error, "uncaughtException"),
    );
    process.on("unhandledRejection", (error) =>
      fatal(error, "unhandledRejection"),
    );
  }
}

module.exports = {
  installErrorAlerts,
  reportBackendError,
  reportClientError,
};
