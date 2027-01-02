// Credential resolution for manual Playwright audit scripts.
// No credentials are committed: set E2E_ADMIN_USERNAME / E2E_ADMIN_PASSWORD
// (and E2E_TRADER_USERNAME / E2E_TRADER_PASSWORD for role-gating checks).
// SEED_ADMIN_USERNAME / SEED_ADMIN_PASSWORD and SEED_SAMPLE_USER_PASSWORD are
// accepted as aliases so the same env values used for seeding work here.
function firstEnv(names) {
  for (const name of names) {
    const value = process.env[name];
    if (value && value.trim().length > 0) return value.trim();
  }
  return undefined;
}

function requiredEnv(label, names) {
  const value = firstEnv(names);
  if (!value) {
    throw new Error(
      `Missing ${label}. Set ${names.join(" or ")} before running this audit script.`,
    );
  }
  return value;
}

export function getAdminCredentials() {
  const username = requiredEnv("admin username", [
    "E2E_ADMIN_USERNAME",
    "SEED_ADMIN_USERNAME",
  ]);
  const password = requiredEnv("admin password", [
    "E2E_ADMIN_PASSWORD",
    "SEED_ADMIN_PASSWORD",
  ]);
  return { username, password };
}

export function getTraderCredentials() {
  const username = firstEnv(["E2E_TRADER_USERNAME"]) || "trader@kuberalpha.com";
  const password = requiredEnv("trader password", [
    "E2E_TRADER_PASSWORD",
    "SEED_SAMPLE_USER_PASSWORD",
  ]);
  return { username, password };
}
