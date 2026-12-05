import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestContext, registerAndLogin, type TestContext } from "../helpers.js";

let ctx: TestContext;
beforeAll(async () => { ctx = await createTestContext(); });
afterAll(async () => { await ctx.close(); });

const statuses = async (url: string, headers: Record<string, string>) =>
  (await Promise.all([1, 2, 3].map(() => ctx.app.inject({ method: "DELETE", url, headers }))))
    .map((r) => r.statusCode)
    .sort();

describe("remoções simultâneas", () => {
  it("tarefa: uma remove, as demais recebem 404", async () => {
    const user = await registerAndLogin(ctx);
    const res = await ctx.app.inject({ method: "POST", url: "/tasks", headers: user.headers, payload: { title: "a" } });
    expect(await statuses(`/tasks/${res.json().task.id}`, user.headers)).toEqual([204, 404, 404]);
  });

  it("usuário: uma remove, as demais recebem 404", async () => {
    const admin = await registerAndLogin(ctx, "admin");
    const user = await registerAndLogin(ctx);
    expect(await statuses(`/users/${user.id}`, admin.headers)).toEqual([204, 404, 404]);
  });
});
