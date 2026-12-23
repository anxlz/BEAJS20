import { BadRequestException } from '@nestjs/common';
import { z } from 'zod';
import { ZodValidationPipe } from './zod-validation.pipe.js';

describe('ZodValidationPipe', () => {
  const pipe = new ZodValidationPipe(
    z.object({ name: z.string().min(2), price: z.number().positive() }),
  );

  it('returns parsed data when valid', () => {
    expect(pipe.transform({ name: 'Phone', price: 10 })).toEqual({
      name: 'Phone',
      price: 10,
    });
  });

  it('throws BadRequestException when invalid', () => {
    expect(() => pipe.transform({ name: 'P', price: -1 })).toThrow(
      BadRequestException,
    );
  });

  it('lists every failing field', () => {
    try {
      pipe.transform({ name: 'P', price: -1 });
    } catch (error) {
      const body = (error as BadRequestException).getResponse() as {
        errors: { field: string }[];
      };
      expect(body.errors.map((e) => e.field)).toEqual(['name', 'price']);
    }
  });
});
