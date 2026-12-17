import type { IncomingMessage, ServerResponse } from "node:http";
import { handlePolly } from "../server/polly";

export default function handler(req: IncomingMessage, res: ServerResponse) {
  // Enable on an access-controlled deployment with its own request quotas.
  return handlePolly(
    req,
    res,
    process.env.POLLY_ENABLE_WEB_API === "true" ? process.env : {},
    "photo",
  );
}
