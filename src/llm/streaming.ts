import { appConfig } from '../config.js';
import { client } from './anthropic-client.js';

export async function streamClaude(
  prompt: string,
  systemPrompt?: string
): Promise<string> {
  const streamResponse = client.messages.stream({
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
  let fullResponse = '';

  streamResponse.on('text', (chunk) => {
    process.stdout.write(chunk);
    fullResponse += chunk;
  });

  await streamResponse.finalMessage();
  process.stdout.write('\n');
  return fullResponse;
}
