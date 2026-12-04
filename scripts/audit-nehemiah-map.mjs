// Compatibility entry for the original package script; all maps share one model.
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
require("./audit-reward-integration.cjs").runRewardIntegrationAudit();
