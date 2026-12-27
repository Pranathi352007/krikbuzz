# Krikbuzz Live

A real-time cricket simulation with live scores, AI commentary, over predictions, chat, a leaderboard and match questions.

## Live demo

https://krikbuzz-live-mprz.onrender.com

If the service is sleeping, allow time for it to start. Register a fan account using the sign-up screen to try predictions and chat.

## Run locally

Requirements: Node.js 22.13 or newer and npm.

```bash
npm install
cp .env.example .env
npm start
```

On Windows, copy .env.example to .env instead. Open http://localhost:3000.

Set the environment variables in .env before starting. AI features use a Groq API key; without one, the application uses fallback behavior.

| Variable | Purpose |
|---|---|
| SECRET | Random secret for signed session tokens |
| ADMIN_EMAIL | Administrator login email |
| ADMIN_PASSWORD | Administrator login password |
| LLM_API_KEY | Groq API key (optional for fallback mode) |
| LLM_MODEL | Model name; default openai/gpt-oss-20b |
| DB_FILE | SQLite file path; default krikbuzz.db |
| PORT | HTTP port |

Use your own values, not the example placeholders. Do not commit .env or real credentials.

## Demo accounts

- **Fan:** create an account through sign-up; use it to submit predictions and chat.
- **Admin:** for a local deployment, log in with the ADMIN_EMAIL and ADMIN_PASSWORD you configured in .env.
- No shared production credentials are published here. A production test account must be provisioned separately if required by the evaluator.

## Feature status

| Feature | Status |
|---|---|
| Live simulated cricket scores | Implemented |
| WebSocket updates and replay | Implemented |
| Fan registration and login | Implemented |
| Over predictions and leaderboard | Implemented |
| Chat and moderation | Implemented; AI with keyword fallback |
| AI commentary | Implemented; cached, rate limited, template fallback |
| Ask about the current match | Implemented; supported question types only |
| Admin simulation controls | Implemented |
| Distributed scaling, push, PWA, voice, innings summaries | Not implemented |

## How to try it

1. Open the demo and register or log in as a fan.
2. Watch the live score and commentary update.
3. Submit a prediction for the next over before it locks.
4. Send a chat message and check the leaderboard after the over.
5. Ask a supported question such as “Who is the top scorer?”

## Tests

```bash
npm test
```

The contract test starts a local server with an in-memory database and tests authentication, predictions, scoring, WebSocket replay, chat and Ask. AI calls are disabled in this test.

For WebSocket load testing, run `node loadtest.js wss://YOUR-HOST` against a deployment you are authorized to test.

## Deployment

Deploy one Node.js 22 service (or use the Dockerfile). Configure environment variables in the hosting dashboard. Mount a persistent disk and set DB_FILE to a path on that disk to retain SQLite data across redeployments. A single instance is required for the current design.

## AI Usage Log

**Tools used:** ChatGPT and Claude

**Areas of assistance:**
- Real-time WebSocket communication and event replay.
- Asynchronous AI commentary, caching, and fallback handling.
- Prediction locking and scoring logic.
- AI question classification and SQL integration.
- Debugging complex integration issues.

## Documentation

See [ARCHITECTURE.md](ARCHITECTURE.md) for the system diagram, API routes, data model and trade-offs.
