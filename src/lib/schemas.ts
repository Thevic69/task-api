import { z } from "zod";

export const idParams = z.strictObject({ id: z.uuid() });

export const paginationShape = {
  page: z.coerce.number().int().min(1).max(1_000_000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
};

export const paginationQuery = z.strictObject(paginationShape);

export const nameSchema = z.string().trim().min(1).max(100);

export const hasSomeField = (value: object) => Object.keys(value).length > 0;

export function paginated<T>(data: T[], total: number, page: number, limit: number) {
  return { data, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } };
}
