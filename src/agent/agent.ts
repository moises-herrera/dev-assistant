import Anthropic from '@anthropic-ai/sdk';
import { AGENT_SYSTEM_PROMPT } from './system-prompt.js';
import { AgentResponse } from '../types.js';
import { ALL_TOOL_DEFINITIONS, executeAnyTool } from './tool-registry.js';
import { client } from '../llm/anthropic-client.js';
import { appConfig } from '../config.js';

const MAX_TOOL_CALLS = 8;

export class DevAssistantAgent {
  private messages: Anthropic.Messages.MessageParam[] = [];
  private totalInputTokens = 0;
  private totalOutputTokens = 0;
  private turns = 0;
  private toolCallsLastTurn = 0;

  constructor(private readonly systemPrompt = AGENT_SYSTEM_PROMPT) {}

  async chat(
    userMessage: string,
    onChunk?: (fragment: string) => void
  ): Promise<AgentResponse> {
    this.turns++;
    this.toolCallsLastTurn = 0;

    const toolsUsed: string[] = [];
    let turnInputTokens = 0;
    let turnOutputTokens = 0;

    this.messages.push({
      role: 'user',
      content: userMessage,
    });
    console.log(`\nAgente procesando turno #${this.turns}...`);

    const sdkTools = ALL_TOOL_DEFINITIONS as Anthropic.Messages.Tool[];

    while (this.toolCallsLastTurn < MAX_TOOL_CALLS) {
      const response = await client.messages.create({
        model: appConfig.anthropicModel,
        max_tokens: 4096,
        system: this.systemPrompt,
        tools: sdkTools,
        messages: this.messages,
      });

      turnInputTokens += response.usage.input_tokens;
      turnOutputTokens += response.usage.output_tokens;
      this.totalInputTokens += response.usage.input_tokens;
      this.totalOutputTokens += response.usage.output_tokens;

      if (response.stop_reason === 'end_turn') {
        const finalText = response.content
          .filter(
            (block): block is Anthropic.Messages.TextBlock =>
              block.type === 'text'
          )
          .map((block) => block.text)
          .join('\n');

        if (onChunk) {
          const stream = await client.messages.stream({
            model: appConfig.anthropicModel,
            max_tokens: 4096,
            system: this.systemPrompt,
            tools: sdkTools,
            messages: this.messages,
          });
          let streamedText = '';

          for await (const event of stream) {
            if (
              event.type === 'content_block_delta' &&
              event.delta.type === 'text_delta'
            ) {
              onChunk(event.delta.text);
              streamedText += event.delta.text;
            }
          }

          this.messages.push({
            role: 'assistant',
            content: streamedText || finalText,
          });

          console.log('\nRespuesta final recibida:\n');

          return {
            text: streamedText || finalText,
            toolsUsed,
            inputTokens: turnInputTokens,
            outputTokens: turnOutputTokens,
          };
        } else {
          this.messages.push({
            role: 'assistant',
            content: finalText,
          });

          console.log('\nRespuesta final recibida:\n');

          return {
            text: finalText,
            toolsUsed,
            inputTokens: turnInputTokens,
            outputTokens: turnOutputTokens,
          };
        }
      }

      if (response.stop_reason === 'tool_use') {
        const toolUseBlocks = response.content.filter(
          (block): block is Anthropic.Messages.ToolUseBlock =>
            block.type === 'tool_use'
        );

        if (this.toolCallsLastTurn + toolUseBlocks.length > MAX_TOOL_CALLS) {
          console.warn(
            `Límite de ${MAX_TOOL_CALLS} tool calls alcanzado en este turno`
          );
          const limitMessage =
            `He alcanzado el límite de ${MAX_TOOL_CALLS} llamadas a herramientas por turno. ` +
            `Para completar esta tarea, intenta dividirla en preguntas más específicas.`;

          this.messages.push({
            role: 'assistant',
            content: limitMessage,
          });

          return {
            text: limitMessage,
            toolsUsed,
            inputTokens: turnInputTokens,
            outputTokens: turnOutputTokens,
          };
        }

        this.messages.push({
          role: 'assistant',
          content: response.content,
        });

        const toolExecutions = toolUseBlocks.map(async (block) => {
          this.toolCallsLastTurn++;
          const toolNumber = this.toolCallsLastTurn;
          console.log(
            `Ejecutando tool: ${block.name} (${JSON.stringify(block.input)}) [${toolNumber}/${MAX_TOOL_CALLS}]`
          );
          const toolOutput = await executeAnyTool(
            block.name,
            block.input as Record<string, unknown>
          );
          console.log(`Herramienta completada: ${block.name}\n`);
          toolsUsed.push(block.name);
          return toolOutput;
        });
        const results = await Promise.all(toolExecutions);

        const toolResultContent: Anthropic.Messages.ToolResultBlockParam[] =
          toolUseBlocks.map((block, index) => ({
            type: 'tool_result',
            tool_use_id: block.id,
            content: results[index] ?? 'Error: resultado vacio',
          }));
        this.messages.push({
          role: 'user',
          content: toolResultContent,
        });

        continue;
      }

      console.warn(
        `Stop reason inesperado: ${response.stop_reason ?? 'desconocido'}`
      );
      const unexpectedText = response.content
        .filter(
          (block): block is Anthropic.Messages.TextBlock =>
            block.type === 'text'
        )
        .map((block) => block.text)
        .join('\n');
      const unexpectedMessage =
        unexpectedText ||
        `Sesión terminada inesperadamente: ${response.stop_reason ?? 'razón desconocida'}`;

      this.messages.push({
        role: 'assistant',
        content: unexpectedMessage,
      });

      return {
        text: unexpectedMessage,
        toolsUsed,
        inputTokens: turnInputTokens,
        outputTokens: turnOutputTokens,
      };
    }

    console.warn(
      `Límite de ${MAX_TOOL_CALLS} tool calls alcanzado en este turno`
    );
    const limitMessage =
      `He alcanzado el límite de ${MAX_TOOL_CALLS} llamadas a herramientas por turno. ` +
      `Para completar esta tarea, intenta dividirla en preguntas más específicas.`;

    this.messages.push({
      role: 'assistant',
      content: limitMessage,
    });

    return {
      text: limitMessage,
      toolsUsed,
      inputTokens: turnInputTokens,
      outputTokens: turnOutputTokens,
    };
  }

  clearHistory(): void {
    this.messages = [];
    this.turns = 0;
    this.toolCallsLastTurn = 0;
    console.log('Historial de conversación borrado.');
  }

  getStats(): {
    inputTokens: number;
    outputTokens: number;
    turns: number;
    toolCallsLastTurn: number;
  } {
    return {
      inputTokens: this.totalInputTokens,
      outputTokens: this.totalOutputTokens,
      turns: this.turns,
      toolCallsLastTurn: this.toolCallsLastTurn,
    };
  }
}
