import { Flame } from "lucide-react";

type StreakChipProps = {
  /** 连续达成每日目标的天数（0 表示今天还没达成）。 */
  current: number;
  /** 今天是否已经达成每日目标。 */
  goalMetToday: boolean;
};

/**
 * 顶部 streak chip：火焰图标 + 连续天数。达成时点亮，否则暗淡提示。
 */
export function StreakChip({ current, goalMetToday }: StreakChipProps) {
  const streak = goalMetToday ? current : Math.max(current - 1, 0);
  const lit = goalMetToday || current > 0;
  return (
    <span className={"streak-chip" + (lit ? " is-lit" : "")}>
      <Flame size={18} aria-hidden />
      <strong>{streak}</strong>
      <span>{streak === 0 ? "天" : "天连续"}</span>
    </span>
  );
}
