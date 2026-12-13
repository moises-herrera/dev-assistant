import * as readline from 'readline';
import { processDirectory } from '../rag/chunker.js';
import { generateEmbeddings } from '../rag/embeddings.js';
import { VectorStore } from '../rag/vector-store.js';
import { appConfig } from '../config.js';
import { resetStore } from '../rag/retriever.js';
import { DevAssistantAgent } from '../agent/agent.js';
import { ALL_TOOL_DEFINITIONS } from '../agent/tool-registry.js';
import { checkGuardrails, createRateLimiter } from '../security/guardrails.js';
import { calculateCost } from '../utils/cost-calculator.js';

async function ingestDocs(docsPath: string): Promise<void> {
  console.log(`\nIniciando ingestión desde: ${docsPath}`);

  const chunks = await processDirectory(docsPath);

  if (chunks.length === 0) {
    console.log('No se encontraron archivos .md en ese directorio.');
    return;
  }

  console.log(`Generando embeddings para ${chunks.length} chunks...`);
  const embeddings = await generateEmbeddings(
    chunks.map(({ content }) => content)
  );

  const store = new VectorStore(appConfig.dbPath);
  store.clear();

  for (let i = 0; i < chunks.length; i++) {
    const chunk = chunks[i];
    const embedding = embeddings[i];
    if (chunk && embedding) store.insert(chunk, embedding);
  }

  console.log(`${store.size} chunks almacenados en ${appConfig.dbPath}`);
  store.close();

  // Reiniciar el singleton
  resetStore();
  console.log('Vector store actualizado — listo para búsquedas\n');
}

export async function startCli(): Promise<void> {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  const devAssistantAgent = new DevAssistantAgent();
  const rateLimiter = createRateLimiter();

  console.log('╔════════════════════════════════════════╗');
  console.log('║         DevAssistant v1.0              ║');
  console.log('║    Agente de Documentación y Código    ║');
  console.log('╚════════════════════════════════════════╝');
  console.log('');
  console.log('💬 Escribe tu pregunta y presiona Enter.');
  console.log('💡 Tip: usa /ingest para cargar documentación');
  console.log('   Comandos: /ingest [path],');
  console.log('             /clear, /stats, /tools, /exit');
  console.log('');

  const promptUser = (): void => {
    rl.question('Tú: ', async (input) => {
      const userInput = input.trim();

      if (!userInput) {
        promptUser();
        return;
      }

      if (userInput === '/stats') {
        const { turns, inputTokens, outputTokens, toolCallsLastTurn } =
          devAssistantAgent.getStats();
        const sessionCost = calculateCost({
          inputTokens,
          outputTokens,
          model: appConfig.anthropicModel,
        });

        console.log(`\n📊 Estadísticas de la conversación:`);
        console.log(`   • Turnos: ${turns}`);
        console.log(`   • Tokens de entrada acumulados: ${inputTokens}`);
        console.log(`   • Tokens de salida acumulados: ${outputTokens}`);
        console.log(
          `   • Costo estimado de sesión: ${sessionCost.formattedCost}`
        );
        console.log(`   • Tool calls en el último turno: ${toolCallsLastTurn}`);
        promptUser();
        return;
      }

      if (userInput === '/exit' || userInput === '/salir') {
        const { turns, inputTokens, outputTokens } =
          devAssistantAgent.getStats();
        const sessionCost = calculateCost({
          inputTokens,
          outputTokens,
          model: appConfig.anthropicModel,
        });

        console.log(`\nCerrando DevAssistant...`);
        console.log(
          `Resumen: ${turns} turnos` +
            `\n${inputTokens} tokens de entrada` +
            `\n${outputTokens} tokens de salida.` +
            `\n${sessionCost.formattedCost} costo estimado de la sesión.`
        );
        rl.close();
        return;
      }

      if (userInput === '/clear' || userInput === '/limpiar') {
        devAssistantAgent.clearHistory();
        console.log('\nHistorial de conversación borrado.');
        promptUser();
        return;
      }

      if (userInput === '/tools') {
        console.log(`\nTools disponibles (${ALL_TOOL_DEFINITIONS.length}):`);
        for (const tool of ALL_TOOL_DEFINITIONS) {
          const params = Object.keys(tool.input_schema.properties).join(', ');
          console.log(`   • ${tool.name}(${params})`);
          const shortDescription =
            tool.description.split('.').at(0)?.trim() ?? tool.description;
          console.log(`     ${shortDescription}.`);
        }
        console.log('');
        promptUser();
        return;
      }

      // /ingest /docs, /ingest /docs-test
      if (userInput.startsWith('/ingest')) {
        const inputParts = userInput.split(' ');
        const docsDirectory = inputParts.at(1) ?? appConfig.docsPath;

        try {
          await ingestDocs(docsDirectory);
        } catch (error) {
          const message =
            error instanceof Error ? error.message : String(error);
          console.error(`\nError durante la ingestion: ${message}`);
        }

        console.log('');
        promptUser();
        return;
      }

      try {
        const guardrailsResult = checkGuardrails(userInput, rateLimiter);

        if (!guardrailsResult.safe) {
          console.warn(`\n${guardrailsResult.reason}`);
          promptUser();
          return;
        }

        const secureText = guardrailsResult.sanitized;

        process.stdout.write('\nDevAssistant: ');
        const response = await devAssistantAgent.chat(
          secureText,
          (fragment) => {
            process.stdout.write(fragment);
          }
        );
        process.stdout.write('\n');

        if (response.toolsUsed.length > 0) {
          const uniqueTools = [...new Set(response.toolsUsed)];
          console.log(`\nHerramientas utilizadas: ${uniqueTools.join(', ')}`);
        }

        console.log('');
      } catch (error) {
        const err = error as Error;
        console.error(`Error: ${err.message}`);
      }

      promptUser();
    });
  };

  promptUser();
}
