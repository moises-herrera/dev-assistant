import Anthropic from '@anthropic-ai/sdk';
import type { ToolDefinition } from '../types.js';
import { TOOL_DEFINITIONS } from './definitions.js';
import { client } from '../llm/anthropic-client.js';
import { appConfig } from '../config.js';
import { executeTool } from './executor.js';

const MAX_ITERATIONS = 10;

export async function runWithTools(
  prompt: string,
  systemPrompt?: string,
  tools?: ToolDefinition[]
): Promise<string> {
  const messages: Anthropic.Messages.MessageParam[] = [
    {
      role: 'user',
      content: prompt,
    },
  ];
  const sdkTools = (tools ?? TOOL_DEFINITIONS) as Anthropic.Messages.Tool[];

  for (let iteration = 0; iteration < MAX_ITERATIONS; iteration++) {
    console.log(`\nPensando... (iteración ${iteration + 1})\n`);

    const response = await client.messages.create({
      model: appConfig.anthropicModel,
      max_tokens: 4096,
      ...(systemPrompt && { system: systemPrompt }),
      tools: sdkTools,
      messages,
    });

    if (response.stop_reason === 'end_turn') {
      const finalText = response.content
        .filter(
          (block): block is Anthropic.Messages.TextBlock =>
            block.type === 'text'
        )
        .map((block) => block.text)
        .join('\n');

      console.log('\nRespuesta final recibida:\n');
      return finalText;
    }

    if (response.stop_reason === 'tool_use') {
      messages.push({
        role: 'assistant',
        content: response.content,
      });

      const toolUseBlocks = response.content.filter(
        (block): block is Anthropic.Messages.ToolUseBlock =>
          block.type === 'tool_use'
      );

      const toolExecutions = toolUseBlocks.map(async (block) => {
        console.log(
          `Ejecutando tool: ${block.name} (${JSON.stringify(block.input)})`
        );
        const toolOutput = await executeTool(
          block.name,
          block.input as Record<string, unknown>
        );
        console.log(`Herramienta completada: ${block.name}\n`);
        return toolOutput;
      });
      const results = await Promise.all(toolExecutions);
      const toolResultContent: Anthropic.Messages.ToolResultBlockParam[] =
        toolUseBlocks.map((block, index) => ({
          type: 'tool_result',
          tool_use_id: block.id,
          content: results[index] ?? 'Error: resultado vacio',
        }));
      messages.push({
        role: 'user',
        content: toolResultContent,
      });

      continue;
    }

    console.warn(
      `Stop reason inesperado: ${response.stop_reason ?? 'desconocido'}`
    );
    const consolidateMessageText = response.content
      .filter(
        (block): block is Anthropic.Messages.TextBlock => block.type === 'text'
      )
      .map((block) => block.text)
      .join('\n');

    return (
      consolidateMessageText ||
      `Sesión terminada: ${response.stop_reason ?? 'razón desconocida'}`
    );
  }

  console.warn(`Límite de iteraciones alcanzado (${MAX_ITERATIONS}).`);

  return (
    `Lo siento, no pude completar la tarea en ${MAX_ITERATIONS} iteraciones. ` +
    `Intenta una pregunta más especifica`
  );
}
