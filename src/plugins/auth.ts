import fastifyJwt from "@fastify/jwt";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { Config } from "../config.js";
import type { Role } from "../generated/prisma/client.js";
import { forbidden, unauthorized } from "../lib/errors.js";
import { ACCESS_TOKEN_TTL_SECONDS } from "../lib/tokens.js";

const ISSUER = "task-api";
const AUDIENCE = "task-api-clients";

export interface AuthUser {
  id: string;
  role: Role;
}

declare module "@fastify/jwt" {
  interface FastifyJWT {
    payload: { sub: string; sid: string };
    user: { sub: string; sid: string };
  }
}

declare module "fastify" {
  interface FastifyRequest {
    auth: AuthUser | null;
  }
}

export async function registerAuth(app: FastifyInstance, config: Config): Promise<void> {
  await app.register(fastifyJwt, {
    secret: config.jwtAccessSecret,
    sign: { algorithm: "HS256", expiresIn: ACCESS_TOKEN_TTL_SECONDS, iss: ISSUER, aud: AUDIENCE },
    verify: {
      algorithms: ["HS256"],
      allowedIss: ISSUER,
      allowedAud: AUDIENCE,
      requiredClaims: ["sub", "sid", "exp", "iss", "aud"],
    },
  });
  app.decorateRequest("auth", null);
}

/** Valida o JWT e confere no banco se a sessão segue ativa. A role vem do banco, não do token. */
export async function authenticate(request: FastifyRequest): Promise<void> {
  try {
    await request.jwtVerify();
  } catch {
    throw unauthorized();
  }
  const { sub, sid } = request.user;
  const session = await request.server.prisma.session.findFirst({
    where: { id: sid, userId: sub, revokedAt: null },
    select: { user: { select: { id: true, role: true } } },
  });
  if (!session) throw unauthorized();
  request.auth = session.user;
}

export function currentUser(request: FastifyRequest): AuthUser {
  if (!request.auth) throw unauthorized();
  return request.auth;
}

export async function requireAdmin(request: FastifyRequest): Promise<void> {
  if (currentUser(request).role !== "admin") throw forbidden();
}
