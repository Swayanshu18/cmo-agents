import { ask as askClaude, model as claudeModel, UserError } from './claude.js';
import { askGemini, geminiModel } from './gemini.js';
import { inEnvFile, loadEnv } from './env.js';

/**
 * Which AI writes. CMO_AI in .env decides if it is set. Otherwise a key in .env
 * beats one saved on the machine, and Claude beats Gemini when both are there.
 */
export function provider() {
  const choice = (process.env.CMO_AI || '').toLowerCase();
  if (choice === 'claude' || choice === 'gemini') return choice;
  if (inEnvFile('ANTHROPIC_API_KEY')) return 'claude';
  if (process.env.GEMINI_API_KEY) return 'gemini';
  return 'claude';
}
export const model = () => (provider() === 'gemini' ? geminiModel() : claudeModel());

export async function ask(options) {
  loadEnv();
  if (provider() === 'claude') return askClaude(options);
  if (!process.env.GEMINI_API_KEY) throw new UserError('No Gemini key found. Add GEMINI_API_KEY to the .env file, save it, and try again.', 401);
  return askGemini(options);
}
