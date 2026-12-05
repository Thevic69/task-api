import type { FastifyInstance } from "fastify";
import type { Config } from "../../config.js";
import { authenticate, currentUser } from "../../plugins/auth.js";
import { publicUser } from "../users/public.js";
import { loginBody, refreshBody, registerBody } from "./schemas.js";
import { createAuthService } from "./service.js";

export async function authRoutes(app: FastifyInstance, { config }: { config: Config }) {
  const service = await createAuthService(app);
  const limited = {
    config: { rateLimit: { max: config.rateLimitMax, timeWindow: config.rateLimitWindowMs } },
  };

  app.post("/register", limited, async (request, reply) => {
    const user = await service.register(registerBody.parse(request.body));
    return reply.status(201).send({ user });
  });

  app.post("/login", limited, async (request) => {
    const { email, password } = loginBody.parse(request.body);
    return service.login(email, password);
  });

  app.post("/refresh", limited, async (request) => service.refresh(refreshBody.parse(request.body).refreshToken));

  app.post("/logout", async (request, reply) => {
    await service.logout(refreshBody.parse(request.body).refreshToken);
    return reply.status(204).send();
  });

  app.get("/me", { onRequest: authenticate }, async (request) => ({
    user: await app.prisma.user.findUniqueOrThrow({ where: { id: currentUser(request).id }, select: publicUser }),
  }));
}
