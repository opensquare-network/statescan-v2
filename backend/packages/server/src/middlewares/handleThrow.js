const { reportBackendError } = require("../alerts");

async function handleThrow(ctx, next) {
  let error;
  try {
    await next();
  } catch (err) {
    error = err;
    ctx.status = err.statusCode || err.status || 500;
    ctx.body = {
      message: err.message,
      data: err.data,
    };
  }

  if (ctx.status >= 500) {
    const route = ctx._matchedRoute || ctx.path;
    void reportBackendError(
      error || ctx.message,
      `${ctx.status} ${ctx.method} ${route}`,
    );
  }
}

module.exports = {
  handleThrow,
};
