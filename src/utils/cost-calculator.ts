// https://platform.claude.com/docs/en/about-claude/pricing y https://developers.openai.com/api/docs/pricing
const PRICING: Record<string, { input: number; output: number }> = {
  // Claude models (Anthropic)
  'claude-fable-5-2': { input: 8.0, output: 40.0 },
  'claude-opus-5-5': { input: 4.0, output: 20.0 },
  'claude-sonnet-5-5': { input: 2.0, output: 10.0 },
  'claude-haiku-5-5': { input: 0.1, output: 0.5 },
  // GPT models (OpenAI)
  'gpt-6.3-astra': { input: 8.0, output: 40.0 },
  'gpt-6.2-sol': { input: 2.0, output: 10.0 },
  'gpt-6.1-terra': { input: 1.0, output: 5.0 },
  'gpt-6-luna': { input: 0.1, output: 0.5 },
  // Embeddings (costo solo en input — no generan output)
  'text-embedding-3-small': { input: 0.02, output: 0 },
  'text-embedding-3-large': { input: 0.13, output: 0 },
};

const FALLBACK_PRICING = PRICING['claude-sonnet-4-6'];

export interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
  model: string;
}

export interface CostBreakdown {
  inputCost: number;
  outputCost: number;
  totalCost: number;
  model: string;
  formattedCost: string;
}

function formatUSD(amount: number): string {
  if (amount === 0) return `$0.00`;
  if (amount < 0.001) return `< $0.001`;
  if (amount < 0.01) return `$${amount.toFixed(4)}`;

  return `$${amount.toFixed(4)}`;
}

export function calculateCost(usage: TokenUsage): CostBreakdown {
  const pricing = PRICING[usage.model];

  if (!pricing) {
    console.warn(
      `Modelo: ${usage.model} no tiene precio definido.` +
        `\nUsando Claude Sonnet como estimacion. Actualiza PRICING en cost-calculator.ts`
    );
  }

  const activePricing = pricing ?? FALLBACK_PRICING;
  const inputCost = (usage.inputTokens / 1_000_000) * activePricing!.input;
  const outputCost = (usage.outputTokens / 1_000_000) * activePricing!.output;
  const totalCost = inputCost + outputCost;

  return {
    inputCost,
    outputCost,
    totalCost,
    model: usage.model,
    formattedCost: formatUSD(totalCost),
  };
}
