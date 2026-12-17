import {
  Crown,
  Flame,
  Leaf,
  Lock,
  Shield,
  Sparkles,
  Target,
  TreePine,
  type LucideIcon,
} from "lucide-react";
import type { Badge } from "../../learning/rewards";
import type { GrowthLevel, GrowthLevelId } from "../../learning/rewards";

type BadgesListProps = {
  badges: Badge[];
  totalXp: number;
  totalGoalMetDays: number;
  growth: GrowthLevel;
};

const icons: Record<Badge["icon"], LucideIcon> = {
  spark: Sparkles,
  flame: Flame,
  target: Target,
  shield: Shield,
  tree: TreePine,
  crown: Crown,
};

const levelNames: Record<GrowthLevelId, string> = {
  seed: "种子",
  sprout: "新芽",
  sapling: "小树",
  tree: "大树",
};

/**
 * 进度页的徽章网格。已解锁的徽章点亮，未解锁的灰阶并显示进度。
 */
export function BadgesList({
  badges,
  totalXp,
  totalGoalMetDays,
  growth,
}: BadgesListProps) {
  const GrowthIcon =
    growth.id === "seed"
      ? Sparkles
      : growth.id === "sprout"
        ? Leaf
        : growth.id === "sapling"
          ? TreePine
          : Crown;
  return (
    <section className="badges-block panel" aria-label="成就徽章">
      <div
        className={`growth-summary growth-${growth.id}`}
        data-testid="growth-summary"
      >
        <span className="growth-mark" aria-hidden>
          <GrowthIcon size={25} strokeWidth={2.2} />
        </span>
        <div className="growth-copy">
          <span>当前成长等级</span>
          <strong>{growth.name}</strong>
          <small>
            {growth.nextXp === null
              ? "已满级"
              : `还差 ${Math.max(0, growth.nextXp - totalXp)} XP 进入下一级`}
          </small>
        </div>
        <div className="growth-progress-wrap">
          <span>
            {totalXp} XP
            {growth.nextXp !== null && ` / ${growth.nextXp} XP`}
          </span>
          <div
            className="growth-progress"
            role="progressbar"
            aria-label="成长等级进度"
            aria-valuemin={0}
            aria-valuemax={(growth.nextXp ?? totalXp) || 1}
            aria-valuenow={totalXp}
          >
            <i style={{ width: `${growth.progress * 100}%` }} />
          </div>
        </div>
      </div>
      <div className="badges-summary">
        <div>
          <strong>{totalXp}</strong>
          <span>累计经验 (XP)</span>
        </div>
        <div>
          <strong>{totalGoalMetDays}</strong>
          <span>累计完成天数</span>
        </div>
      </div>
      <h2>成就徽章</h2>
      <ul className="badges-grid">
        {badges.map((b) => (
          <li
            key={b.id}
            className={`badge badge-level-${b.level}${b.unlocked ? " is-unlocked" : ""}`}
            data-testid={`badge-${b.id}`}
          >
            <span className="badge-mark" aria-hidden>
              {(() => {
                const Icon = icons[b.icon];
                return (
                  <Icon className="badge-icon" size={24} strokeWidth={2.2} />
                );
              })()}
              {!b.unlocked && <Lock className="badge-lock" size={12} />}
            </span>
            <strong>{b.name}</strong>
            <span className="badge-level">{levelNames[b.level]}</span>
            <span className="badge-progress">
              {b.progress.current} / {b.progress.target}
            </span>
            <p className="muted">{b.description}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
