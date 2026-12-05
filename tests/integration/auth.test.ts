import { randomBytes, randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { hashRefreshToken } from "../../src/lib/tokens.js";
import {
  bearer, createTestContext, decodeJwt, login, newCredentials, registerAndLogin, signJwt, type TestContext,
} from "../helpers.js";

let ctx: TestContext;
beforeAll(async () => { ctx = await createTestContext(); });
afterAll(async () => { await ctx.close(); });

const post = (url: string, payload: object) => ctx.app.inject({ method: "POST", url, payload });
const me = (token: string) => ctx.app.inject({ method: "GET", url: "/auth/me", headers: bearer(token) });

describe("cadastro", () => {
  it("cria usuário com role user sem expor o hash", async () => {
    const creds = newCredentials();
    const res = await post("/auth/register", creds);
    expect(res.statusCode).toBe(201);
    expect(res.json().user).toMatchObject({ email: creds.email, role: "user" });
    expect(res.body).not.toContain("passwordHash");
    expect(res.body).not.toContain("argon2");
    const stored = await ctx.app.prisma.user.findUniqueOrThrow({ where: { email: creds.email } });
    expect(stored.passwordHash.startsWith("$argon2id$")).toBe(true);
  });

  it("rejeita tentativa de escolher a role", async () => {
    const creds = newCredentials();
    const res = await post("/auth/register", { ...creds, role: "admin" });
    expect(res.statusCode).toBe(400);
    expect(await ctx.app.prisma.user.findUnique({ where: { email: creds.email } })).toBeNull();
  });

  it("rejeita e-mail duplicado, ignorando maiúsculas", async () => {
    const creds = newCredentials();
    await post("/auth/register", creds);
    const res = await post("/auth/register", { ...creds, email: creds.email.toUpperCase() });
    expect(res.statusCode).toBe(409);
  });

  it.each([
    ["e-mail inválido", { email: "nao-e-email" }],
    ["senha curta", { password: "abc" }],
    ["senha longa demais", { password: "a".repeat(129) }],
    ["nome vazio", { name: "   " }],
    ["tipo errado", { email: 123 }],
  ])("rejeita %s", async (_label, patch) => {
    const res = await post("/auth/register", { ...newCredentials(), ...patch });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe("VALIDATION_ERROR");
  });
});

describe("login e perfil", () => {
  it("devolve tokens com validade de 15 min e 7 dias", async () => {
    const session = await registerAndLogin(ctx);
    expect(session.expiresIn).toBe(900);
    const claims = decodeJwt(session.accessToken) as { exp: number; iat: number };
    expect(claims.exp - claims.iat).toBe(900);
    const row = await ctx.app.prisma.refreshToken.findUniqueOrThrow({
      where: { tokenHash: hashRefreshToken(session.refreshToken) },
    });
    const days = (row.expiresAt.getTime() - row.createdAt.getTime()) / 86_400_000;
    expect(days).toBeCloseTo(7, 2);
  });

  it("não salva o refresh token em texto puro", async () => {
    const session = await registerAndLogin(ctx);
    const rows = await ctx.app.prisma.refreshToken.findMany();
    expect(rows.some((r) => r.tokenHash === session.refreshToken)).toBe(false);
  });

  it("responde igual para senha errada e e-mail inexistente", async () => {
    const { creds } = await registerAndLogin(ctx);
    const wrong = await post("/auth/login", { email: creds.email, password: randomUUID() });
    const unknown = await post("/auth/login", { email: newCredentials().email, password: randomUUID() });
    expect(wrong.statusCode).toBe(401);
    expect(unknown.statusCode).toBe(401);
    expect(wrong.json()).toEqual(unknown.json());
  });

  it("retorna o perfil do usuário logado", async () => {
    const session = await registerAndLogin(ctx);
    const res = await me(session.accessToken);
    expect(res.statusCode).toBe(200);
    expect(res.json().user).toMatchObject({ id: session.id, email: session.creds.email });
    expect(res.body).not.toContain("passwordHash");
  });
});

describe("access token inválido", () => {
  it("rejeita ausência de token", async () => {
    const res = await ctx.app.inject({ method: "GET", url: "/auth/me" });
    expect(res.statusCode).toBe(401);
  });

  it("rejeita token malformado, adulterado, expirado, com outro segredo ou sem assinatura", async () => {
    const session = await registerAndLogin(ctx);
    const claims = decodeJwt(session.accessToken);
    const now = Math.floor(Date.now() / 1000);
    const secret = ctx.config.jwtAccessSecret;
    // controle: o assinador do teste gera tokens aceitos quando válidos
    expect((await me(signJwt(claims, secret))).statusCode).toBe(200);

    const [header, , signature] = session.accessToken.split(".");
    const forged = Buffer.from(JSON.stringify({ ...claims, sub: randomUUID() })).toString("base64url");
    const bad = {
      malformed: "abc.def",
      tampered: `${header}.${forged}.${signature}`,
      expired: signJwt({ ...claims, iat: now - 1000, exp: now - 100 }, secret),
      wrongSecret: signJwt(claims, randomBytes(48).toString("base64url")),
      unsigned: signJwt(claims, secret, "none"),
      wrongAudience: signJwt({ ...claims, aud: "outro" }, secret),
      noExpiry: signJwt({ ...claims, exp: undefined }, secret),
    };
    for (const [label, token] of Object.entries(bad)) {
      expect((await me(token)).statusCode, label).toBe(401);
    }
  });
});

describe("refresh", () => {
  it("rotaciona o refresh token", async () => {
    const session = await registerAndLogin(ctx);
    const res = await post("/auth/refresh", { refreshToken: session.refreshToken });
    expect(res.statusCode).toBe(200);
    expect(res.json().refreshToken).not.toBe(session.refreshToken);
    expect((await me(res.json().accessToken)).statusCode).toBe(200);
    const next = await post("/auth/refresh", { refreshToken: res.json().refreshToken });
    expect(next.statusCode).toBe(200);
  });

  it("revoga toda a sessão no reuso de um token antigo", async () => {
    const session = await registerAndLogin(ctx);
    const other = await login(ctx, session.creds);
    const rotated = (await post("/auth/refresh", { refreshToken: session.refreshToken })).json();

    const reuse = await post("/auth/refresh", { refreshToken: session.refreshToken });
    expect(reuse.statusCode).toBe(401);
    expect((await post("/auth/refresh", { refreshToken: rotated.refreshToken })).statusCode).toBe(401);
    expect((await me(rotated.accessToken)).statusCode).toBe(401);
    expect((await me(session.accessToken)).statusCode).toBe(401);
    // outra sessão do mesmo usuário continua válida
    expect((await me(other.accessToken)).statusCode).toBe(200);
  });

  it("trata duas renovações simultâneas como reuso", async () => {
    const session = await registerAndLogin(ctx);
    const results = await Promise.all([1, 2].map(() => post("/auth/refresh", { refreshToken: session.refreshToken })));
    expect(results.map((r) => r.statusCode).sort()).toEqual([200, 401]);
    const winner = results.find((r) => r.statusCode === 200)!.json();
    expect((await post("/auth/refresh", { refreshToken: winner.refreshToken })).statusCode).toBe(401);
  });

  it("rejeita refresh token expirado", async () => {
    const session = await registerAndLogin(ctx);
    await ctx.app.prisma.refreshToken.update({
      where: { tokenHash: hashRefreshToken(session.refreshToken) },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    expect((await post("/auth/refresh", { refreshToken: session.refreshToken })).statusCode).toBe(401);
  });

  it("rejeita token desconhecido e corpo inválido", async () => {
    expect((await post("/auth/refresh", { refreshToken: randomBytes(32).toString("base64url") })).statusCode).toBe(401);
    expect((await post("/auth/refresh", {})).statusCode).toBe(400);
  });
});

describe("logout", () => {
  it("invalida o refresh token e a sessão, de forma idempotente", async () => {
    const session = await registerAndLogin(ctx);
    expect((await post("/auth/logout", { refreshToken: session.refreshToken })).statusCode).toBe(204);
    expect((await post("/auth/refresh", { refreshToken: session.refreshToken })).statusCode).toBe(401);
    expect((await me(session.accessToken)).statusCode).toBe(401);
    expect((await post("/auth/logout", { refreshToken: session.refreshToken })).statusCode).toBe(204);
  });
});
