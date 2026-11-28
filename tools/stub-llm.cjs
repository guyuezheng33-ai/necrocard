#!/usr/bin/env node
// A deliberately bad OpenAI-compatible endpoint: always answers with prose, never JSON.
// Used to prove the compose card fails closed (E_LLM_SCHEMA after maxRetries) instead of
// letting unvalidated text reach the render card.
const http = require("node:http");

const port = Number(process.argv[2] || 4181);
let hits = 0;

const server = http.createServer((req, res) => {
  if (req.url && req.url.endsWith("/chat/completions")) {
    hits += 1;
    process.stdout.write(`request ${hits}\n`);
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(
      JSON.stringify({
        choices: [{ message: { content: "Sure! Here is the analysis you asked for, written nicely." } }],
        usage: { prompt_tokens: 40, completion_tokens: 12 },
      }),
    );
    return;
  }
  res.writeHead(404, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ error: "not found" }));
});

server.listen(port, "127.0.0.1", () => {
  process.stdout.write(`stub llm listening on http://127.0.0.1:${port}/v1\n`);
});
