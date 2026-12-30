// Only recognize invitation return paths. Never use the message language
// as a language or Bible preference when authentication returns to an invite.
export function isInviteDestination(path: string | null | undefined): boolean {
  if (!path || !path.startsWith("/") || path.startsWith("//") || path.includes("\\")) return false;
  const [route, query] = path.split("#", 1)[0].split("?", 2);
  if (route === "/join") return !!new URLSearchParams(query).get("group");
  if (route === "/companions") return !!new URLSearchParams(query).get("invite");
  return false;
}
