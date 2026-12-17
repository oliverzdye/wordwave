import type { CSSProperties } from "react";

const palette = ["#45876b", "#e4a642", "#ce725f", "#7d77b6", "#77a9a3"];

export function ConfettiBurst({ variant }: { variant: "answer" | "goal" }) {
  const isGoal = variant === "goal";
  const count = isGoal ? 24 : 10;
  return (
    <span
      className={`confetti-burst confetti-burst-${variant}`}
      data-testid={isGoal ? "celebration-confetti" : undefined}
      aria-hidden="true"
    >
      {Array.from({ length: count }, (_, index) => {
        const direction = index % 2 === 0 ? -1 : 1;
        const spread = 0.42 + ((index * 7) % 11) * 0.052;
        const lift = 0.32 + ((index * 5) % 9) * 0.072;
        const style = {
          "--confetti-color": palette[index % palette.length],
          "--confetti-x": direction * spread,
          "--confetti-lift": lift,
          "--confetti-spin": `${direction * (180 + (index % 5) * 68)}deg`,
          "--confetti-delay": `${(index % 6) * (isGoal ? 24 : 12)}ms`,
          "--confetti-duration": `${(isGoal ? 1080 : 720) + (index % 7) * 67}ms`,
        } as CSSProperties;
        return <i key={index} style={style} />;
      })}
    </span>
  );
}
