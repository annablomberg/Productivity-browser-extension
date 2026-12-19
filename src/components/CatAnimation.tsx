import { useRef, useLayoutEffect } from "react";
import catSvg from "../assets/mochi_cat_animated.svg?raw"

const moods = {
  stress: "state-stress",
  walk: "state-walk",
  dance: "state-dance",
} as const;

const catMarkup = { __html: catSvg };

type CatAnimationProps = {
  state: keyof typeof moods;
};

export function CatAnimation({ state }: CatAnimationProps) {
  const containerRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const svg = containerRef.current?.querySelector("svg");
    if (!svg) return;

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reducedMotion) svg.pauseAnimations();
    else svg.unpauseAnimations();

    for (const id of Object.values(moods)) {
      const group = svg.querySelector<SVGGElement>(`#${id}`);
      if (!group) continue;

      group.querySelector(":scope > animate")?.remove();

      group.style.transition = reducedMotion ? "none" : "opacity 200ms ease";
      group.style.opacity = id === moods[state] ? "1" : "0";
    }
  }, [state]);

  return (
    <div
      className="page-illustration"
      aria-hidden="true"
      ref={containerRef}
      dangerouslySetInnerHTML={catMarkup}
    />
  );
}
