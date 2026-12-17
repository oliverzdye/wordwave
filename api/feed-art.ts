import type { IncomingMessage, ServerResponse } from "node:http";
import { handleFeedArt } from "../server/feed-art";

export default function handler(req: IncomingMessage, res: ServerResponse) {
  return handleFeedArt(
    req,
    res,
    process.env.POLLY_ENABLE_WEB_API === "true" ? process.env : {},
  );
}
