import fs from 'node:fs/promises';
import path from 'node:path';
import { appConfig } from '../config.js';
import { processDirectory } from './chunker.js';
import { generateEmbeddings } from './embeddings.js';
import { VectorStore } from './vector-store.js';

const PREVIEW_JSON = path.join(
  path.dirname(appConfig.dbPath),
  'chunks-preview.json'
);

export async function runIngest(docsPath = appConfig.docsPath): Promise<void> {
  console.log('Iniciando la ingestion de documentos...');
  console.log(`Directorio: ${docsPath}`);
  console.log('');

  const chunks = await processDirectory(docsPath);

  if (chunks.length === 0) {
    console.log('No se encontraron archivos .md en el directorio');
  }

  console.log(`Total de chunks generados: ${chunks.length}`);
  console.log(`Generando embeddings para ${chunks.length} chunks...`);

  const texts = chunks.map(({ content }) => content);
  const embeddings = await generateEmbeddings(texts);
  const dimensions = embeddings[0]?.length ?? 0;

  console.log(`Embeddings generados con ${dimensions} dimensiones`);

  const preview = chunks.map(({ id, content, metadata }, index) => ({
    id,
    content: content.slice(0, 200) + (content.length > 200 ? '...' : ''),
    metadata,
    embeddingPreview: (embeddings[index] ?? []).slice(0, 5),
    embeddingDims: dimensions,
  }));

  await fs.mkdir(path.dirname(PREVIEW_JSON), { recursive: true });
  await fs.writeFile(PREVIEW_JSON, JSON.stringify(preview, null, 2), 'utf-8');

  console.log(`\nGuardando en vector store SQLite: ${appConfig.dbPath}`);

  const store = new VectorStore(appConfig.dbPath);
  store.clear();

  for (let index = 0; index < chunks.length; index++) {
    const chunk = chunks[index];
    const embedding = embeddings[index];

    if (chunk && embedding) {
      store.insert(chunk, embedding);
    }
  }

  console.log(
    `Vector store guardado con ${store.size} chunks en ${appConfig.dbPath}`
  );
  console.log(`\nTotal: ${chunks.length} chunks procesados`);
  console.log(`\nPreview en: ${PREVIEW_JSON}`);
  console.log(`\nIngestion completa, listo para la busqueda semantica`);
}

runIngest().catch((error) => {
  console.error(`Error durante la ingestion: ${error}`);
});
