import { z } from 'zod';

export const createProductSchema = z.object({
  name: z.string().trim().min(2).max(100),
  description: z.string().trim().max(500).optional(),
  price: z.number().positive(),
  stock: z.number().int().min(0).optional(),
});

export type CreateProductDto = z.infer<typeof createProductSchema>;
