import { afterEach, describe, expect, it, vi } from "vitest";
import { createTestContext, newCredentials, registerAndLogin, type TestContext } from "../helpers.js";

let ctx: TestContext;
afterEach(async () => { vi.restoreAllMocks(); await ctx.close(); });

describe("rate limit", () => {
  it.each(["/auth/login", "/auth/refresh"])("limita %s", async (url) => {
    ctx = await createTestContext({ rateLimitMax: 3 });
    const statuses: number[] = [];
    for (let i = 0; i < 4; i++) {
      // X-Forwarded-For forjado não pode contornar o limite
      const res = await ctx.app.inject({
        method: "POST", url, payload: {}, headers: { "x-forwarded-for": `10.0.0.${i}` },
      });
      statuses.push(res.statusCode);
    }
    expect(statuses).toEqual([400, 400, 400, 429]);
  });
});

describe("erros", () => {
  it("não expõe detalhes internos", async () => {
    ctx = await createTestContext();
    const session = await registerAndLogin(ctx);
    vi.spyOn(ctx.app.prisma.task, "findMany").mockRejectedValue(new Error("SQLITE_ERROR in C:/segredo/db"));
    const res = await ctx.app.inject({ method: "GET", url: "/tasks", headers: session.headers });
    expect(res.statusCode).toBe(500);
    expect(res.json()).toEqual({ error: { code: "INTERNAL_ERROR", message: "Erro interno" } });
  });

  it("trata JSON inválido, corpo grande e rota inexistente", async () => {
    ctx = await createTestContext();
    const broken = await ctx.app.inject({
      method: "POST", url: "/auth/register", payload: "{oops", headers: { "content-type": "application/json" },
    });
    expect(broken.statusCode).toBe(400);
    expect(broken.body).not.toContain("oops");
    const huge = await ctx.app.inject({
      method: "POST", url: "/auth/register", payload: { ...newCredentials(), name: "a".repeat(70_000) },
    });
    expect(huge.statusCode).toBe(413);
    expect((await ctx.app.inject({ method: "GET", url: "/nada" })).statusCode).toBe(404);
  });

  it("envia cabeçalhos de segurança", async () => {
    ctx = await createTestContext();
    const res = await ctx.app.inject({ method: "GET", url: "/health" });
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
    expect(res.headers["cache-control"]).toBe("no-store");
  });
});
