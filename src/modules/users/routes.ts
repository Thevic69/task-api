import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { conflict, notFound } from "../../lib/errors.js";
import { hasSomeField, idParams, nameSchema, paginated, paginationQuery } from "../../lib/schemas.js";
import { authenticate, currentUser, requireAdmin } from "../../plugins/auth.js";
import { publicUser } from "./public.js";

const updateBody = z
  .strictObject({ name: nameSchema.optional(), role: z.enum(["user", "admin"]).optional() })
  .refine(hasSomeField, "Informe ao menos um campo");

export async function userRoutes(app: FastifyInstance) {
  const { prisma } = app;
  app.addHook("onRequest", authenticate);
  app.addHook("onRequest", requireAdmin);

  async function findUser(id: string) {
    const user = await prisma.user.findUnique({ where: { id }, select: publicUser });
    if (!user) throw notFound();
    return user;
  }

  app.get("/", async (request) => {
    const { page, limit } = paginationQuery.parse(request.query);
    const [data, total] = await Promise.all([
      prisma.user.findMany({
        select: publicUser, orderBy: [{ createdAt: "desc" }, { id: "asc" }],
        skip: (page - 1) * limit, take: limit,
      }),
      prisma.user.count(),
    ]);
    return paginated(data, total, page, limit);
  });

  app.get("/:id", async (request) => ({ user: await findUser(idParams.parse(request.params).id) }));

  app.patch("/:id", async (request) => {
    const { id } = idParams.parse(request.params);
    const body = updateBody.parse(request.body);
    if (id === currentUser(request).id && body.role && body.role !== "admin") {
      throw conflict("Você não pode remover a própria role de admin");
    }
    await findUser(id);
    return { user: await prisma.user.update({ where: { id }, data: body, select: publicUser }) };
  });

  app.delete("/:id", async (request, reply) => {
    const { id } = idParams.parse(request.params);
    if (id === currentUser(request).id) throw conflict("Você não pode remover a própria conta");
    await findUser(id);
    await prisma.user.delete({ where: { id } });
    return reply.status(204).send();
  });
}
