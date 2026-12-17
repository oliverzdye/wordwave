import type { IncomingMessage, ServerResponse } from "node:http";
import { handlePolly } from "../server/polly";

export default function handler(req: IncomingMessage, res: ServerResponse) {
  return handlePolly(
    req,
    res,
    process.env.POLLY_ENABLE_WEB_API === "true" ? process.env : {},
    "detail",
  );
}
