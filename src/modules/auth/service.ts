import { randomBytes } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { Prisma } from "../../generated/prisma/client.js";
import { conflict, unauthorized } from "../../lib/errors.js";
import { hashPassword, verifyPassword } from "../../lib/password.js";
import {
  ACCESS_TOKEN_TTL_SECONDS, REFRESH_TOKEN_TTL_MS, generateRefreshToken, hashRefreshToken,
} from "../../lib/tokens.js";
import { publicUser } from "../users/public.js";

const invalidCredentials = () => unauthorized("Credenciais inválidas");
const invalidRefresh = () => unauthorized("Refresh token inválido");

export async function createAuthService(app: FastifyInstance) {
  const { prisma } = app;
  // Verificado quando o e-mail não existe, para o tempo de resposta não revelar contas.
  const dummyHash = await hashPassword(randomBytes(32).toString("base64url"));

  async function issueTokens(userId: string, sessionId: string) {
    const refreshToken = generateRefreshToken();
    const now = Date.now();
    await prisma.refreshToken.create({
      data: {
        sessionId,
        tokenHash: hashRefreshToken(refreshToken),
        createdAt: new Date(now),
        expiresAt: new Date(now + REFRESH_TOKEN_TTL_MS),
      },
    });
    return {
      accessToken: app.jwt.sign({ sub: userId, sid: sessionId }),
      refreshToken,
      tokenType: "Bearer",
      expiresIn: ACCESS_TOKEN_TTL_SECONDS,
    };
  }

  const revokeSession = (id: string) =>
    prisma.session.updateMany({ where: { id, revokedAt: null }, data: { revokedAt: new Date() } });

  const findToken = (token: string) =>
    prisma.refreshToken.findUnique({ where: { tokenHash: hashRefreshToken(token) }, include: { session: true } });

  return {
    async register(input: { email: string; password: string; name: string }) {
      const passwordHash = await hashPassword(input.password);
      try {
        // Campos escolhidos um a um: a role sempre usa o padrão do banco ("user").
        return await prisma.user.create({
          data: { email: input.email, name: input.name, passwordHash },
          select: publicUser,
        });
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
          throw conflict("E-mail já cadastrado");
        }
        throw error;
      }
    },

    async login(email: string, password: string) {
      const user = await prisma.user.findUnique({ where: { email } });
      const valid = await verifyPassword(user?.passwordHash ?? dummyHash, password);
      if (!user || !valid) throw invalidCredentials();
      const session = await prisma.session.create({ data: { userId: user.id } });
      return issueTokens(user.id, session.id);
    },

    async refresh(token: string) {
      const stored = await findToken(token);
      if (!stored || stored.session.revokedAt) throw invalidRefresh();

      // Consumo atômico: só uma requisição consegue marcar o token como usado.
      const claimed = stored.usedAt
        ? { count: 0 }
        : await prisma.refreshToken.updateMany({ where: { id: stored.id, usedAt: null }, data: { usedAt: new Date() } });
      if (claimed.count !== 1) {
        await revokeSession(stored.sessionId);
        app.log.warn({ sessionId: stored.sessionId }, "reuso de refresh token: sessão revogada");
        throw invalidRefresh();
      }
      if (stored.expiresAt.getTime() <= Date.now()) throw invalidRefresh();
      return issueTokens(stored.session.userId, stored.sessionId);
    },

    async logout(token: string) {
      const stored = await findToken(token);
      if (stored) await revokeSession(stored.sessionId);
    },
  };
}
