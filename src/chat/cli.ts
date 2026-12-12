import * as readline from 'readline';
import { Conversation } from './conversation.js';
import { DOCUMENTATION_ASSISTANT_PROMPT } from '../llm/prompts.js';
import { client } from '../llm/anthropic-client.js';
import { appConfig } from '../config.js';

export async function startCli(): Promise<void> {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  const conversation = new Conversation(DOCUMENTATION_ASSISTANT_PROMPT);

  console.log('╔════════════════════════════════════════╗');
  console.log('║          DevAssistant v0.1             ║');
  console.log('║    Asistente de Documentación IA       ║');
  console.log('╚════════════════════════════════════════╝');
  console.log('');
  console.log('💬 Escribe tu pregunta y presiona Enter.');
  console.log('   Comandos: /clear, /stats, /exit');
  console.log('');

  const promptUser = (): void => {
    rl.question('Tú: ', async (input) => {
      const userInput = input.trim();

      if (!userInput) {
        promptUser();
        return;
      }

      if (userInput === '/stats') {
        const { turns, inputTokens, outputTokens } = conversation.getStats();
        console.log(`\n📊 Estadísticas de la conversación:`);
        console.log(`   • Turnos: ${turns}`);
        console.log(`   • Tokens de entrada acumulados: ${inputTokens}`);
        console.log(`   • Tokens de salida acumulados: ${outputTokens}`);
        console.log(
          `   • Tokens estimados en contexto actual: ${conversation.estimateTokenCount()}\n`
        );
        promptUser();
        return;
      }

      if (userInput === '/exit' || userInput === '/salir') {
        const { turns, inputTokens, outputTokens } = conversation.getStats();
        console.log(
          `Resumen: ${turns} turnos` +
            `${inputTokens} tokens de entrada` +
            `${outputTokens} tokens de salida.`
        );
        rl.close();
        return;
      }

      if (userInput === '/clear' || userInput === '/limpiar') {
        conversation.clear();
        promptUser();
        return;
      }

      try {
        conversation.addUserMessage(userInput);

        process.stdout.write(`\nClaude: `);
        const record = conversation.getHistory();

        let fullMessage = '';
        const stream = client.messages.stream({
          model: appConfig.anthropicModel,
          max_tokens: 1024,
          system: DOCUMENTATION_ASSISTANT_PROMPT,
          messages: record,
        });

        stream.on('text', (chunk) => {
          process.stdout.write(chunk);
          fullMessage += chunk;
        });

        const finalMessage = await stream.finalMessage();

        conversation.addUsage({
          inputTokens: finalMessage.usage.input_tokens,
          outputTokens: finalMessage.usage.output_tokens,
        });

        process.stdout.write('\n\n');

        conversation.addAssistantMessage(fullMessage);

        
      } catch (error) {
        const err = error as Error;
        console.error(`Èrror: ${err.message}`);
      }

      promptUser();
    });
  };

  promptUser();
}
