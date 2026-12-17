import { Zap } from "lucide-react";

type ComboBadgeProps = {
  /** 当前尾部连续独立拼对数。 */
  current: number;
};

/**
 * 练习页顶部的实时连击徽章。3 连起开始高亮，最大显示 10。
 */
export function ComboBadge({ current }: ComboBadgeProps) {
  if (current < 3) return null;
  const capped = Math.min(current, 10);
  return (
    <span
      className={"combo-badge" + (current >= 10 ? " is-max" : "")}
      role="status"
      aria-live="polite"
    >
      <Zap size={16} aria-hidden />
      <strong>{capped}</strong>
      <span>连击</span>
    </span>
  );
}
