"use client";

import { forwardRef } from "react";
import type { RewardSpriteSheet } from "@/lib/rewardMapVisuals";

// Positions are in the original 192px cells, just outside each watering nozzle.
// The existing WebP artwork stays untouched, including its face, pose and scale.
const WATER_NOZZLES: Record<string, readonly (readonly [number, number])[]> = {
  "/images/reward-maps/shared/sprites/rootsman_water_sheet.webp": [
    [35, 148], [37, 149], [33, 153], [33, 153], [35, 148], [35, 148],
  ],
  "/images/reward-maps/shared/sprites/rootswoman_water_sheet.webp": [
    [37, 145], [37, 148], [35, 152], [36, 152], [37, 148], [37, 146],
  ],
};

type Props = { sprite: RewardSpriteSheet; scale: number; frame?: number };

/** A pixel water strip that moves with the WebP on the actor's existing clock. */
const RewardWaterEffect = forwardRef<SVGSVGElement, Props>(function RewardWaterEffect({ sprite, scale, frame = 0 }, ref) {
  const nozzles = WATER_NOZZLES[sprite.src];
  if (!nozzles) return null;
  return (
    <svg ref={ref} data-reward-water="" aria-hidden="true" focusable="false"
      viewBox={`0 0 ${sprite.sheetWidth} ${sprite.sheetHeight}`} shapeRendering="crispEdges"
      style={{ position: "absolute", top: 0, left: 0, display: "block", maxWidth: "none", width: sprite.sheetWidth * scale, height: sprite.sheetHeight * scale, pointerEvents: "none", transform: `translate3d(${-frame * 192 * scale}px,0,0)` }}>
      {nozzles.map(([x, y], index) => {
        // Alternating gaps make the water fall as the six authored poses advance.
        const shift = index % 3;
        const drops = [[x, y, 3, 3], [x - 3, y + 4, 3, 4], [x - 6, y + 8 + shift, 3, 4],
          [x - 9 - (index % 2), y + 14 + shift, 3, 4], [x - 14, Math.min(174, y + 23 + shift), 3, 3]];
        const ground = index % 2;
        return (
          <g key={index} transform={`translate(${index * 192},0)`}>
            {drops.map(([dx, dy, width, height], drop) => (
              <g key={drop}>
                <rect x={dx - 1} y={dy - 1} width={width + 2} height={height + 2} fill="#23618c" />
                <rect x={dx} y={dy} width={width} height={height} fill="#63d5ff" />
                <rect x={dx} y={dy} width={1} height={2} fill="#e6fbff" />
              </g>
            ))}
            <path d={`M17 ${178 + ground}h6 M26 ${178 - ground}h5 M15 ${174 + ground}h2 M30 ${173 + ground}h2`}
              fill="none" stroke="#23618c" strokeWidth={3} />
            <path d={`M17 ${178 + ground}h6 M26 ${178 - ground}h5 M15 ${174 + ground}h2 M30 ${173 + ground}h2`}
              fill="none" stroke="#a4eaff" strokeWidth={1} />
          </g>
        );
      })}
    </svg>
  );
});

export default RewardWaterEffect;
