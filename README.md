# Krikbuzz Live

## Run
    npm install
    cp .env.example .env    # set SECRET, admin login, and a free Groq key
    npm start               # http://localhost:3000
    npm test

## Deploy
One always-on Node 22 service (the Dockerfile works). Set the variables from .env.example.
Mount a persistent disk and point DB_FILE at it, or data is lost on each redeploy.
Then run `node loadtest.js wss://YOUR-HOST`.

## How it works
- server.js: routes, auth (scrypt + signed tokens), WebSocket hub.
- game.js: seeded simulator, scoreboard, prediction locking and scoring.
- ai.js: commentary (async, cached), moderation, Ask (the LLM picks the question type, SQL data gives the numbers).
- db.js: SQLite schema.

## Choices and limits
- The match repeats each loop; `seq` keeps increasing and the last 3 loops are kept.
- "3 points for the next one" means the neighbouring bucket.
- Predictions open for the next over only, and lock at its first ball.
- AI commentary is limited to 15 new lines a minute; a template shows until then.
- Single instance. Not built: Redis scaling, innings summary, push, PWA, voice.
