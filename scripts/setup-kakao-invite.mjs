// Run from the Mac once: node scripts/setup-kakao-invite.mjs
// Only accept the kakao-prefixed scheme. Never request an admin key.
import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
const target = fileURLToPath(new URL("../.env.kakao.xcconfig", import.meta.url));
const pattern = /^ROOTS_KAKAO_SCHEME=kakao[a-f0-9]{32}$/;
function fail(message) { console.error(message); process.exit(1); }
const check = process.argv[2] === "--check";
if (!check) {
  let input;
  if (process.stdin.isTTY) {
    const silent = new Writable({ write(_chunk, _enc, done) { done(); } });
    const inputLine = createInterface({ input: process.stdin, output: silent, terminal: true });
    process.stdout.write("카카오 대표 네이티브 앱 스킴(kakao로 시작)을 붙여 넣고 Enter를 누르세요. 입력값은 보이지 않습니다.\n");
    try { input = await inputLine.question(""); }
    finally { inputLine.close(); }
  } else input = readFileSync(0, "utf8");
  const value = input.trim().replace(/:\/\/(?:kakaolink\/?)?$/, "");
  if (!/^kakao[a-f0-9]{32}$/.test(value)) fail("형식이 맞지 않습니다. kakao로 시작하는 대표 네이티브 앱 스킴을 복사해 주세요.");
  const line = "ROOTS_KAKAO_SCHEME=" + value;
  if (existsSync(target)) {
    if (readFileSync(target, "utf8").trim() !== line) fail("다른 설정이 있어 덮어쓰지 않았습니다. .env.kakao.xcconfig를 확인해 주세요.");
  } else writeFileSync(target, line + "\n", { mode: 0o600, flag: "wx" });
}
if (!existsSync(target) || !pattern.test(readFileSync(target, "utf8").trim())) fail("네이티브 앱 스킴이 아직 설정되지 않았습니다.");
console.log("Android · iOS 공통 카카오 스킴 파일 형식 확인 완료. 실제 등록값과 앱 연결은 기기에서 확인해 주세요.");
