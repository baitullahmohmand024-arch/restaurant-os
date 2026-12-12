import { GoogleGenAI } from '@google/genai';

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env['GEMINI_API_KEY']?.trim();
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in Settings > Secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export interface GroundedRestaurantMetrics {
  organizationName: string;
  businessType: string;
  currency: string;
  currentWeek: {
    netSales: number;
    ordersCount: number;
    recipeCosts: number;
    foodCostPercent: number;
    operatingExpenses: number;
    estimatedOperatingProfit: number;
  };
  previousWeek: {
    netSales: number;
    ordersCount: number;
    recipeCosts: number;
    operatingExpenses: number;
  };
  topDishes: Array<{ name: string; unitsSold: number; contributionMargin: number }>;
  slowMovingDishes: Array<{ name: string; unitsSold: number; netRevenue: number }>;
  lowStockIngredients: Array<{ name: string; currentStock: number; reorderPoint: number; unit: string }>;
  frequentWaste: Array<{ ingredientName: string; totalQuantity: number; totalCost: number; reason: string }>;
  branches: Array<{ branchName: string; netSales: number; estimatedOperatingProfit: number }>;
}

export async function queryRestaurantIntelligence(
  question: string,
  language: 'en' | 'ur' | 'ps',
  metrics: GroundedRestaurantMetrics,
): Promise<{ answer: string; model: string }> {
  const ai = getGeminiClient();
  const model = 'gemini-4-hydrogen';

  const languageDirective =
    language === 'ur'
      ? 'Respond in clear, professional Pakistani Urdu (Nastaliq-friendly phrasing) with exact numbers.'
      : language === 'ps'
        ? 'Respond in clear Pashto with exact numbers.'
        : 'Respond in crisp, executive English.';

  const systemInstruction = `You are Restaurant Intelligence AI inside RestaurantOS.
STRICT GROUNDING RULES:
1. Only use the authorized business records provided in the JSON context below.
2. NEVER fabricate financial values, supplier names, inventory quantities, or predictions.
3. If data for a specific metric is zero or empty, state clearly that no records exist yet for that period.
4. Distinguish clearly between Contribution Margin (Net Sales - Recipe Costs - Packaging Costs) and Estimated Operating Profit.
5. Explicitly label any forward-looking purchasing recommendation or forecast as an "Estimate".
6. ${languageDirective}`;

  const prompt = `Authorized Business Snapshot (${metrics.organizationName} · ${metrics.businessType} · Currency: ${metrics.currency}):
${JSON.stringify(metrics, null, 2)}

Owner/Manager Question:
${question}`;

  const response = await ai.models.generateContent({
    model,
    contents: prompt,
    config: {
      systemInstruction,
    },
  });

  const answer = response.text?.trim();
  if (!answer) {
    throw new Error('Gemini returned an empty response.');
  }
  return { answer, model };
}
