import { createHash, randomBytes } from "node:crypto";

export const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;
export const REFRESH_TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export const generateRefreshToken = (): string => randomBytes(32).toString("base64url");

// SHA-256 basta: o token tem 256 bits de entropia e a busca é por índice único.
export const hashRefreshToken = (token: string): string =>
  createHash("sha256").update(token).digest("hex");
