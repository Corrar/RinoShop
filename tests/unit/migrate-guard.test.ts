import { describe, expect, it } from "vitest";
import { migrationGuard } from "../../scripts/migrate-guard.mjs";

describe("migrationGuard", () => {
  it("produção migra (Vercel, Render ou local)", () => {
    expect(migrationGuard({ VERCEL_ENV: "production" }).ok).toBe(true);
    expect(migrationGuard({ RENDER: "true", IS_PULL_REQUEST: "false" }).ok).toBe(true);
    expect(migrationGuard({}).ok).toBe(true);
  });

  it("preview não mexe no banco", () => {
    expect(migrationGuard({ VERCEL_ENV: "preview" }).ok).toBe(false);
    expect(migrationGuard({ RENDER: "true", IS_PULL_REQUEST: "true" }).ok).toBe(false);
    expect(migrationGuard({ VERCEL_ENV: "production", SKIP_MIGRATIONS: "1" }).ok).toBe(false);
  });
});
