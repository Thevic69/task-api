import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestContext, registerAndLogin, type TestContext } from "../helpers.js";

let ctx: TestContext;
beforeAll(async () => { ctx = await createTestContext(); });
afterAll(async () => { await ctx.close(); });

type Session = Awaited<ReturnType<typeof registerAndLogin>>;
const call = (s: Session, method: "GET" | "PATCH" | "DELETE", url: string, payload?: object) =>
  ctx.app.inject({ method, url, headers: s.headers, ...(payload ? { payload } : {}) });

describe("gestão de usuários", () => {
  it("é proibida para role user", async () => {
    const user = await registerAndLogin(ctx);
    expect((await call(user, "GET", "/users")).statusCode).toBe(403);
    expect((await call(user, "GET", `/users/${user.id}`)).statusCode).toBe(403);
    expect((await call(user, "PATCH", `/users/${user.id}`, { role: "admin" })).statusCode).toBe(403);
    expect((await call(user, "DELETE", `/users/${user.id}`)).statusCode).toBe(403);
  });

  it("admin lista, consulta, altera e remove sem ver hashes", async () => {
    const admin = await registerAndLogin(ctx, "admin");
    const user = await registerAndLogin(ctx);
    const list = await call(admin, "GET", "/users?limit=100");
    expect(list.statusCode).toBe(200);
    expect(list.body).not.toContain("passwordHash");
    expect((await call(admin, "GET", `/users/${user.id}`)).json().user.id).toBe(user.id);
    expect((await call(admin, "PATCH", `/users/${user.id}`, { name: "Novo" })).json().user.name).toBe("Novo");
    expect((await call(admin, "DELETE", `/users/${user.id}`)).statusCode).toBe(204);
    expect((await call(user, "GET", "/auth/me")).statusCode).toBe(401);
    expect((await call(admin, "GET", `/users/${randomUUID()}`)).statusCode).toBe(404);
  });

  it("mudança de role vale imediatamente", async () => {
    const admin = await registerAndLogin(ctx, "admin");
    const user = await registerAndLogin(ctx);
    await call(admin, "PATCH", `/users/${user.id}`, { role: "admin" });
    expect((await call(user, "GET", "/users")).statusCode).toBe(200);
    await call(admin, "PATCH", `/users/${user.id}`, { role: "user" });
    expect((await call(user, "GET", "/users")).statusCode).toBe(403);
  });

  it("admin não se rebaixa nem se remove", async () => {
    const admin = await registerAndLogin(ctx, "admin");
    expect((await call(admin, "PATCH", `/users/${admin.id}`, { role: "user" })).statusCode).toBe(409);
    expect((await call(admin, "DELETE", `/users/${admin.id}`)).statusCode).toBe(409);
  });

  it("valida a entrada", async () => {
    const admin = await registerAndLogin(ctx, "admin");
    expect((await call(admin, "PATCH", `/users/${admin.id}`, { role: "root" })).statusCode).toBe(400);
    expect((await call(admin, "PATCH", `/users/${admin.id}`, { passwordHash: "x" })).statusCode).toBe(400);
    expect((await call(admin, "GET", "/users/abc")).statusCode).toBe(400);
  });
});
