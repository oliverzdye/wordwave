import { z } from "zod";

export const dailyGoalSchema = z.number().int().min(1).max(1000);
