import type { Context } from 'hono';
import { z } from 'zod';
import { AppError } from './errors.ts';

export function parse<T extends z.ZodType>(schema: T, value: unknown): z.output<T> {
  const result = schema.safeParse(value);
  if (!result.success) throw new AppError('VALIDATION_ERROR', '資料格式不正確', z.flattenError(result.error));
  return result.data;
}

export async function readJson(c: Context): Promise<unknown> {
  try {
    return await c.req.json();
  } catch {
    throw new AppError('VALIDATION_ERROR', '資料格式不正確');
  }
}
