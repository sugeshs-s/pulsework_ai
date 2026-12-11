import { z } from "zod";

const emailSchema = z.string().trim().toLowerCase().email().max(254);

export const registrationSchema = z.object({
  fullName: z.string().trim().min(1).max(100),
  email: emailSchema,
  password: z.string()
    .min(8)
    .max(72)
    .regex(/[a-z]/, "Password must include a lowercase letter.")
    .regex(/[A-Z]/, "Password must include an uppercase letter.")
    .regex(/[0-9]/, "Password must include a number.")
    .regex(/[^A-Za-z0-9]/, "Password must include a special character."),
}).strict();

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1).max(72),
}).strict();

export const taskSchema = z.object({
  title: z.string().trim().min(3).max(120),
  description: z.string().trim().min(10).max(1000),
  priority: z.enum(["Low", "Medium", "High"]),
  category: z.enum(["wellbeing", "work", "personal", "other"]).optional(),
  subtasks: z.array(z.string().trim().min(1).max(160)).max(5).optional(),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().or(z.literal("")),
  assignedTo: z.string().optional().or(z.literal("")),
  team: z.string().regex(/^[a-f\d]{24}$/i).optional(),
}).strict();

export const taskUpdateSchema = z.object({
  title: z.string().trim().min(3).max(120).optional(),
  description: z.string().trim().min(10).max(1000).optional(),
  priority: z.enum(["Low", "Medium", "High"]).optional(),
  category: z.enum(["wellbeing", "work", "personal", "other"]).optional(),
  subtasks: z.array(z.string().trim().min(1).max(160)).max(5).optional(),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().or(z.literal("")).optional(),
  assignedTo: z.string().nullable().optional(),
  status: z.enum(["Pending", "In Progress", "Completed", "done"]).optional(),
  done: z.boolean().optional(),
}).strict().refine((value) => Object.keys(value).length > 0, "Provide at least one task field to update.");

export const employeeSchema = z.object({
  fullName: z.string().trim().min(1).max(100),
  email: emailSchema,
  department: z.string().trim().min(1).max(100),
  designation: z.string().trim().min(1).max(100),
  status: z.enum(["active", "inactive"]).default("active"),
  user: z.string().optional().nullable(),
}).strict();

export const employeeUpdateSchema = employeeSchema
  .omit({ status: true })
  .partial()
  .extend({ status: z.enum(["active", "inactive"]).optional() })
  .strict();

export const notificationCreateSchema = z.object({
  userId: z.string().regex(/^[a-f\d]{24}$/i),
  message: z.string().trim().min(1).max(500),
}).strict();

export const planSchema = z.object({
  projectTitle: z.string().trim().min(1).max(160),
  tasks: z.array(z.object({
    title: z.string().trim().min(3).max(120),
    description: z.string().trim().min(10).max(1000),
    priority: z.enum(["Low", "Medium", "High"]),
    dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    subtasks: z.array(z.string().trim().min(1).max(160)).max(5).default([]),
  }).strict()).min(1).max(15),
}).strict();

export function getValidationMessage(error) {
  return error.issues?.[0]?.message ?? "The request contains invalid values.";
}
