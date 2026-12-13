import * as readline from 'readline';
import { Conversation } from './conversation.js';
import { DOCUMENTATION_ASSISTANT_PROMPT } from '../llm/prompts.js';
import { TOOL_DEFINITIONS } from '../tools/definitions.js';
import { processDirectory } from '../rag/chunker.js';
import { generateEmbeddings } from '../rag/embeddings.js';
import { VectorStore } from '../rag/vector-store.js';
import { appConfig } from '../config.js';
import { resetStore, retrieveContext } from '../rag/retriever.js';
import { askWithRAG } from '../rag/rag-chain.js';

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

  const conversation = new Conversation(DOCUMENTATION_ASSISTANT_PROMPT);

  console.log('╔════════════════════════════════════════╗');
  console.log('║         DevAssistant v0.3              ║');
  console.log('║   Asistente de Documentación RAG       ║');
  console.log('╚════════════════════════════════════════╝');
  console.log('');
  console.log('💬 Escribe tu pregunta y presiona Enter.');
  console.log('💡 Tip: usa /ingest para cargar documentación');
  console.log('   Comandos: /ingest [path], /clear, /stats, /tools, /exit');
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
          `Resumen: ${turns} turnos ` +
            `${inputTokens} tokens de entrada ` +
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

      if (userInput === '/tools') {
        console.log(`\nTools disponibles (${TOOL_DEFINITIONS.length}):`);
        for (const tool of TOOL_DEFINITIONS) {
          const params = Object.keys(tool.input_schema.properties).join(', ');
          console.log(`   • ${tool.name}(${params})`);
          console.log(`     ${tool.description.split('.')[0]}.`);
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
        conversation.addUserMessage(userInput);
        const chunks = await retrieveContext(userInput);

        if (chunks.length === 0) {
          const message =
            'No hay documentacion disponible en el vector store. Usa el comando /ingest para cargar la documentación.';
          console.log(message);
        }

        console.log('\n');
        const response = await askWithRAG(userInput, (outputChunk) => {
          process.stdout.write(outputChunk);
        });

        conversation.addAssistantMessage(response);
      } catch (error) {
        const err = error as Error;
        console.error(`Error: ${err.message}`);
      }

      promptUser();
    });
  };

  promptUser();
}
