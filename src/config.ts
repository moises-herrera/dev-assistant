import { config } from 'dotenv';
import { AppConfig, ModelProvider } from './types.js';
import { MODEL_PROVIDERS } from './constants.js';

config();

function getRequiredEnvVar(name: string, defaultValue?: string): string {
  const value = process.env[name] ?? defaultValue;

  if (value === undefined) {
    throw new Error(`Variable de entorno requerida no encontrada: ${name}`);
  }

  return value;
}

function validateProvider(provider: string): ModelProvider {
  if (!MODEL_PROVIDERS.includes(provider as ModelProvider)) {
    throw new Error(
      `MODEL_PROVIDER inválido: ${provider}. Debe ser uno de: ${MODEL_PROVIDERS.join(', ')}`
    );
  }

  return provider as ModelProvider;
}

export const appConfig: AppConfig = {
  provider: validateProvider(getRequiredEnvVar('MODEL_PROVIDER', 'anthropic')),
  anthropicApiKey: getRequiredEnvVar('ANTHROPIC_API_KEY', ''),
  openaiApiKey: getRequiredEnvVar('OPENAI_API_KEY', ''),
  anthropicModel: getRequiredEnvVar('ANTHROPIC_MODEL', 'claude-sonnet-4-6'),
  openaiModel: getRequiredEnvVar('OPENAI_MODEL', 'gpt-4o-mini'),
  openaiEmbeddingModel: getRequiredEnvVar(
    'OPENAI_EMBEDDING_MODEL',
    'text-embedding-3-small'
  ),
  docsPath: getRequiredEnvVar('DOCS_PATH', './docs/sample-project'),
  dbPath: getRequiredEnvVar('DB_PATH', './data/vectors.db'),
  ragTopK: parseInt(getRequiredEnvVar('RAG_TOP_K', '5'), 10),
};

export function validateConfig(): void {
  if (appConfig.provider === 'anthropic' && !appConfig.anthropicApiKey) {
    throw new Error('ANTHROPIC_API_KEY es requerida para el proveedor Anthropic.');
  }

  if (appConfig.provider === 'openai' && !appConfig.openaiApiKey) {
    throw new Error('OPENAI_API_KEY es requerida para el proveedor OpenAI.');
  }
}