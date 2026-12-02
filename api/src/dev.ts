import { createProductionApp } from "./index";
import { fakeSignIn } from "./session/fake-sign-in";
import { createWorker } from "./worker";

// Local entry point, used by wrangler.toml and never by the production build. It builds its
// own copy of the production app and adds the local-only routes, so the production app is
// never changed and nothing here reaches src/index.ts.
const app = createProductionApp().route(
  "/api/session/providers/fake",
  fakeSignIn,
);

// The same Worker as production around the local app: /mcp goes to the MCP app, and the same
// scheduled handler runs, so the daily job can be run locally (wrangler.toml).
export default createWorker(app);
