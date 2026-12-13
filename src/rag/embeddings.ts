import OpenAI from 'openai';
import { appConfig } from '../config.js';

const openaiClient = new OpenAI({
  apiKey: appConfig.openaiApiKey,
});

export async function generateEmbedding(text: string): Promise<number[]> {
  const response = await openaiClient.embeddings.create({
    model: appConfig.openaiEmbeddingModel,
    input: text,
  });
  const embedding = response.data[0]?.embedding ?? [];

  return embedding;
}

export async function generateEmbeddings(texts: string[]): Promise<number[][]> {
  const response = await openaiClient.embeddings.create({
    model: appConfig.openaiEmbeddingModel,
    input: texts,
  });
  return response.data.map(({ embedding }) =>  embedding ?? []);
}