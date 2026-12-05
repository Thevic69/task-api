import type { FastifyInstance, FastifyRequest } from "fastify";
import { badRequest, forbidden, notFound } from "../../lib/errors.js";
import { idParams, paginated } from "../../lib/schemas.js";
import { authenticate, currentUser, type AuthUser } from "../../plugins/auth.js";
import { createTaskBody, listTasksQuery, updateTaskBody } from "./schemas.js";

/** Filtro de posse aplicado a toda consulta: admin vê tudo, user só o que é dele. */
const scope = (user: AuthUser) => (user.role === "admin" ? {} : { ownerId: user.id });

export async function taskRoutes(app: FastifyInstance) {
  const { prisma } = app;
  app.addHook("onRequest", authenticate);

  // Tarefa alheia responde 404, igual a uma inexistente.
  async function findTask(request: FastifyRequest) {
    const { id } = idParams.parse(request.params);
    const task = await prisma.task.findFirst({ where: { id, ...scope(currentUser(request)) } });
    if (!task) throw notFound();
    return task;
  }

  app.post("/", async (request, reply) => {
    const user = currentUser(request);
    const { ownerId = user.id, ...data } = createTaskBody.parse(request.body);
    if (ownerId !== user.id) {
      if (user.role !== "admin") throw forbidden();
      if (!(await prisma.user.findUnique({ where: { id: ownerId } }))) throw badRequest("Dono inexistente");
    }
    const task = await prisma.task.create({ data: { ...data, ownerId } });
    return reply.status(201).send({ task });
  });

  app.get("/", async (request) => {
    const { page, limit, status } = listTasksQuery.parse(request.query);
    const where = { ...scope(currentUser(request)), ...(status ? { status } : {}) };
    const [data, total] = await Promise.all([
      prisma.task.findMany({
        where, orderBy: [{ createdAt: "desc" }, { id: "asc" }],
        skip: (page - 1) * limit, take: limit,
      }),
      prisma.task.count({ where }),
    ]);
    return paginated(data, total, page, limit);
  });

  app.get("/:id", async (request) => ({ task: await findTask(request) }));

  app.patch("/:id", async (request) => {
    const { id } = await findTask(request);
    const data = updateTaskBody.parse(request.body);
    return { task: await prisma.task.update({ where: { id }, data }) };
  });

  app.delete("/:id", async (request, reply) => {
    const { id } = await findTask(request);
    await prisma.task.delete({ where: { id } });
    return reply.status(204).send();
  });
}
