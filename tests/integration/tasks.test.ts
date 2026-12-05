import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestContext, registerAndLogin, type TestContext } from "../helpers.js";

let ctx: TestContext;
beforeAll(async () => { ctx = await createTestContext(); });
afterAll(async () => { await ctx.close(); });

type Session = Awaited<ReturnType<typeof registerAndLogin>>;
const call = (s: Session, method: "GET" | "POST" | "PATCH" | "DELETE", url: string, payload?: object) =>
  ctx.app.inject({ method, url, headers: s.headers, ...(payload ? { payload } : {}) });

describe("CRUD de tarefas", () => {
  it("cria, lê, atualiza e apaga", async () => {
    const user = await registerAndLogin(ctx);
    const dueDate = "2027-01-10T12:00:00.000Z";
    const created = await call(user, "POST", "/tasks", { title: "Estudar", description: "JWT", dueDate });
    expect(created.statusCode).toBe(201);
    const task = created.json().task;
    expect(task).toMatchObject({ title: "Estudar", status: "pending", ownerId: user.id, dueDate });

    expect((await call(user, "GET", `/tasks/${task.id}`)).json().task.id).toBe(task.id);

    const updated = await call(user, "PATCH", `/tasks/${task.id}`, { status: "done", dueDate: null });
    expect(updated.json().task).toMatchObject({ status: "done", dueDate: null, description: "JWT" });

    expect((await call(user, "DELETE", `/tasks/${task.id}`)).statusCode).toBe(204);
    expect((await call(user, "GET", `/tasks/${task.id}`)).statusCode).toBe(404);
  });

  it("pagina e filtra por status", async () => {
    const user = await registerAndLogin(ctx);
    for (let i = 0; i < 3; i++) await call(user, "POST", "/tasks", { title: `P${i}` });
    await call(user, "POST", "/tasks", { title: "F", status: "done" });

    const page = (await call(user, "GET", "/tasks?page=2&limit=3")).json();
    expect(page.pagination).toEqual({ page: 2, limit: 3, total: 4, totalPages: 2 });
    expect(page.data).toHaveLength(1);

    const done = (await call(user, "GET", "/tasks?status=done")).json();
    expect(done.data.map((t: { title: string }) => t.title)).toEqual(["F"]);
  });

  it("exige autenticação", async () => {
    expect((await ctx.app.inject({ method: "GET", url: "/tasks" })).statusCode).toBe(401);
    expect((await ctx.app.inject({ method: "POST", url: "/tasks", payload: {} })).statusCode).toBe(401);
  });
});

describe("validação", () => {
  it.each([
    ["sem título", {}],
    ["título vazio", { title: " " }],
    ["título longo", { title: "a".repeat(201) }],
    ["descrição longa", { title: "a", description: "a".repeat(5001) }],
    ["status inválido", { title: "a", status: "x" }],
    ["prazo inválido", { title: "a", dueDate: "amanhã" }],
    ["campo desconhecido", { title: "a", extra: 1 }],
  ])("rejeita criação %s", async (_label, payload) => {
    const user = await registerAndLogin(ctx);
    expect((await call(user, "POST", "/tasks", payload)).statusCode).toBe(400);
  });

  it.each(["page=0", "limit=101", "limit=abc", "status=x", "foo=1"])("rejeita query %s", async (query) => {
    const user = await registerAndLogin(ctx);
    expect((await call(user, "GET", `/tasks?${query}`)).statusCode).toBe(400);
  });

  it("rejeita id inválido, atualização vazia e troca de dono", async () => {
    const user = await registerAndLogin(ctx);
    expect((await call(user, "GET", "/tasks/123")).statusCode).toBe(400);
    const task = (await call(user, "POST", "/tasks", { title: "a" })).json().task;
    expect((await call(user, "PATCH", `/tasks/${task.id}`, {})).statusCode).toBe(400);
    expect((await call(user, "PATCH", `/tasks/${task.id}`, { ownerId: randomUUID() })).statusCode).toBe(400);
  });
});

describe("permissões", () => {
  it("user não acessa tarefa de outro usuário", async () => {
    const owner = await registerAndLogin(ctx);
    const intruder = await registerAndLogin(ctx);
    const task = (await call(owner, "POST", "/tasks", { title: "privada" })).json().task;

    expect((await call(intruder, "GET", `/tasks/${task.id}`)).statusCode).toBe(404);
    expect((await call(intruder, "PATCH", `/tasks/${task.id}`, { title: "x" })).statusCode).toBe(404);
    expect((await call(intruder, "DELETE", `/tasks/${task.id}`)).statusCode).toBe(404);
    expect((await call(intruder, "GET", "/tasks")).json().data).toEqual([]);
    expect((await call(owner, "GET", `/tasks/${task.id}`)).json().task.title).toBe("privada");
  });

  it("user não cria tarefa em nome de outro", async () => {
    const owner = await registerAndLogin(ctx);
    const intruder = await registerAndLogin(ctx);
    expect((await call(intruder, "POST", "/tasks", { title: "x", ownerId: owner.id })).statusCode).toBe(403);
  });

  it("admin acessa e gerencia todas as tarefas", async () => {
    const owner = await registerAndLogin(ctx);
    const admin = await registerAndLogin(ctx, "admin");
    const task = (await call(owner, "POST", "/tasks", { title: "do user" })).json().task;

    expect((await call(admin, "GET", `/tasks/${task.id}`)).statusCode).toBe(200);
    expect((await call(admin, "GET", "/tasks?limit=100")).json().data.map((t: { id: string }) => t.id)).toContain(task.id);
    expect((await call(admin, "PATCH", `/tasks/${task.id}`, { status: "done" })).statusCode).toBe(200);
    const assigned = await call(admin, "POST", "/tasks", { title: "atribuída", ownerId: owner.id });
    expect(assigned.json().task.ownerId).toBe(owner.id);
    expect((await call(admin, "POST", "/tasks", { title: "x", ownerId: randomUUID() })).statusCode).toBe(400);
    expect((await call(admin, "DELETE", `/tasks/${task.id}`)).statusCode).toBe(204);
  });
});
