import { z } from "zod";
import { hasSomeField, paginationShape } from "../../lib/schemas.js";

const title = z.string().trim().min(1).max(200);
const description = z.string().max(5000);
const status = z.enum(["pending", "in_progress", "done"]);
const dueDate = z.iso.datetime({ offset: true }).nullable();

export const createTaskBody = z.strictObject({
  title,
  description: description.optional(),
  status: status.optional(),
  dueDate: dueDate.optional(),
  ownerId: z.uuid().optional(),
});

export const updateTaskBody = z
  .strictObject({
    title: title.optional(),
    description: description.optional(),
    status: status.optional(),
    dueDate: dueDate.optional(),
  })
  .refine(hasSomeField, "Informe ao menos um campo");

export const listTasksQuery = z.strictObject({ ...paginationShape, status: status.optional() });
