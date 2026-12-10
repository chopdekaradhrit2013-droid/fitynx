import type { IncomingMessage, ServerResponse } from "node:http";
import app from "../server/src/index.js";

export default function handler(req: IncomingMessage, res: ServerResponse) {
  if (req.url) {
    const url = new URL(req.url, "http://localhost");
    const rewrittenPath = url.searchParams.get("__path");
    if (rewrittenPath !== null) {
      url.searchParams.delete("__path");
      const qs = url.searchParams.toString();
      req.url = `/api/${rewrittenPath}${qs ? `?${qs}` : ""}`;
    } else if (!req.url.startsWith("/api")) {
      req.url = `/api${req.url.startsWith("/") ? req.url : `/${req.url}`}`;
    }
  }
  return app(req as any, res as any);
}
