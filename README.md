# LLM Price Lens

Price LLM workloads inside your notes.

## Cost tables from a code block

````markdown
```llm-cost
model: claude-sonnet-4-5, gpt-5-mini, gemini-2.5-flash
input: 10k
output: 1k
calls: 100k
```
````

renders a table with each model's input and output price per 1M tokens, the cost per call and the total, cheapest first. Leave out `model:` to get the cheapest models for that workload from the major providers (`top: 10` by default, up to 50). Token counts accept `12000`, `12k` or `1.5m`.

## Commands

- **Insert prices for a model**: pick from 600+ models (OpenAI, Anthropic, Google, Mistral, xAI, DeepSeek, Cohere, Perplexity, AWS Bedrock, OpenRouter, Groq, Together, Fireworks) and insert a Markdown price table: input, output, cache read and batch prices.
- **Insert a cost estimate block**: inserts an `llm-cost` block to edit.
- **Refresh the price table**.

## Network use

The plugin downloads a public price table (JSON) from `raw.githubusercontent.com` at most once a day and stores it in the plugin's data file so it works offline. It sends nothing about your notes or vault anywhere. There is no telemetry.

## Prices current to the hour

The settings tab links to LLM Prices Pro, a paid service from the same publisher with hourly prices, full price history and repricing alerts. Nothing in this plugin requires it.

## License

MIT
