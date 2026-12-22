# Feishu error alerts

Set `CHAIN` and `FEISHU_WEBHOOK_URL` in the `server` process environment or its
`.env` file. Restart `server` to apply changes. Both sources share one Feishu bot.
Leave the URL empty to disable alerts. Keep it out of the browser build and version control.

| Message label | Events                                                               |
| ------------- | -------------------------------------------------------------------- |
| `[frontend]`  | React render errors, browser errors and unhandled promise rejections |
| `[backend]`   | REST 5xx, WebSocket feed failures and uncaught server errors         |

Deploy `server` before the production site build. The browser sends JSON to
`POST /client-errors` on `REACT_APP_PUBLIC_API_END_POINT`. Allow CORS preflight
requests there. The endpoint accepts up to 24 KiB and returns before delivery.
Treat browser reports as untrusted. Avoid including secrets in error messages.

Each server process sends up to 10 distinct alerts per source in a rolling
minute and suppresses repeats. Counters reset on restart. Delivery attempts time
out after 2.5 seconds. Failed delivery logs a warning locally.

Run `node --test test/alerts.test.js` in `backend/packages/server` to test with
a local mock bot. For browser tests, run `CI=true yarn test --runInBand --watchAll=false 'reportClientError|errorBoundary'` in `site`.
