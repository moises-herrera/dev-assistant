import { appConfig } from '../config.js';
import { client } from '../llm/anthropic-client.js';
import { Message } from '../types.js';

const CHARS_PER_TOKEN = 4;

export class Conversation {
  private messages: Message[] = [];
  private systemPrompt: string;
  private totalInputTokens = 0;
  private totalOutputTokens = 0;

  constructor(systemPrompt = '') {
    this.systemPrompt = systemPrompt;
  }

  addUserMessage(text: string): void {
    this.messages.push({
      role: 'user',
      content: text,
    });
  }

  addAssistantMessage(text: string): void {
    this.messages.push({
      role: 'assistant',
      content: text,
    });
  }

  async send(): Promise<string> {
    const response = await client.messages.create({
      model: appConfig.anthropicModel,
      max_tokens: 1024,
      ...(this.systemPrompt && { system: this.systemPrompt }),
      messages: this.messages,
    });

    this.addUsage({
      inputTokens: response.usage.input_tokens,
      outputTokens: response.usage.output_tokens,
    });

    const textBlock = response.content.find((block) => block.type === 'text');

    if (!textBlock) {
      throw new Error('No se recibió una respuesta de texto de Claude.');
    }

    const textResponse = textBlock.text;
    this.addAssistantMessage(textResponse);

    return textResponse;
  }

  addUsage({
    inputTokens,
    outputTokens,
  }: {
    inputTokens: number;
    outputTokens: number;
  }): void {
    this.totalInputTokens += inputTokens;
    this.totalOutputTokens += outputTokens;
  }

  clear(): void {
    this.messages = [];
    this.totalInputTokens = 0;
    this.totalOutputTokens = 0;
    console.log('Conversacion reiniciada');
  }

  getTurnCount(): number {
    return Math.floor(this.messages.length / 2);
  }

  estimateTokenCount(): number {
    const totalChars = this.messages.reduce(
      (characters, { content }) => characters + content.length,
      0
    );

    return Math.floor(totalChars / CHARS_PER_TOKEN);
  }

  getStats(): { inputTokens: number; outputTokens: number; turns: number } {
    return {
      inputTokens: this.totalInputTokens,
      outputTokens: this.totalOutputTokens,
      turns: this.getTurnCount(),
    };
  }

  getHistory(): Message[] {
    return [...this.messages];
  }
}
