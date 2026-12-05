import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { hashPassword, verifyPassword } from "../../src/lib/password.js";
import { generateRefreshToken, hashRefreshToken } from "../../src/lib/tokens.js";

describe("senha", () => {
  it("gera hash argon2id e verifica", async () => {
    const password = randomBytes(18).toString("base64url");
    const hash = await hashPassword(password);
    expect(hash.startsWith("$argon2id$")).toBe(true);
    expect(hash).not.toContain(password);
    expect(await verifyPassword(hash, password)).toBe(true);
    expect(await verifyPassword(hash, `${password}x`)).toBe(false);
  });
});

describe("refresh token", () => {
  it("é aleatório e longo", () => {
    const a = generateRefreshToken();
    expect(a).not.toBe(generateRefreshToken());
    expect(a.length).toBeGreaterThanOrEqual(43);
  });

  it("tem hash SHA-256 determinístico, diferente do valor", () => {
    const token = generateRefreshToken();
    expect(hashRefreshToken(token)).toMatch(/^[0-9a-f]{64}$/);
    expect(hashRefreshToken(token)).toBe(hashRefreshToken(token));
    expect(hashRefreshToken(token)).not.toBe(token);
  });
});
