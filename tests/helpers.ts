import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Database from "better-sqlite3";
import type { FastifyInstance } from "fastify";
import { buildApp } from "../src/app.js";
import type { Config } from "../src/config.js";

export interface TestContext {
  app: FastifyInstance;
  config: Config;
  close: () => Promise<void>;
}

export async function createTestContext(overrides: Partial<Config> = {}): Promise<TestContext> {
  const dir = mkdtempSync(join(tmpdir(), "task-api-"));
  const file = join(dir, "test.db");
  const db = new Database(file);
  const migrations = join(process.cwd(), "prisma", "migrations");
  for (const name of readdirSync(migrations).sort()) {
    const path = join(migrations, name);
    if (statSync(path).isDirectory()) db.exec(readFileSync(join(path, "migration.sql"), "utf8"));
  }
  db.close();

  const config: Config = {
    databaseUrl: `file:${file.replaceAll("\\", "/")}`,
    jwtAccessSecret: randomBytes(48).toString("base64url"),
    host: "127.0.0.1",
    port: 0,
    rateLimitMax: 1000,
    rateLimitWindowMs: 60_000,
    ...overrides,
  };
  const app = await buildApp(config);
  await app.ready();
  return {
    app,
    config,
    close: async () => {
      await app.close();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}

/** Credenciais geradas em tempo de execução: nenhuma senha fixa no repositório. */
export function newCredentials() {
  return {
    email: `${randomUUID()}@example.com`,
    password: randomBytes(18).toString("base64url"),
    name: "Pessoa Teste",
  };
}

export async function registerAndLogin(ctx: TestContext, role: "user" | "admin" = "user") {
  const creds = newCredentials();
  const reg = await ctx.app.inject({ method: "POST", url: "/auth/register", payload: creds });
  if (reg.statusCode !== 201) throw new Error(`register failed: ${reg.statusCode} ${reg.body}`);
  const id: string = reg.json().user.id;
  if (role === "admin") await ctx.app.prisma.user.update({ where: { id }, data: { role } });
  const tokens = await login(ctx, creds);
  return { id, creds, ...tokens, headers: bearer(tokens.accessToken) };
}

export async function login(ctx: TestContext, creds: { email: string; password: string }) {
  const res = await ctx.app.inject({
    method: "POST",
    url: "/auth/login",
    payload: { email: creds.email, password: creds.password },
  });
  if (res.statusCode !== 200) throw new Error(`login failed: ${res.statusCode} ${res.body}`);
  return res.json() as { accessToken: string; refreshToken: string; expiresIn: number };
}

export const bearer = (token: string) => ({ authorization: `Bearer ${token}` });

export function decodeJwt(token: string): Record<string, unknown> {
  return JSON.parse(Buffer.from(token.split(".")[1]!, "base64url").toString("utf8"));
}

export function signJwt(payload: object, secret: string, alg = "HS256"): string {
  const encode = (v: object) => Buffer.from(JSON.stringify(v)).toString("base64url");
  const data = `${encode({ alg, typ: "JWT" })}.${encode(payload)}`;
  const signature = alg === "none" ? "" : createHmac("sha256", secret).update(data).digest("base64url");
  return `${data}.${signature}`;
}
