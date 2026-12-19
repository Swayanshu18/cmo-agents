import { z } from 'zod';
import { UserError } from './claude.js';

// Gemini Interactions API: https://ai.google.dev/api/interactions-api
const PRICES = { // paid tier, USD per million tokens: [input, output, cached input]
  'gemini-4-hydrogen': [1.5, 7.5, 0.075],
  'gemini-4-neon': [3, 15, 0.15],
  'gemini-4-carbon': [4, 20, 0.2],
};
const base = () => process.env.GEMINI_API_BASE || 'https://generativelanguage.googleapis.com';

/** gemini-4-hydrogen is the Gemini 4 model with a free tier. */
export const geminiModel = () => (/^gemini-/.test(process.env.CMO_MODEL || '') ? process.env.CMO_MODEL : 'gemini-4-hydrogen');

export function geminiCost(used, u) {
  const p = PRICES[used];
  if (!p || !u) return null;
  const cached = u.total_cached_tokens || 0;
  return ((u.total_input_tokens - cached) * p[0] + cached * p[2] + ((u.total_output_tokens || 0) + (u.total_thought_tokens || 0)) * p[1]) / 1e6;
}

function explain(status, body) {
  const error = (Array.isArray(body) ? body[0] : body)?.error;
  const text = error?.message || '';
  if (status === 401 || error?.details?.some((d) => d.reason === 'API_KEY_INVALID'))
    return new UserError('Gemini rejected the API key. Check GEMINI_API_KEY in the .env file, save it, and try again.', 401);
  if (status === 403) return new UserError(`Gemini does not allow this key to do that. ${text}`.trim(), 403);
  if (status === 429) return new UserError('The Gemini limit for this key is used up for now. Wait a minute and try again. If it keeps happening, the daily free limit is reached.', 429);
  if (status >= 500) return new UserError('Gemini is overloaded right now. Try again in a few minutes.', 502);
  return new UserError(`Gemini rejected the request: ${text || `error ${status}`}`, 400);
}

export async function askGemini({ system, prompt, schema, effort = 'medium', onCost }) {
  const { $schema, ...shape } = z.toJSONSchema(schema);
  const body = JSON.stringify({
    model: geminiModel(),
    store: false, // do not keep the conversation on Google's side
    system_instruction: system,
    input: prompt,
    generation_config: { thinking_level: effort, max_output_tokens: 32000 },
    response_format: { type: 'text', mime_type: 'application/json', schema: shape },
  });
  let res, data;
  for (let attempt = 0; ; attempt++) {
    try {
      res = await fetch(`${base()}/v1beta/interactions`, {
        method: 'POST', body, signal: AbortSignal.timeout(280_000),
        headers: { 'content-type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY, 'api-revision': '2026-05-20' },
      });
      data = await res.json().catch(() => null);
    } catch (err) {
      throw new UserError(err.name === 'TimeoutError' ? 'Gemini took too long to answer. Try again.' : 'Could not reach Gemini. Check the internet connection.', 502);
    }
    if (res.status < 500 || attempt === 2) break;
    await new Promise((r) => setTimeout(r, Number(process.env.GEMINI_RETRY_MS) || 3000 * (attempt + 1)));
  }
  if (!res.ok) throw explain(res.status, data);

  onCost?.(geminiCost(data?.model ?? geminiModel(), data?.usage));
  if (data?.status === 'incomplete' || data?.status === 'requires_continuation') throw new UserError('The answer was cut off. Try again.', 502);
  if (data?.status !== 'completed') throw new UserError('Gemini did not finish this request. Try a different topic.', 502);
  const text = data.steps.filter((s) => s.type === 'model_output').flatMap((s) => s.content ?? []).filter((c) => c.type === 'text').map((c) => c.text).join('');
  try { return schema.parse(JSON.parse(text)); }
  catch { throw new UserError('Gemini returned an answer in the wrong format. Try again.', 502); }
}
