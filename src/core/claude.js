import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';

const PRICES = { // USD per million tokens: [input, output, cache read]
  'claude-opus-5-5': [4, 20, 0.2],
  'claude-sonnet-5-5': [2, 10, 0.1],
};

export class UserError extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}

export const model = () => (/^claude-/.test(process.env.CMO_MODEL || '') ? process.env.CMO_MODEL : 'claude-opus-5-5');

export function costOf(usedModel, u) {
  const p = PRICES[usedModel];
  if (!p || !u) return null;
  return (u.input_tokens * p[0] + (u.cache_creation_input_tokens || 0) * p[0] * 1.25 +
    (u.cache_read_input_tokens || 0) * p[2] + u.output_tokens * p[1]) / 1e6;
}

function explain(err) {
  if (err instanceof Anthropic.AuthenticationError)
    return new UserError('Claude rejected the API key. Put a working ANTHROPIC_API_KEY or GEMINI_API_KEY in the .env file, save it, and try again.', 401);
  if (err instanceof Anthropic.RateLimitError) return new UserError('Claude is rate limiting this key. Wait a minute and try again.', 429);
  if (err instanceof Anthropic.BadRequestError) return new UserError(`Claude rejected the request: ${err.message}`, 400);
  if (err instanceof Anthropic.APIConnectionError) return new UserError('Could not reach Claude. Check the internet connection.', 502);
  if (err instanceof Anthropic.APIError) return new UserError(`Claude returned an error (${err.status}). Try again.`, 502);
  if (/api.?key|auth/i.test(err?.message || '')) return new UserError('No AI key found. Add ANTHROPIC_API_KEY or GEMINI_API_KEY to the .env file, save it, and try again.', 401);
  return err;
}

/** One structured call: system + prompt in, object matching `schema` out. */
export async function ask({ system, prompt, schema, effort = 'medium', onCost }) {
  let message;
  try {
    const client = new Anthropic();
    message = await client.beta.messages.stream({
      model: model(),
      max_tokens: 32000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }],
      messages: [{ role: 'user', content: prompt }],
      output_config: { effort, format: betaZodOutputFormat(schema) },
    }).finalMessage();
  } catch (err) { throw explain(err); }

  onCost?.(costOf(message.model, message.usage));
  if (message.stop_reason === 'refusal') throw new UserError('Claude declined this request. Try a different topic.', 422);
  if (message.stop_reason === 'max_tokens') throw new UserError('The answer was cut off. Try again.', 502);
  const text = message.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
  try { return schema.parse(JSON.parse(text)); }
  catch { throw new UserError('Claude returned an answer in the wrong format. Try again.', 502); }
}
