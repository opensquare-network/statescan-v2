const Router = require("koa-router");
const bodyParser = require("koa-bodyparser");
const { reportClientError } = require("../../alerts");

const router = new Router();
const parse = bodyParser({ enableTypes: ["json"], jsonLimit: "24kb" });

router.post("/client-errors", parse, (ctx) => {
  const { message, path, stack, componentStack } = ctx.request.body;
  if (
    !ctx.is("application/json") ||
    typeof message !== "string" ||
    !message.trim() ||
    typeof path !== "string" ||
    !path.startsWith("/")
  ) {
    ctx.throw(400, "Invalid client error");
  }

  // Only forward diagnostic fields. The server controls the source, chain and bot.
  void reportClientError({
    path: path.split(/[?#\r\n]/)[0].slice(0, 300),
    message: message.slice(0, 600),
    stack: typeof stack === "string" ? stack.slice(0, 1500) : "",
    componentStack:
      typeof componentStack === "string" ? componentStack.slice(0, 1000) : "",
    userAgent: ctx.get("user-agent").slice(0, 300),
  });
  ctx.body = { success: true };
});

module.exports = router;
