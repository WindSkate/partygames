import { z } from 'zod';

export const DependencyStatusSchema = z.enum(['ok', 'error']);

export const HealthResponseSchema = z.object({
  status: DependencyStatusSchema,
  dependencies: z.object({
    postgres: DependencyStatusSchema,
    redis: DependencyStatusSchema,
    s3: DependencyStatusSchema,
  }),
});
export type HealthResponse = z.infer<typeof HealthResponseSchema>;
