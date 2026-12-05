export class AppError extends Error {
  constructor(
    readonly statusCode: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export const unauthorized = (message = "Não autenticado") => new AppError(401, "UNAUTHORIZED", message);
export const forbidden = () => new AppError(403, "FORBIDDEN", "Acesso negado");
export const notFound = () => new AppError(404, "NOT_FOUND", "Recurso não encontrado");
export const conflict = (message: string) => new AppError(409, "CONFLICT", message);
export const badRequest = (message: string) => new AppError(400, "BAD_REQUEST", message);
