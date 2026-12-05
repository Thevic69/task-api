import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { loadConfig } from "../../src/config.js";

const valid = () => ({
  DATABASE_URL: "file:./x.db",
  JWT_ACCESS_SECRET: randomBytes(48).toString("base64url"),
});

describe("loadConfig", () => {
  it("carrega variáveis válidas com padrões", () => {
    const config = loadConfig(valid());
    expect(config.port).toBe(3000);
    expect(config.host).toBe("127.0.0.1");
    expect(config.rateLimitMax).toBe(10);
  });

  it.each(["DATABASE_URL", "JWT_ACCESS_SECRET"])("falha sem %s", (key) => {
    const env: Record<string, string> = valid();
    delete env[key];
    expect(() => loadConfig(env)).toThrow(key);
  });

  it("falha com segredo curto sem revelar o valor", () => {
    const short = randomBytes(6).toString("hex");
    let message = "";
    try {
      loadConfig({ ...valid(), JWT_ACCESS_SECRET: short });
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toContain("JWT_ACCESS_SECRET");
    expect(message).not.toContain(short);
  });
});
