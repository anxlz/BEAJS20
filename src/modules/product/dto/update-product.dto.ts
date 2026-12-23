import { z } from 'zod';
import { createProductSchema } from './create-product.dto.js';

export const updateProductSchema = createProductSchema
  .partial()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided for update.',
  });

export type UpdateProductDto = z.infer<typeof updateProductSchema>;
