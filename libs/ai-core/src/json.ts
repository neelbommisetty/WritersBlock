import type { z } from 'zod';
import { zodToJsonSchema } from 'zod-to-json-schema';

import type { BaseModel, ModelCallInput } from './core.js';

export type CallJsonParams<TSchema extends z.ZodTypeAny> = Omit<
  ModelCallInput,
  'mode' | 'jsonSchema'
> & {
  readonly schema: TSchema;
};

export async function callJson<TSchema extends z.ZodTypeAny>(
  model: BaseModel,
  params: CallJsonParams<TSchema>
): Promise<z.infer<TSchema>> {
  if (!model.caps.modes.includes('json')) {
    throw new Error(`Model ${model.name} does not support json mode.`);
  }

  const { prompt, schema, ...rest } = params;
  const jsonSchema = zodToJsonSchema(schema, `${model.name}-response`);

  const result = await model.call({
    ...rest,
    prompt,
    mode: 'json',
    jsonSchema,
  });

  let parsed: unknown;
  try {
    parsed = JSON.parse(result.text);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`Failed to parse JSON response: ${message}`);
  }

  const validation = schema.safeParse(parsed);
  if (!validation.success) {
    throw validation.error;
  }

  return validation.data;
}
