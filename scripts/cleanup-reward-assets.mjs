// Original removal manifest: roots_safe_current_20261204_0916.zip
// Integration guards updated for the day-marker link against roots_safe_current_20261204_1359.zip.
// Base SHA256: 0211ed834808cde1f5754d2a935f57953e30cc4b5e1467d8ed1100debc94d9ab
// Only the approved obsolete assets and actors below can be removed.
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, lstatSync, readFileSync, realpathSync, unlinkSync } from "node:fs";
import { dirname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = realpathSync(resolve(dirname(fileURLToPath(import.meta.url)), ".."));
const args = process.argv.slice(2);
const apply = args.length === 1 && args[0] === "--apply";
if (args.length && !apply && !(args.length === 1 && args[0] === "--check")) {
  console.error("사용법: node scripts/cleanup-reward-assets.mjs --check 또는 --apply");
  process.exit(1);
}
const guards = [
  {
    "path": "components/RewardWaterEffect.tsx",
    "sha256": "7a1afc3729ef90aeae61f9c88ef2405b7f0f6936e1c6769582b59ef48474065d"
  },
  {
    "path": "components/RewardMapAction.tsx",
    "sha256": "c621337c8647156765c6ee968b4f5d0106f53d75263aebf4a7f02f8bb5789734"
  },
  {
    "path": "components/RewardMapActor.tsx",
    "sha256": "eb713e7092c99e200db4b7829e4e6338020eb9a3daa76c3c37191c74eb7bbdd1"
  },
  {
    "path": "components/TreeGrowth.tsx",
    "sha256": "18b2a4d8eeb4d0898a7a5527906e32b684a96825bb4485fdab57be70c94f2e5f"
  },
  {
    "path": "lib/rewardMapVisuals.ts",
    "sha256": "2a87fd312b7d4eb932f1f81f603830893ca47ff452d519ac56616f5b83685f5a"
  },
  {
    "path": "lib/rewardMaps.ts",
    "sha256": "db7e7d7ff8194388aa25ed117f60d0aa7636e6cbc7577460be8bd3a9ec9cd179"
  },
  {
    "path": "lib/rewardPreviewLegacySprites.json",
    "sha256": "aa02dae446abe93be5bc3d6436fcf01b3288d6f4d7815c56fa79860bea39c7c8"
  },
  {
    "path": "lib/rewardMapImageReady.ts",
    "sha256": "8a813fd1735870c982fbeb47eb10e981cea7e2da7a825aee8348af216c06eb99"
  },
  {
    "path": "lib/rewardPresentationReceipts.ts",
    "sha256": "1c503a023c2e219877930b5c83dbef30286fb106d2910eb5d1ee68875f5d5bc9"
  },
  {
    "path": "scripts/audit-nehemiah-map.mjs",
    "sha256": "0e066a4b29a2fe3dfb41f75a1a5051e2bf797adf16baa8374cef059b093226fc"
  },
  {
    "path": "components/RewardMapDayBadge.tsx",
    "sha256": "cf4ca05c27bac0a2ca0daa656ca9b17ad1febd9b21dcecbe5a9af9ce58cb109e"
  }
];
const obsolete = [
  {
    "path": "public/images/reward-maps/garden/sprites/frames/rootsman/water_0.webp",
    "sha256": "80d85b3b1af9524e71ed075aa1a2911f4bd93ede0773137b8e43ffddc32b6634"
  },
  {
    "path": "public/images/reward-maps/garden/sprites/frames/rootsman/water_1.webp",
    "sha256": "8af12d2d8158554f6f5884b484d18cbaed608d38baf0aa9c80e9a6f0f0aa00f6"
  },
  {
    "path": "public/images/reward-maps/garden/sprites/frames/rootsman/water_2.webp",
    "sha256": "3211206e49f3f600ddc7d468f9f15282bf4c05a3302ee5f2f4759f88a3b69426"
  },
  {
    "path": "public/images/reward-maps/garden/sprites/frames/rootswoman/water_0.webp",
    "sha256": "4c84d13c228f223e1cbc52123e5b3d854246db02f9c622d829a7a6eeb3a1e190"
  },
  {
    "path": "public/images/reward-maps/garden/sprites/frames/rootswoman/water_1.webp",
    "sha256": "d1e46f7dc585b4a17c7513c39ad091ce07d683d80033c8f6cffb4722e15f46e7"
  },
  {
    "path": "public/images/reward-maps/garden/sprites/frames/rootswoman/water_2.webp",
    "sha256": "7ec43d6309fe1eb52a267ecc84f1f5a22f201045d271dae71b81026aac485419"
  },
  {
    "path": "public/images/reward-maps/peace-ark/sprites/rootsman_carry_wood_walk_sheet.png",
    "sha256": "e51c3e2c1628c1707417bc250038eaefaa77c992908031126daa1e500d29f2ae"
  },
  {
    "path": "public/badge_rootswoman_fire.png",
    "sha256": "23ec9aee402baaf3267851984c8c441c7a3d22063ebc906f06b046bcfa6e5716"
  },
  {
    "path": "public/images/reward-maps/nehemiah-wall/sprites/rootsman_carry_stone_sheet.png",
    "sha256": "85c64cf742e404ac4580641573bd50bfb6af4bbec1a8d32e87c1951845eb46f5"
  },
  {
    "path": "public/images/reward-maps/nehemiah-wall/sprites/rootsman_lantern_walk_sheet.png",
    "sha256": "3ee19e11e47d68267201a22dc7240409deb4dfd1468a9e3383bdb8b9ab5341c5"
  },
  {
    "path": "public/images/reward-maps/nehemiah-wall/sprites/rootsman_listen_nod_sheet.png",
    "sha256": "4b08332123265cc10976573907bd0350ac11b14b01604fd710e35b7d6e36681e"
  },
  {
    "path": "public/images/reward-maps/nehemiah-wall/sprites/rootsman_place_stone_sheet.png",
    "sha256": "85f7e10e570b122695648fb4fd5e79ef15251cc9a091d1cdcad3f42f44f9cf59"
  },
  {
    "path": "public/images/reward-maps/nehemiah-wall/sprites/rootsman_sealed_letter_sheet.png",
    "sha256": "f02e3304dd6166125b9690a56e99ddabe0a91053bca85d727540a68939858b54"
  },
  {
    "path": "public/images/reward-maps/nehemiah-wall/sprites/rootsman_tambourine_sheet.png",
    "sha256": "ed1023e4fadccc9dcc98ee5cd150d3e5da9039a474a73f921e79fd263e298a4e"
  },
  {
    "path": "public/images/reward-maps/nehemiah-wall/sprites/rootswoman_carry_stone_sheet.png",
    "sha256": "7f4dbb47a3e6524b90b514b144ef9978fa00821313bb7928a884be873dadd9c5"
  },
  {
    "path": "public/images/reward-maps/nehemiah-wall/sprites/rootswoman_lantern_walk_sheet.png",
    "sha256": "6817905fcccdc7669f6702608a968f0fe3ed552eac172699ee67dcc044e7789b"
  },
  {
    "path": "public/images/reward-maps/nehemiah-wall/sprites/rootswoman_listen_nod_sheet.png",
    "sha256": "5bbab1b3843df26cc903f6046d0151dcee3f48062112af52039b8f9b3ba3cffd"
  },
  {
    "path": "public/images/reward-maps/nehemiah-wall/sprites/rootswoman_place_stone_sheet.png",
    "sha256": "0369f93c9af4c794ab7f9578e3dcb3ddd6c372c580ffb3a8a4ab74c2f97da9a3"
  },
  {
    "path": "public/images/reward-maps/nehemiah-wall/sprites/rootswoman_sealed_letter_sheet.png",
    "sha256": "e9ce7a887b4005eab67bc4bb8c33eb288207f8851b893002be6f6a99f5653536"
  },
  {
    "path": "public/images/reward-maps/nehemiah-wall/sprites/rootswoman_tambourine_sheet.png",
    "sha256": "1144715ed2ac9da46b75f8901e8a0a7e903ff5ef4e6769bd7f271e8de730a3ee"
  },
  {
    "path": "public/images/reward-maps/peace-ark/sprites/rootsman_carry_wood_walk_sheet_clean.png",
    "sha256": "8dd79e1ae51c590fe8d4b87c21f519a1952fba18b589aab6a3131866c3d55e07"
  },
  {
    "path": "public/images/reward-maps/peace-ark/sprites/rootsman_hammer_sheet.png",
    "sha256": "48b7a88cc980f20e6432498d1ff34bd0abb15ab4914a066a647a7d3fad1265f0"
  },
  {
    "path": "public/images/reward-maps/peace-ark/sprites/rootsman_pray_kneel_sheet.png",
    "sha256": "0012b2fad72532cd6556f44ed71a180b91656c728571615c9ac3072a9381de66"
  },
  {
    "path": "public/images/reward-maps/garden/sprites/frames/rootsman/walk_0.webp",
    "sha256": "7c38e6794b527c9c5f66a83a8445685ff4c0c6abef6f55dbf9ce839395508f09"
  },
  {
    "path": "public/images/reward-maps/garden/sprites/frames/rootsman/walk_1.webp",
    "sha256": "2217b4428b59eb875a51a9099be841ae2f9d0421cff2e8069d68118b4f0e248e"
  },
  {
    "path": "public/images/reward-maps/garden/sprites/frames/rootsman/walk_2.webp",
    "sha256": "80729b6c3ab1ad0d2382e1a29095a7adec4b4f5769a32a6704870f0fe0a8e42c"
  },
  {
    "path": "public/images/reward-maps/garden/sprites/frames/rootsman/walk_3.webp",
    "sha256": "b89c5c7f7e3624ff1e9af32fe7cb61b29e7ceaf1d4630eb404ea048a03ec9548"
  },
  {
    "path": "public/images/reward-maps/garden/sprites/frames/rootsman/walk_4.webp",
    "sha256": "6a4a278766cf3d1206369a44ae0ae3cb3c8b27955031afd39b906b4cd6efe61a"
  },
  {
    "path": "public/images/reward-maps/garden/sprites/frames/rootsman/walk_5.webp",
    "sha256": "10fcf24781f80c7edca9aebbddce9cbf716a5d80e099ce0b9d34ce9b598b2184"
  },
  {
    "path": "public/images/reward-maps/garden/sprites/frames/rootsman/water_stable_0.webp",
    "sha256": "f38f2273a9c5ec19471c0972fcf7924c38e7a19824060fb9594ad5980177260b"
  },
  {
    "path": "public/images/reward-maps/garden/sprites/frames/rootsman/water_stable_1.webp",
    "sha256": "3bd78dd066212a4e586e1c2598614ead33663a1209620bf7c76672088f879d63"
  },
  {
    "path": "public/images/reward-maps/garden/sprites/frames/rootsman/water_stable_2.webp",
    "sha256": "0511f75f7d4be7f77b181fa1b1649e1142f8576d7b55b940b2305f1a3cfba5ab"
  },
  {
    "path": "public/images/reward-maps/garden/sprites/frames/rootswoman/walk_0.webp",
    "sha256": "45007789d6c2f85fadbdb929f4d97086d32f34dd6ea039463f982995084c66dd"
  },
  {
    "path": "public/images/reward-maps/garden/sprites/frames/rootswoman/walk_1.webp",
    "sha256": "0bb3fd1c8b3ca7b8e779a5e924fc6a41ef15a161d4b7d4ab3ca1b3de4da37b11"
  },
  {
    "path": "public/images/reward-maps/garden/sprites/frames/rootswoman/walk_2.webp",
    "sha256": "adb60d2ab018e9a173296b9f73edc07a774d47755c88b783add0044ea8c50d16"
  },
  {
    "path": "public/images/reward-maps/garden/sprites/frames/rootswoman/walk_3.webp",
    "sha256": "6892ce2639eddfffae14aed0f251f7f3ef3b5cd96df691940e74fb52236332b2"
  },
  {
    "path": "public/images/reward-maps/garden/sprites/frames/rootswoman/walk_4.webp",
    "sha256": "6f30559bfccbe508334816dd9b4d60be7a37b3c841b71396cef1c11ba852488d"
  },
  {
    "path": "public/images/reward-maps/garden/sprites/frames/rootswoman/walk_5.webp",
    "sha256": "d817c7ce16323d00f40d1924d3f52ebff581f6d7a589d9d1d041fa867feed371"
  },
  {
    "path": "public/images/reward-maps/garden/sprites/frames/rootswoman/water_stable_0.webp",
    "sha256": "7ee55b46ebbdf3f17685a4d6a380cbe8085e825c2f45836907ad246d67e15ada"
  },
  {
    "path": "public/images/reward-maps/garden/sprites/frames/rootswoman/water_stable_1.webp",
    "sha256": "d5f1615cfdb938e55f9b3014c9e48e1da4cd49b57acc4e4b9263d83b9f299da1"
  },
  {
    "path": "public/images/reward-maps/garden/sprites/frames/rootswoman/water_stable_2.webp",
    "sha256": "de5e4f564cec2b57b97b44e94dff8e054a7672641f0e75b346f42f0624d62536"
  },
  {
    "path": "public/images/reward-maps/peace-ark/sprites/rootsman_walk_sheet.png",
    "sha256": "31d45d8c260eda589517b60a30a6217b6dd5618f7a19f16a98eaf8b2025ed5f6"
  },
  {
    "path": "public/images/reward-maps/peace-ark/sprites/rootsman_wave_bird_sheet.png",
    "sha256": "822d1a096e98df91a7937852298d97be19c0a350eb3c24c4d782096ebf9f7a08"
  },
  {
    "path": "public/images/reward-maps/nehemiah-wall/sprites/rootsman_wave_sheet.png",
    "sha256": "be624c2db1417bcf527d4276d30859975e69731e56c6a86a94ae348f1616d5cb"
  },
  {
    "path": "public/images/reward-maps/peace-ark/sprites/rootswoman_walk_sheet.webp",
    "sha256": "33fde0e694de1d2d086fefe464a90060ee3aa4dd726b525f20f875cea882c242"
  },
  {
    "path": "public/images/reward-maps/peace-ark/sprites/rootswoman_wave_bird_sheet.webp",
    "sha256": "b6769753b13715e3bdc0edd55ea55aab70de71d23c25ea0e25222e2247c42acc"
  },
  {
    "path": "public/images/reward-maps/nehemiah-wall/sprites/rootswoman_wave_sheet.png",
    "sha256": "55483a84f5a3b9f384fc89e209ea9427586ac86657a962a6a3c6417971cd9d7d"
  },
  {
    "path": "components/RootsMan.tsx",
    "sha256": "96e9d8a505a2a756119735c8d14d93f2830b00a2145382b30030a994ab17f0d4"
  },
  {
    "path": "components/RewardMapWalkActor.tsx",
    "sha256": "8ed5f5f2131d030a25fe40f814bda0279dea8bdec2492aeea74f3a01fa35fa4a"
  },
  {
    "path": "components/NehemiahWallAction.tsx",
    "sha256": "5d8c7ec7f66956e4bbed15c156f91263d98ce8d3315117ef5cdc4503f6137235"
  },
  {
    "path": "components/NehemiahStoneCarryActor.tsx",
    "sha256": "163def8f2f6b2d7dcfa32b5c43ae9a61bcf309c3e7010c594318720e013f2e73"
  },
  {
    "path": "components/RewardMapSpritePlayer.tsx",
    "sha256": "5bcd11f8b39eacf9c62d82cb571812e2feec72b08224a80e740204e30b1e1ce0"
  }
];
const hash = path => createHash("sha256").update(readFileSync(path)).digest("hex");
function checkedPath(relative) {
  const path = resolve(root, relative);
  if (!path.startsWith(root + sep)) throw new Error(`프로젝트 밖 경로: ${relative}`);
  if (!existsSync(path)) return null;
  if (lstatSync(path).isSymbolicLink() || !lstatSync(path).isFile()) throw new Error(`일반 파일이 아닙니다: ${relative}`);
  if (!realpathSync(path).startsWith(root + sep)) throw new Error(`프로젝트 밖 연결 경로: ${relative}`);
  return path;
}
try {
  if (JSON.parse(readFileSync(resolve(root, "package.json"), "utf8")).name !== "roots") throw new Error("Roots 프로젝트 경로를 확인해주세요.");
  if (apply) {
    const branch = execFileSync("git", ["branch", "--show-current"], { cwd: root, encoding: "utf8" }).trim();
    if (branch !== "preview/rewards-0-500") throw new Error("preview/rewards-0-500 브랜치에서 실행해주세요.");
  }
  // Validate the entire updated integration and every target before deleting anything.
  for (const file of guards) {
    const path = checkedPath(file.path);
    if (!path || hash(path) !== file.sha256) throw new Error(`패치 파일을 먼저 병합하거나 변경 내용을 확인해주세요: ${file.path}`);
  }
  const pending = [];
  let bytes = 0;
  for (const file of obsolete) {
    const path = checkedPath(file.path);
    if (!path) continue;
    if (hash(path) !== file.sha256) throw new Error(`0916 기준과 다른 파일입니다. 삭제하지 않았습니다: ${file.path}`);
    bytes += lstatSync(path).size;
    pending.push({ ...file, path });
  }
  for (const file of pending) console.log(`${apply ? "삭제" : "삭제 대상"}: ${file.path.slice(root.length + 1)}`);
  if (apply) for (const file of pending) unlinkSync(file.path);
  console.log(`${apply ? "정리 완료" : "검사 완료"}: ${pending.length}개 · ${(bytes / 1000000).toFixed(2)}MB${apply ? "" : " · 아직 삭제하지 않았습니다"}`);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
