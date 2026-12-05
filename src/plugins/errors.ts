import type { FastifyError, FastifyInstance } from "fastify";
import { ZodError } from "zod";
import { Prisma } from "../generated/prisma/client.js";
import { AppError, notFound } from "../lib/errors.js";

const clientErrors: Record<number, [string, string]> = {
  400: ["BAD_REQUEST", "Requisição inválida"],
  413: ["PAYLOAD_TOO_LARGE", "Corpo da requisição grande demais"],
  415: ["UNSUPPORTED_MEDIA_TYPE", "Tipo de conteúdo não suportado"],
  429: ["TOO_MANY_REQUESTS", "Muitas requisições. Tente mais tarde"],
};

export function registerErrorHandling(app: FastifyInstance): void {
  app.setErrorHandler((thrown: FastifyError, request, reply) => {
    // P2025: o registro sumiu entre a leitura e a escrita (requisições concorrentes).
    const missing = thrown instanceof Prisma.PrismaClientKnownRequestError && thrown.code === "P2025";
    const error = missing ? (notFound() as FastifyError & AppError) : thrown;
    if (error instanceof ZodError) {
      const details = error.issues.map((i) => ({ field: i.path.join("."), message: i.message }));
      return reply.status(400).send({ error: { code: "VALIDATION_ERROR", message: "Entrada inválida", details } });
    }
    if (error instanceof AppError) {
      return reply.status(error.statusCode).send({ error: { code: error.code, message: error.message } });
    }
    const status = error.statusCode ?? 500;
    const known = clientErrors[status];
    if (known) return reply.status(status).send({ error: { code: known[0], message: known[1] } });

    request.log.error(error);
    return reply.status(500).send({ error: { code: "INTERNAL_ERROR", message: "Erro interno" } });
  });

  app.setNotFoundHandler((_request, reply) =>
    reply.status(404).send({ error: { code: "NOT_FOUND", message: "Recurso não encontrado" } }),
  );
}
