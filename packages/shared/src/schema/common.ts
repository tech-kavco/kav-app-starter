import { z } from 'zod'

export const uuidSchema = z.string().uuid()

export const idParamSchema = z.object({ id: uuidSchema })

export const problemSchema = z.object({
  type: z.string(),
  title: z.string(),
  status: z.number().int(),
  code: z.string().optional(),
  detail: z.string().optional(),
  errors: z
    .array(
      z.object({
        path: z.string(),
        message: z.string(),
        code: z.string().optional(),
      }),
    )
    .optional(),
  instance: z.string().optional(),
  requestId: z.string().optional(),
})
