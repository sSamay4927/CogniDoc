import { getEncoding } from 'js-tiktoken';

// Use cl100k_base which is standard for modern LLMs
const encoding = getEncoding('cl100k_base');

export const estimateTokens = (text: string): number => {
  if (!text) return 0;
  return encoding.encode(text).length;
};
