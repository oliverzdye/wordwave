import { useEffect, useId, useRef, useState } from "react";
import { X } from "lucide-react";
import { ConfettiBurst } from "./ConfettiBurst";

type CelebrationProps = {
  /** 是否显示庆祝提示。 */
  open: boolean;
  /** 标题文案，默认"今天的目标完成啦"。 */
  title?: string;
  /** 副本文案，默认给出温和的鼓励。 */
  subtitle?: string;
  /** 关闭回调。 */
  onClose: () => void;
};

/**
 * 达成每日目标时的非阻塞庆祝提示和 CSS 彩带。
 * 自动收起，不遮挡输入区和主要按钮，用户可以立即继续练习。
 */
export function Celebration({
  open,
  title = "今天的目标完成啦",
  subtitle = "今天的练习量已达标，还可以继续练。",
  onClose,
}: CelebrationProps) {
  const titleId = useId();
  const [confettiVisible, setConfettiVisible] = useState(open);
  useEffect(() => {
    setConfettiVisible(open);
    if (!open) return;
    const timer = window.setTimeout(() => setConfettiVisible(false), 1800);
    return () => window.clearTimeout(timer);
  }, [open]);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });
  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => onCloseRef.current(), 4200);
    return () => window.clearTimeout(timer);
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCloseRef.current();
    };
    const dismiss = () => onCloseRef.current();
    addEventListener("keydown", onKey);
    addEventListener("hashchange", dismiss);
    return () => {
      removeEventListener("keydown", onKey);
      removeEventListener("hashchange", dismiss);
    };
  }, [open]);
  return (
    <>
      {open && (
        <div
          className="celebration-toast"
          role="status"
          aria-labelledby={titleId}
        >
          {confettiVisible && <ConfettiBurst variant="goal" />}
          <div className="celebration-card">
            <span className="celebration-seal" aria-hidden>
              ✓
            </span>
            <div className="celebration-body">
              <h2 id={titleId}>{title}</h2>
              <p className="muted">{subtitle}</p>
            </div>
            <button
              className="celebration-close"
              aria-label="关闭"
              onClick={onClose}
            >
              <X size={16} />
            </button>
          </div>
        </div>
      )}
    </>
  );
}
