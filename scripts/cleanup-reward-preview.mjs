// Approved preview removal, based on roots_safe_current_20261204_1155.zip.
// App assets, shared motion data and production components are never targets.
import { createHash } from "node:crypto";
import { lstatSync, readFileSync, readdirSync, realpathSync, rmSync, rmdirSync, unlinkSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = realpathSync(resolve(dirname(fileURLToPath(import.meta.url)), ".."));
const args = process.argv.slice(2);
const apply = args.length === 1 && args[0] === "--apply";
if (args.length !== 1 || !["--check", "--apply"].includes(args[0])) {
  console.error("사용법: node scripts/cleanup-reward-preview.mjs --check 또는 --apply");
  process.exit(1);
}

const guards = [
  {
    "path": "package.json",
    "sha256": "14f03e569691f20f096dfab39766a9744d5e13ab5b061bdead1bb4d72a6b3962"
  },
  {
    "path": "scripts/audit-reward-maps.cjs",
    "sha256": "752d4504922f31077ecf0db52348f2a4b0d5c6cf41359a76154b13b86bb78b42"
  },
  {
    "path": "scripts/audit-reward-integration.cjs",
    "sha256": "7d016fe2a31adba8b9ab56e500f515c59ad9616eb41343f2c4425c20cb22e736"
  }
];
const obsolete = [
  {
    "path": "components/reward-preview/PreviewActor.tsx",
    "sha256": "4538ea041330bb793788ac3e9f92bf09df7af73593bc42b8d0847b2471f5b9db"
  },
  {
    "path": "components/reward-preview/RewardPreview.tsx",
    "sha256": "3add2b54a3caeb4b58808cbad8d696e95986cd23a9f41a1309cc2d9d733c7621"
  },
  {
    "path": "lib/rewardPreviewModel.ts",
    "sha256": "324a240eb60375633bb044e9544386a926c822d0caaef00d29dc6a056532f1f2"
  },
  {
    "path": "preview/rewards/README.md",
    "sha256": "75c9f13cf6f47ea82a26983ddd3509d9a246adbeb975389481b5105f8165cd86"
  },
  {
    "path": "preview/rewards/app/layout.tsx",
    "sha256": "eac26b9533a11db1d324af3e0d56bedeb5b80c450c779cd31bc5655c22588c2c"
  },
  {
    "path": "preview/rewards/app/page.tsx",
    "sha256": "adbd1568a0da55dd37749f2688c3b5459d621bf71fd8b953fb2d1c0931e37099"
  },
  {
    "path": "preview/rewards/app/preview.css",
    "sha256": "88631f2a744b642b8970113ea2713b2b34d9147598086965fa44d887fde890c1"
  },
  {
    "path": "preview/rewards/next-env.d.ts",
    "sha256": "85ae5aee75f011967cf2d25cbc342f62d69314e9d925f7f4aa3456fc2cffcca6"
  },
  {
    "path": "preview/rewards/next.config.mjs",
    "sha256": "afa32b3892dddf7d1cd77ad2463457841211c50b4ce1981180f0fffe765c9f7a"
  },
  {
    "path": "preview/rewards/package.json",
    "sha256": "700002410c889357d81e32bc0fb0de4305a64111b120642a394ce3136a5351b7"
  },
  {
    "path": "preview/rewards/tsconfig.json",
    "sha256": "4f81ab8ea989f02453ba096279dfef401c4d5903cb487c514b47f600a0201d3c"
  },
  {
    "path": "scripts/audit-reward-preview.cjs",
    "sha256": "81b473a51c44a63f6f231b492ee78993465a4e77d8f0acf13b39f10830b90162"
  },
  {
    "path": "scripts/preview-rewards.mjs",
    "sha256": "6e4d87ce30ad37d081b2621b1e3a64fbc33796c99e7c009acbdf2fb07bf60633"
  }
];
const runtimeEntries = [
  { path: "preview/rewards/public", kind: "link" },
  { path: "preview/rewards/.next", kind: "cache" },
  { path: "preview/rewards/node_modules", kind: "cache" },
  { path: "preview/rewards/tsconfig.tsbuildinfo", kind: "file" },
];
const hash = path => createHash("sha256").update(readFileSync(path)).digest("hex");
const stat = path => lstatSync(path, { throwIfNoEntry: false });

// Check each parent with lstat so a source folder replaced by a link cannot
// redirect a deletion into public/ or another project.
function safePath(name) {
  const path = resolve(root, name);
  if (!path.startsWith(root + sep)) throw new Error(`프로젝트 밖 경로: ${name}`);
  const parts = relative(root, path).split(sep);
  let current = root;
  for (const part of parts.slice(0, -1)) {
    current = join(current, part);
    const info = stat(current);
    if (!info) break;
    if (info.isSymbolicLink() || !info.isDirectory()) throw new Error(`연결되었거나 올바르지 않은 상위 폴더: ${relative(root, current)}`);
  }
  return path;
}

try {
  if (JSON.parse(readFileSync(join(root, "package.json"), "utf8")).name !== "roots") throw new Error("Roots 프로젝트 경로를 확인해주세요.");
  for (const file of guards) {
    const path = safePath(file.path);
    const info = stat(path);
    if (!info?.isFile() || info.isSymbolicLink() || hash(path) !== file.sha256) throw new Error(`패치 파일을 먼저 병합하거나 변경 내용을 확인해주세요: ${file.path}`);
  }

  // Finish all validation before the first unlink/rm.
  const pending = [];
  for (const file of obsolete) {
    const path = safePath(file.path);
    const info = stat(path);
    if (!info) continue;
    if (!info.isFile() || info.isSymbolicLink() || hash(path) !== file.sha256) throw new Error(`1155 기준과 다른 파일입니다. 삭제하지 않았습니다: ${file.path}`);
    pending.push({ path, size: info.size });
  }
  const runtime = [];
  for (const entry of runtimeEntries) {
    const path = safePath(entry.path);
    const info = stat(path);
    if (!info) continue;
    if (entry.kind === "link" && !info.isSymbolicLink()) throw new Error(`public이 링크가 아니므로 삭제하지 않았습니다: ${entry.path}`);
    if (entry.kind === "cache" && !info.isSymbolicLink() && !info.isDirectory()) throw new Error(`캐시 폴더 형식을 확인해주세요: ${entry.path}`);
    if (entry.kind === "file" && !info.isSymbolicLink() && !info.isFile()) throw new Error(`캐시 파일 형식을 확인해주세요: ${entry.path}`);
    runtime.push({ ...entry, path, link: info.isSymbolicLink() });
  }

  const knownSources = new Set(obsolete.map(file => file.path));
  const knownRuntime = new Set(runtimeEntries.map(entry => entry.path));
  const emptyDirectories = [];
  const finderFiles = [];
  function inspectDirectory(name) {
    const path = safePath(name);
    const info = stat(path);
    if (!info) return;
    if (info.isSymbolicLink() || !info.isDirectory()) throw new Error(`일반 폴더가 아닙니다: ${name}`);
    for (const child of readdirSync(path, { withFileTypes: true })) {
      const childName = `${name}/${child.name}`;
      if (knownSources.has(childName) || knownRuntime.has(childName)) continue;
      if (child.isDirectory()) inspectDirectory(childName);
      else if (child.isFile() && child.name === ".DS_Store") finderFiles.push(safePath(childName));
      else throw new Error(`목록에 없는 파일은 보존했습니다. 확인이 필요합니다: ${childName}`);
    }
    emptyDirectories.push(path);
  }
  inspectDirectory("preview/rewards");
  inspectDirectory("components/reward-preview");

  const bytes = pending.reduce((total, file) => total + file.size, 0);
  for (const file of pending) console.log(`${apply ? "삭제" : "삭제 대상"}: ${relative(root, file.path)}`);
  for (const entry of runtime) console.log(`${apply ? "정리" : "정리 대상"}: ${relative(root, entry.path)}${entry.link ? " (링크 자체)" : ""}`);
  if (apply) {
    for (const file of pending) unlinkSync(file.path);
    for (const entry of runtime) {
      // rmSync does not follow links inside a cache. The public link itself is
      // always unlinked explicitly, so its original images remain untouched.
      if (entry.link || entry.kind === "file") unlinkSync(entry.path);
      else rmSync(entry.path, { recursive: true, force: false });
    }
    for (const path of finderFiles) unlinkSync(path);
    for (const path of emptyDirectories) rmdirSync(path);
    const previewRoot = safePath("preview");
    if (stat(previewRoot)?.isDirectory() && readdirSync(previewRoot).length === 0) rmdirSync(previewRoot);
  }
  console.log(`${apply ? "정리 완료" : "검사 완료"}: 미리보기 소스 ${pending.length}개 · ${(bytes / 1024).toFixed(1)}KiB · 로컬 링크/캐시 ${runtime.length}개${apply ? "" : " · 아직 삭제하지 않았습니다"}`);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
