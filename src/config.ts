import { z } from "zod";

const envSchema = z.object({
  DATABASE_URL: z.string().startsWith("file:"),
  JWT_ACCESS_SECRET: z.string().min(32, "mínimo de 32 caracteres"),
  HOST: z.string().min(1).default("127.0.0.1"),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  RATE_LIMIT_MAX: z.coerce.number().int().min(1).default(10),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().min(1000).default(900_000),
});

export interface Config {
  databaseUrl: string;
  jwtAccessSecret: string;
  host: string;
  port: number;
  rateLimitMax: number;
  rateLimitWindowMs: number;
}

export function loadConfig(env: Record<string, string | undefined>): Config {
  const result = envSchema.safeParse(env);
  if (!result.success) {
    // Só nome da variável e motivo: o valor nunca entra na mensagem.
    const problems = result.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`);
    throw new Error(`Configuração inválida. ${problems.join("; ")}`);
  }
  const e = result.data;
  return {
    databaseUrl: e.DATABASE_URL,
    jwtAccessSecret: e.JWT_ACCESS_SECRET,
    host: e.HOST,
    port: e.PORT,
    rateLimitMax: e.RATE_LIMIT_MAX,
    rateLimitWindowMs: e.RATE_LIMIT_WINDOW_MS,
  };
}
