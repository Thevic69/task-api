import helmet from "@fastify/helmet";
import rateLimit from "@fastify/rate-limit";
import Fastify, { type FastifyServerOptions } from "fastify";
import type { Config } from "./config.js";
import type { PrismaClient } from "./generated/prisma/client.js";
import { createPrisma } from "./lib/db.js";
import { authRoutes } from "./modules/auth/routes.js";
import { taskRoutes } from "./modules/tasks/routes.js";
import { userRoutes } from "./modules/users/routes.js";
import { registerAuth } from "./plugins/auth.js";
import { registerErrorHandling } from "./plugins/errors.js";

declare module "fastify" {
  interface FastifyInstance {
    prisma: PrismaClient;
  }
}

export async function buildApp(config: Config, options: { logger?: FastifyServerOptions["logger"] } = {}) {
  const app = Fastify({ logger: options.logger ?? false, bodyLimit: 16 * 1024 });

  const prisma = createPrisma(config.databaseUrl);
  app.decorate("prisma", prisma);
  app.addHook("onClose", async () => prisma.$disconnect());

  registerErrorHandling(app);
  await app.register(helmet);
  await app.register(rateLimit, { global: false });
  app.addHook("onSend", async (_request, reply) => {
    reply.header("cache-control", "no-store");
  });
  await registerAuth(app, config);

  app.get("/health", async () => ({ status: "ok" }));
  await app.register(authRoutes, { prefix: "/auth", config });
  await app.register(userRoutes, { prefix: "/users" });
  await app.register(taskRoutes, { prefix: "/tasks" });

  return app;
}
