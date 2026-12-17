import type { z } from "zod";
import type { bookSchema, entrySchema, lexiconSchema } from "./schema";
export type Book = z.infer<typeof bookSchema>;
export type Entry = z.infer<typeof entrySchema>;
export type Lexicon = z.infer<typeof lexiconSchema>;
