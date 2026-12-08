"use client";

import type { CSSProperties } from "react";

import HeartShopFriendSprite from "@/components/HeartShopFriendSprite";
import HeartShopSmallMapFriends from "@/components/HeartShopSmallMapFriends";
import HeartShopDuckFriend from "@/components/HeartShopDuckFriend";
import { isHeartShopItemAvailableOnMap } from "@/lib/heartShopCatalog";
import {
  isHeartShopPeaceArkStaticItemId,
  type HeartShopMapItemId,
} from "@/lib/heartShopItems";
import type { RewardMapKind } from "@/lib/rewardMaps";

type HeartShopMapFriendsProps = {
  itemIds: HeartShopMapItemId[];
  mapKind: RewardMapKind;
  stageNumber: number;
  animate?: boolean;
};

type FriendPlacement = {
  left?: string;
  right?: string;
  bottom: string;
  renderWidth: number;
};

type AnimatedMapItemId = Exclude<HeartShopMapItemId, "ark_supplies" | "ark_workbench" | "ark_lantern">;
type MovingFriendId = "jjaekjjaek" | "nabi" | "kkangchongi" | "salgeumi" | "honeybee" | "ttochi" | "duck";
type FixedGroundFriendId = Exclude<AnimatedMapItemId, MovingFriendId>;
type GroundFriendPlacements = Record<FixedGroundFriendId, FriendPlacement>;

const GARDEN_GROUND_PLACEMENTS: GroundFriendPlacements = {
  // Keep the moving foreground friends in their already-verified left-side lanes.
  hindungi: { left: "4%", bottom: "1%", renderWidth: 54 },
  choko: { left: "28%", bottom: "8%", renderWidth: 58 },
  kkumdeuli: { left: "37%", bottom: "9%", renderWidth: 40 },

  // Keep the approved foot line and spacing while moving both rear companions
  // 16px inward. The squirrel stays to the left of the sheep on every stage.
  bamtoli: { right: "calc(13% + 16px)", bottom: "calc(23% - 7.35px)", renderWidth: 16 },
  mongsili: { right: "calc(13% - 16px)", bottom: "calc(23% - 12.83px)", renderWidth: 30 },
};

function getArkGroundPlacements(stageNumber: number): GroundFriendPlacements {
  return {
    // Move Hindungi farther onto the safe land in the final ark scene. Earlier
    // construction stages keep the existing left foreground placement.
    hindungi: { left: stageNumber === 10 ? "10%" : "4%", bottom: "1%", renderWidth: 50 },
    choko: { left: "28%", bottom: "8%", renderWidth: 54 },
    kkumdeuli: { left: "40%", bottom: "5%", renderWidth: 34 },

    // The ark action character uses the lower-right foreground. These two
    // friends stay on the higher rear ground line, so the character can pass
    // in front of them without a foot/ground collision.
    bamtoli: { right: "calc(13% + 16px)", bottom: "calc(20% - 7.35px)", renderWidth: 16 },
    mongsili: { right: stageNumber === 10 ? "calc(13% - 10px)" : "calc(13% - 16px)", bottom: "calc(20% - 12.83px)", renderWidth: 30 },
  };
}

const NEHEMIAH_GROUND_PLACEMENTS: GroundFriendPlacements = {
  // Raise Choko above Hindungi's full drift path. Match the garden's right
  // rear row for Bamtoli and Mongsili while retaining wall sprite sizes.
  hindungi: { left: "3%", bottom: "1%", renderWidth: 48 },
  choko: { left: "19%", bottom: "calc(7% + 28px)", renderWidth: 50 },
  kkumdeuli: { left: "36%", bottom: "10%", renderWidth: 33 },
  bamtoli: { right: "calc(13% + 16px)", bottom: "calc(23% - 7.35px)", renderWidth: 15 },
  mongsili: { right: "calc(13% - 15px)", bottom: "calc(23% - 12.83px)", renderWidth: 29 },
};

function getGroundPlacements(mapKind: RewardMapKind, stageNumber: number) {
  if (mapKind === "peaceArk") return getArkGroundPlacements(stageNumber);
  if (mapKind === "nehemiahWall") return NEHEMIAH_GROUND_PLACEMENTS;
  return GARDEN_GROUND_PLACEMENTS;
}

function getMotionClassName(itemId: HeartShopMapItemId) {
  if (itemId === "hindungi") return "roots-heart-shop-dog-drift";
  if (itemId === "choko") return "roots-heart-shop-cat-drift";
  return undefined;
}

function getFriendZIndex(itemId: HeartShopMapItemId) {
  // Only foreground companions cover the avatar action layer (4).
  return itemId === "hindungi" || itemId === "choko" || itemId === "kkangchongi" ? 5 : 3;
}

export default function HeartShopMapFriends({ itemIds, mapKind, stageNumber, animate = true }: HeartShopMapFriendsProps) {
  // The duck swims during the flood. Ground companions retain their enabled
  // state and return when stage 10 has safe ground again.
  if (mapKind === "peaceArk" && stageNumber === 9) {
    return <HeartShopDuckFriend enabled={itemIds.includes("duck")} mapKind={mapKind} stageNumber={stageNumber} animate={animate} />;
  }

  const visible = new Set(
    itemIds.filter(
      (itemId): itemId is AnimatedMapItemId =>
        !isHeartShopPeaceArkStaticItemId(itemId)
        && isHeartShopItemAvailableOnMap(itemId, mapKind),
    ),
  );
  if (visible.size === 0) return null;

  const placements = getGroundPlacements(mapKind, stageNumber);
  const compactMap = mapKind === "peaceArk" || mapKind === "nehemiahWall";
  const birdRenderWidth = compactMap ? 32 : 34;
  const butterflyRenderWidth = compactMap ? 17 : 18;
  const rabbitRenderWidth = compactMap ? 30 : 33;
  const snailRenderWidth = compactMap ? 28 : 30;
  // Hindungi's source sheet contains transparent space below its paws. These
  // offsets put Kkangchongi's standing frames on the same visible ground line
  // while keeping its existing right-side play area unchanged.
  const rabbitBottom = compactMap ? "calc(1% + 17px)" : "calc(1% + 18px)";
  const snailBottom = mapKind === "peaceArk" ? "1%" : mapKind === "nehemiahWall" ? "2%" : "3%";

  return (
    <div
      aria-hidden="true"
      style={{
        "--roots-friend-play-state": animate ? "running" : "paused",
        position: "absolute",
        inset: 0,
        overflow: "hidden",
        pointerEvents: "none",
      } as CSSProperties}
    >
      <style>{`
        .roots-heart-shop-bird-travel, .roots-heart-shop-butterfly-travel,
        .roots-heart-shop-rabbit-travel, .roots-heart-shop-rabbit-travel-nehemiah,
        .roots-heart-shop-snail-travel, .roots-heart-shop-snail-travel-nehemiah,
        .roots-heart-shop-dog-drift, .roots-heart-shop-cat-drift {
          animation-play-state: var(--roots-friend-play-state, running) !important;
        }
        @keyframes roots-heart-shop-bird-travel {
          0%   { left: -22%; top: 7%; transform: scaleX(1) rotate(-2deg); }
          23%  { top: 14%; }
          47%  { left: 112%; top: 9%; transform: scaleX(1) rotate(2deg); }
          50%  { left: 112%; top: 9%; transform: scaleX(-1) rotate(-2deg); }
          73%  { top: 15%; }
          97%  { left: -22%; top: 7%; transform: scaleX(-1) rotate(2deg); }
          100% { left: -22%; top: 7%; transform: scaleX(1) rotate(-2deg); }
        }
        .roots-heart-shop-bird-travel {
          animation: roots-heart-shop-bird-travel 22s linear infinite;
          will-change: left, top, transform;
        }

        @keyframes roots-heart-shop-butterfly-travel {
          0%   { left: -18%; top: 45%; transform: scaleX(1) rotate(-5deg); }
          12%  { top: 36%; transform: scaleX(1) rotate(3deg); }
          24%  { top: 44%; transform: scaleX(1) rotate(-3deg); }
          36%  { top: 33%; transform: scaleX(1) rotate(4deg); }
          47%  { left: 112%; top: 29%; transform: scaleX(1) rotate(0deg); }
          50%  { left: 112%; top: 29%; transform: scaleX(-1) rotate(0deg); }
          62%  { top: 39%; transform: scaleX(-1) rotate(3deg); }
          74%  { top: 32%; transform: scaleX(-1) rotate(-3deg); }
          86%  { top: 43%; transform: scaleX(-1) rotate(4deg); }
          97%  { left: -18%; top: 45%; transform: scaleX(-1) rotate(0deg); }
          100% { left: -18%; top: 45%; transform: scaleX(1) rotate(-5deg); }
        }
        .roots-heart-shop-butterfly-travel {
          animation: roots-heart-shop-butterfly-travel 30s linear infinite;
          will-change: left, top, transform;
        }

        @keyframes roots-heart-shop-rabbit-travel {
          0%   { left: 60%; transform: scaleX(1); }
          42%  { left: 80%; transform: scaleX(1); }
          48%  { left: 80%; transform: scaleX(1); }
          50%  { left: 80%; transform: scaleX(-1); }
          92%  { left: 60%; transform: scaleX(-1); }
          98%  { left: 60%; transform: scaleX(-1); }
          100% { left: 60%; transform: scaleX(1); }
        }
        .roots-heart-shop-rabbit-travel {
          animation: roots-heart-shop-rabbit-travel 16s linear infinite;
          will-change: left, transform;
        }

        @keyframes roots-heart-shop-rabbit-travel-nehemiah {
          0%   { left: 60%; transform: scaleX(1); }
          42%  { left: 80%; transform: scaleX(1); }
          48%  { left: 80%; transform: scaleX(1); }
          50%  { left: 80%; transform: scaleX(-1); }
          92%  { left: 60%; transform: scaleX(-1); }
          98%  { left: 60%; transform: scaleX(-1); }
          100% { left: 60%; transform: scaleX(1); }
        }
        .roots-heart-shop-rabbit-travel-nehemiah {
          animation: roots-heart-shop-rabbit-travel-nehemiah 16s linear infinite;
          will-change: left, transform;
        }

        @keyframes roots-heart-shop-snail-travel {
          0%   { left: -18%; transform: scaleX(1); }
          47%  { left: 112%; transform: scaleX(1); }
          50%  { left: 112%; transform: scaleX(-1); }
          97%  { left: -18%; transform: scaleX(-1); }
          100% { left: -18%; transform: scaleX(1); }
        }
        .roots-heart-shop-snail-travel {
          animation: roots-heart-shop-snail-travel 68s linear infinite;
          will-change: left, transform;
        }

        @keyframes roots-heart-shop-snail-travel-nehemiah {
          0%   { left: -18%; transform: scaleX(1); }
          47%  { left: 48%; transform: scaleX(1); }
          50%  { left: 48%; transform: scaleX(-1); }
          97%  { left: -18%; transform: scaleX(-1); }
          100% { left: -18%; transform: scaleX(1); }
        }
        .roots-heart-shop-snail-travel-nehemiah {
          animation: roots-heart-shop-snail-travel-nehemiah 68s linear infinite;
          will-change: left, transform;
        }

        @keyframes roots-heart-shop-dog-drift {
          0%   { transform: translate3d(0, 0, 0); }
          50%  { transform: translate3d(24px, 0, 0); }
          100% { transform: translate3d(0, 0, 0); }
        }
        .roots-heart-shop-dog-drift {
          animation: roots-heart-shop-dog-drift 10.2s ease-in-out infinite;
          will-change: transform;
        }

        @keyframes roots-heart-shop-cat-drift {
          0%   { transform: translate3d(0, 0, 0); }
          50%  { transform: translate3d(-22px, 0, 0); }
          100% { transform: translate3d(0, 0, 0); }
        }
        .roots-heart-shop-cat-drift {
          animation: roots-heart-shop-cat-drift 10.8s ease-in-out infinite;
          will-change: transform;
        }

        @media (prefers-reduced-motion: reduce) {
          .roots-heart-shop-bird-travel {
            animation: none;
            left: 68% !important;
            top: 10% !important;
            transform: none !important;
          }
          .roots-heart-shop-butterfly-travel {
            animation: none;
            left: 62% !important;
            top: 38% !important;
            transform: none !important;
          }
          .roots-heart-shop-rabbit-travel {
            animation: none;
            left: 68% !important;
            transform: none !important;
          }
          .roots-heart-shop-rabbit-travel-nehemiah {
            animation: none;
            left: 68% !important;
            transform: none !important;
          }
          .roots-heart-shop-snail-travel {
            animation: none;
            left: 45% !important;
            transform: none !important;
          }
          .roots-heart-shop-snail-travel-nehemiah {
            animation: none;
            left: 30% !important;
            transform: none !important;
          }
          .roots-heart-shop-dog-drift,
          .roots-heart-shop-cat-drift {
            animation: none;
            transform: none !important;
          }
        }
      `}</style>

      <HeartShopDuckFriend enabled={visible.has("duck")} mapKind={mapKind} stageNumber={stageNumber} animate={animate} />

      {(visible.has("honeybee") || visible.has("ttochi")) && (
        <HeartShopSmallMapFriends
          bee={visible.has("honeybee")}
          hedgehog={visible.has("ttochi")}
          mapKind={mapKind}
          stageNumber={stageNumber}
          animate={animate}
        />
      )}

      {visible.has("jjaekjjaek") && (
        <div
          className="roots-heart-shop-bird-travel"
          style={{ position: "absolute", width: birdRenderWidth, height: birdRenderWidth, zIndex: getFriendZIndex("jjaekjjaek") }}
        >
          <HeartShopFriendSprite itemId="jjaekjjaek" renderWidth={birdRenderWidth} animate={animate} />
        </div>
      )}

      {visible.has("nabi") && (
        <div
          className="roots-heart-shop-butterfly-travel"
          style={{ position: "absolute", width: butterflyRenderWidth, height: butterflyRenderWidth, zIndex: getFriendZIndex("nabi") }}
        >
          <HeartShopFriendSprite itemId="nabi" renderWidth={butterflyRenderWidth} animate={animate} />
        </div>
      )}

      {visible.has("kkangchongi") && (
        <div
          className={mapKind === "nehemiahWall" ? "roots-heart-shop-rabbit-travel-nehemiah" : "roots-heart-shop-rabbit-travel"}
          style={{ position: "absolute", bottom: rabbitBottom, zIndex: getFriendZIndex("kkangchongi") }}
        >
          <HeartShopFriendSprite itemId="kkangchongi" renderWidth={rabbitRenderWidth} animate={animate} />
        </div>
      )}

      {visible.has("salgeumi") && (
        <div
          className={mapKind === "nehemiahWall" ? "roots-heart-shop-snail-travel-nehemiah" : "roots-heart-shop-snail-travel"}
          style={{ position: "absolute", bottom: snailBottom, zIndex: getFriendZIndex("salgeumi") }}
        >
          <HeartShopFriendSprite itemId="salgeumi" renderWidth={snailRenderWidth} animate={animate} />
        </div>
      )}

      {(Object.keys(placements) as FixedGroundFriendId[]).map(itemId => {
        if (!visible.has(itemId)) return null;
        const { renderWidth, ...position } = placements[itemId];

        return (
          <div
            key={itemId}
            className={getMotionClassName(itemId)}
            style={{
              position: "absolute",
              ...position,
              zIndex: mapKind === "nehemiahWall" && itemId === "choko" ? 3 : getFriendZIndex(itemId),
            }}
          >
            <HeartShopFriendSprite itemId={itemId} renderWidth={renderWidth} animate={animate} />
          </div>
        );
      })}
    </div>
  );
}
