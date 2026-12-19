import type { Attempt } from "./types";

export type FeedbackTone =
  | "perfect"
  | "combo"
  | "combo-max"
  | "helped"
  | "revealed"
  | "retry";

export type FeedbackCopy = {
  title: string;
  subtitle: string;
  tone: FeedbackTone;
  reward: number;
};

/** 稳定的字符串哈希，用来在同一档文案池里挑一条，避免每次连击都是同一句。 */
function stableHash(text: string): number {
  let hash = 0;
  for (let i = 0; i < text.length; i += 1) {
    hash = (hash * 31 + text.charCodeAt(i)) >>> 0;
  }
  return hash;
}

function pickVariant(
  pool: { title: string; subtitle: string }[],
  attempt: Attempt,
  combo: number,
): { title: string; subtitle: string } {
  const offset = stableHash(`${attempt.sessionId}:${attempt.entryId}`);
  return pool[(combo + offset) % pool.length];
}

const comboTwoCopy = [
  { title: "好开局！", subtitle: "再来试试下一个词。" },
  { title: "开门红！", subtitle: "刚才两个词都拼对了。" },
  { title: "接上了！", subtitle: "下一题也自己试试。" },
];

const comboMidCopy = [
  { title: "手感来了！", subtitle: "这几个词你已经很熟了。" },
  { title: "越拼越顺！", subtitle: "一个接一个，全是自己拼出来的。" },
  { title: "拼得越来越顺了！", subtitle: "保持这个节奏，继续下一题。" },
  { title: "拼得真准！", subtitle: "刚才这些词都是你自己拼对的。" },
  { title: "记得真牢！", subtitle: "这几题都没用提示。" },
];

const comboHighCopy = [
  { title: "发挥得真好！", subtitle: "下一题也按自己的节奏来。" },
  { title: "拼得又稳又准！", subtitle: "连续这么多题都拼对了。" },
  { title: "状态真不错！", subtitle: "连着拼对，越答越快。" },
  { title: "这些词都难不倒你！", subtitle: "看看下一个词还记不记得。" },
];

const comboMaxCopy = [
  { title: "太厉害了！", subtitle: "已经拿到最高的连续答对奖励。" },
  { title: "拼得真棒！", subtitle: "至少十个词都是你自己拼对的。" },
  { title: "恭喜你！", subtitle: "这次拿到了最高的加分。" },
];

/**
 * 给练习反馈用的短句。按孩子做题时真正发生的事奖励：独立拼对、连击、
 * 借助提示、看答案和差一点分别说不同的话，避免每张卡都只有一句静态鼓励。
 */
export function feedbackCopy(attempt: Attempt, combo: number): FeedbackCopy {
  if (attempt.correctness === "unanswered")
    return {
      title: "先把答案记住！",
      subtitle: "看清拼写，再试着自己拼一遍。",
      tone: "revealed",
      reward: 0,
    };

  if (attempt.outcome === "independent") {
    if (combo >= 10) {
      const variant = pickVariant(comboMaxCopy, attempt, combo);
      return {
        title: `${combo} 连击！${variant.title}`,
        subtitle: variant.subtitle,
        tone: "combo-max",
        reward: 50,
      };
    }
    if (combo >= 6) {
      const variant = pickVariant(comboHighCopy, attempt, combo);
      return {
        title: `${combo} 连击！${variant.title}`,
        subtitle: variant.subtitle,
        tone: "combo",
        reward: 10 + (combo - 2) * 5,
      };
    }
    if (combo >= 3) {
      const variant = pickVariant(comboMidCopy, attempt, combo);
      return {
        title: `${combo} 连击！${variant.title}`,
        subtitle: variant.subtitle,
        tone: "combo",
        reward: 10 + (combo - 2) * 5,
      };
    }
    if (combo === 2) {
      const variant = pickVariant(comboTwoCopy, attempt, combo);
      return {
        title: `2 连击！${variant.title}`,
        subtitle: variant.subtitle,
        tone: "combo",
        reward: 10,
      };
    }
    return {
      title: "拼对了！",
      subtitle: "这个词是你自己拼对的。",
      tone: "perfect",
      reward: 10,
    };
  }

  if (attempt.correctness === "correct" || attempt.outcome === "assisted")
    return {
      title: attempt.targetMatched === false ? "这个表达也对！" : "用提示拼对了！",
      subtitle:
        attempt.targetMatched === false
          ? "意思相同，再看一下教材用的是哪种写法。"
          : "下一题可以先试着自己拼。",
      tone: "helped",
      reward: 3,
    };

  if (attempt.outcome === "incorrect")
    return {
      title: "差一点点！",
      subtitle: "看看哪个字母需要改，再试一次。",
      tone: "retry",
      reward: 0,
    };

  return {
    title: "再想一想！",
    subtitle: "每一次尝试都在帮你记住它。",
    tone: "retry",
    reward: 0,
  };
}

/** 同义表达也算对，但仍可收起答案，重拼教材的目标词。 */
export function canRevealAnswer(attempt?: Attempt): boolean {
  if (!attempt) return true;
  return (
    attempt.outcome !== "independent" &&
    (attempt.correctness !== "correct" || attempt.targetMatched === false)
  );
}
