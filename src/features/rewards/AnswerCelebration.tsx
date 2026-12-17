import { Sparkles } from "lucide-react";
import { ConfettiBurst } from "./ConfettiBurst";

type AnswerCelebrationProps = {
  combo: number;
  reward: number;
  tone: "perfect" | "combo" | "combo-max";
};

/**
 * 答对瞬间的装饰性奖励层。奖励数值和连击由练习反馈计算后传入，
 * 组件本身不拥有计时器或学习状态，切换到下一词时随反馈一起卸载。
 */
export function AnswerCelebration({
  combo,
  reward,
  tone,
}: AnswerCelebrationProps) {
  const label = combo >= 2 ? `连续答对 ${combo} 题` : "答对啦";
  return (
    <div
      className={`answer-celebration answer-celebration-${tone}`}
      data-testid="answer-celebration"
      aria-hidden="true"
    >
      <span className="answer-celebration-label">
        <Sparkles size={15} strokeWidth={2.5} />
        <strong>{label}</strong>
      </span>
      <span className="answer-celebration-reward">+{reward} XP</span>
      <ConfettiBurst variant="answer" />
    </div>
  );
}
