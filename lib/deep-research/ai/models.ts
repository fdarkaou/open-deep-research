export const AI_MODEL_DISPLAY = {
  'gpt-5-mini': {
    id: 'gpt-5-mini',
    name: 'GPT-5 mini',
    logo: '/providers/openai.webp',
    vision: true,
  },
  'gpt-5': {
    id: 'gpt-5',
    name: 'GPT-5',
    logo: '/providers/openai.webp',
    vision: true,
  },
  'gpt-4.1-mini': {
    id: 'gpt-4.1-mini',
    name: 'GPT-4.1 mini',
    logo: '/providers/openai.webp',
    vision: true,
  },
  'o4-mini': {
    id: 'o4-mini',
    name: 'o4-mini',
    logo: '/providers/openai.webp',
    vision: false,
  },
} as const;

export type AIModel = keyof typeof AI_MODEL_DISPLAY;
export type AIModelDisplayInfo = (typeof AI_MODEL_DISPLAY)[AIModel];

export const DEFAULT_MODEL_ID: AIModel = 'gpt-5-mini';
export const availableModels: AIModelDisplayInfo[] =
  Object.values(AI_MODEL_DISPLAY);

export function isKnownModel(id: string): id is AIModel {
  return Object.prototype.hasOwnProperty.call(AI_MODEL_DISPLAY, id);
}
