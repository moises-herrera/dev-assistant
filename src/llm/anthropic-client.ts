import Anthropic from '@anthropic-ai/sdk';
import { appConfig } from '../config.js';

const client = new Anthropic({
  apiKey: appConfig.anthropicApiKey,
});

export async function askClaude(
  prompt: string,
  systemPrompt?: string
): Promise<string> {
  const response = await client.messages.create({
    model: appConfig.anthropicModel,
    max_tokens: 1024,
    ...(systemPrompt && { system: systemPrompt }),
    messages: [
      {
        role: 'user',
        content: prompt,
      },
    ],
  });
  const textBlock = response.content.find((block) => block.type === 'text');

  if (!textBlock) {
    throw new Error('No se recibió una respuesta de texto de Claude.');
  }

  return textBlock.text;
}

export { client };