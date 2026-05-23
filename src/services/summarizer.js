/**
 * Summarizer — AI-powered analysis enhancement.
 * Uses GPT-4o-mini to generate human-readable analysis when available.
 * Falls back gracefully when API key is not configured.
 */
let openai = null;

function getOpenAI() {
  if (!openai) {
    const OpenAI = require('openai');
    const key = process.env.OPENAI_API_KEY;
    if (!key) {
      console.warn('[Summarizer] No OPENAI_API_KEY set — AI analysis disabled');
      return null;
    }
    openai = new OpenAI({ apiKey: key });
  }
  return openai;
}

/**
 * Use AI to analyze fee anomalies and generate plain-language explanation
 */
async function analyzeWithAI(anomalies, summary) {
  const client = getOpenAI();
  if (!client || !anomalies || anomalies.length === 0) {
    return null;
  }

  const anomalyText = anomalies.map(a =>
    `[${a.severity}] ${a.description}: ${a.detail}`
  ).join('\n');

  const prompt = `你是一个跨境电商财务分析师。以下是一个亚马逊卖家的费用检测结果：

总费用: ¥${summary.totalFees || 0}
检测到的异常: ${anomalies.length} 个

异常详情:
${anomalyText}

请用一段简单的中文总结（200字以内）：
1. 最严重的问题是什么
2. 卖家最需要做什么
3. 语气要像有经验的老卖家给建议，不要官方腔`;

  try {
    const response = await client.chat.completions.create({
      model: 'gpt-4o-mini',
      messages: [
        { role: 'system', content: '你是一个懂跨境电商财务的资深卖家。说话直接、实在，不要废话。' },
        { role: 'user', content: prompt }
      ],
      max_tokens: 500,
      temperature: 0.3
    });
    return response.choices[0]?.message?.content || null;
  } catch (error) {
    console.error('[Summarizer] AI analysis failed:', error.message);
    return null;
  }
}

module.exports = { analyzeWithAI };
