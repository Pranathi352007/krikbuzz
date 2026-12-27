# Krikbuzz Live – System Architecture

## 1. Project Overview

Krikbuzz Live is a real-time cricket simulation platform that combines live score updates, AI-generated commentary, over-level predictions, interactive chat, and a leaderboard.

The application uses Node.js, WebSockets, SQLite, and the Groq API to deliver an interactive cricket experience.

## 2. High-Level Architecture

```text
              User / Browser
                    |
           Frontend Interface
                    |
          HTTP API / WebSocket
                    |
               Node.js Server
              (server.js)
                    |
       +------------+------------+
       |            |            |
   Game Engine   AI Module    Database
    (game.js)     (ai.js)     (db.js)
       |            |            |
   Simulator     Groq API      SQLite
```

## 3. Technology Stack

| Component | Technology |
|---|---|
| Frontend | HTML, CSS, JavaScript |
| Backend | Node.js |
| Real-time communication | WebSockets |
| Database | SQLite |
| AI integration | Groq API |
| Authentication | Signed tokens and scrypt |
| Deployment | Render |
| Containerization | Docker |

## 4. Project Structure

```text
krikbuzz/
├── public/
│   ├── index.html
│   ├── app.js
│   └── style.css
├── server.js
├── game.js
├── ai.js
├── db.js
├── test.js
├── loadtest.js
├── package.json
├── package-lock.json
├── Dockerfile
├── .env.example
├── .gitignore
├── .dockerignore
├── README.md
└── ARCHITECTURE.md
```

## 5. Core Modules

### 5.1 Server Module – server.js

The central backend module responsible for:

- Handling HTTP requests and API routes.
- Managing user registration and login.
- Maintaining WebSocket connections.
- Broadcasting live match updates.
- Processing predictions and chat messages.
- Providing admin-only simulation controls.
- Serving frontend static files.

### 5.2 Game Engine – game.js

The cricket simulation engine responsible for:

- Generating ball-by-ball match events.
- Maintaining the scoreboard.
- Managing innings and over progression.
- Generating deterministic match outcomes using seeded simulation.
- Opening and locking prediction windows.
- Calculating prediction points.
- Maintaining match history.

### 5.3 AI Module – ai.js

The AI module integrates the Groq API for intelligent match interaction.

Responsibilities include:

- Generating contextual cricket commentary.
- Caching AI-generated commentary.
- Moderating user chat messages.
- Supporting the Ask feature.
- Selecting question types using the LLM and retrieving numerical answers from SQL data.
- Providing template-based commentary when AI commentary is unavailable.

### 5.4 Database Module – db.js

SQLite is used for persistent data storage.

The database maintains information related to:

- Users and authentication.
- Match events and ball history.
- Predictions and points.
- Chat messages.
- Leaderboard calculations.

### 5.5 Frontend Module – public/

The frontend provides the interactive user interface.

Major responsibilities:

- Displaying live scores.
- Receiving real-time WebSocket updates.
- Displaying AI commentary.
- Submitting predictions.
- Displaying leaderboard rankings.
- Supporting chat and AI questions.
- Managing login and registration.

## 6. Live Match Data Flow

```text
Simulation Timer
      |
Generate Next Ball
      |
Update Match State
      |
Broadcast via WebSocket
      |
Display Live Score
      |
Generate AI Commentary
      |
Save Commentary in SQLite
      |
Broadcast Commentary Update
```

The live score is broadcast immediately without waiting for the AI response. This prevents AI processing delays from interrupting the match simulation.

## 7. Prediction System

Users can predict the runs scored in the next over.

### Prediction Categories

- 0–5 runs
- 6–10 runs
- 11+ runs

### Prediction Workflow

```text
User Selects Prediction
         |
Validate User and Over
         |
Store Prediction
         |
Prediction Window Locks
         |
Over Completes
         |
Calculate Points
         |
Update Leaderboard
```

Predictions are accepted only for the currently open prediction window and lock when the predicted over begins.

## 8. Authentication

The application implements authentication using:

- Password hashing with scrypt.
- HMAC-SHA256 signed session tokens.
- Token expiration.
- Role-based access for fans and administrators.
- Server-side validation of authenticated requests.

## 9. Real-Time Communication

WebSockets are used to deliver live events without repeated polling.

Broadcast events include:

- Ball-by-ball match updates.
- AI commentary updates.
- Chat messages.

Clients can reconnect using a sequence number to retrieve missed match events.

## 10. API Endpoints

| Method | Endpoint | Purpose |
|---|---|---|
| GET | /api/health | Server health status |
| POST | /api/auth/signup | User registration |
| POST | /api/auth/login | User login |
| GET | /api/matches | Match information |
| GET | /m/squads | Team squads |
| GET | /m/balls | Ball history |
| GET | /m/leaderboard | Leaderboard |
| GET | /m/chat | Chat history |
| POST | /m/predictions | Submit prediction |
| POST | /m/chat | Send chat message |
| POST | /m/ask | Ask a match question |
| POST | /m/simulate | Admin simulation |

WebSocket endpoint: `/ws`

## 11. Performance and Reliability

- Asynchronous AI commentary generation.
- Immediate live score broadcasting.
- Cached AI commentary.
- Template commentary fallback.
- WebSocket event replay.
- Chat rate limiting.
- AI commentary generation limit.
- SQLite-based data persistence.

## 12. Deployment Architecture

```text
Users
  |
Render Hosting
  |
Node.js Application
  |
  +---- WebSocket Connections
  |
  +---- SQLite Database
  |
  +---- Groq API
```

The application is deployed as a single Node.js service.

A persistent disk should be configured for SQLite to preserve data across redeployments.

### Environment Configuration

Environment variables are configured through `.env` locally or through the hosting platform in production.

Sensitive credentials and API keys must not be committed to the repository.

## 13. Testing

The project includes:

- Automated application tests using `test.js`.
- WebSocket load testing using `loadtest.js`.
- Health monitoring through `/api/health`.

## 14. Current Limitations

- Single-instance deployment.
- SQLite-based storage.
- AI commentary generation limits.
- No distributed Redis scaling.
- No push notifications or voice commentary.

## 15. Future Improvements

- Redis-based caching and distributed broadcasting.
- Horizontal scaling.
- Enhanced match analytics.
- Innings summaries.
- Progressive Web App support.
- Voice commentary.

## 16. Conclusion

Krikbuzz Live demonstrates a modular, real-time application architecture integrating cricket simulation, WebSocket communication, AI-generated commentary, persistent storage, and interactive user predictions.

## 17. Data Model

The SQLite schema is defined in db.js.

| Table | Fields | Purpose |
|---|---|---|
| users | id, email, name, hash, role | Accounts and roles; email is unique |
| balls | seq, match, cycle, innings, over, data | Ordered match events; seq is the primary key |
| predictions | user, match, cycle, innings, over, bucket, points | One prediction per user and match/over |
| chat | id, match, user, name, text, at | Match chat history |
| commentary | key, text | Cached AI commentary |

Predictions have a unique constraint on (user, match, cycle, innings, over). The commentary key is a serialized set of ball facts. Leaderboard values are derived from prediction points.

## 18. Design Trade-offs

- **SQLite:** simple local setup and persistence for a single service; not designed here for multiple independently running replicas. A persistent disk is needed on ephemeral hosting.
- **WebSockets:** low-latency score and chat updates with sequence-based replay; reconnecting clients need to handle missed events.
- **Asynchronous AI:** the score does not wait for commentary; commentary can arrive later or use a template.
- **AI question classification:** the model selects an intent while match data supplies numeric answers; unsupported questions are declined.
- **Rate limits and caching:** reduce API use and latency, at the cost of less varied commentary and possible fallback text.
- **Seeded simulation:** repeatable match generation makes testing easier; it is a simulation, not a real sports data feed.

## 19. API Route Prefix

The match routes listed above use the prefix `/api/matches/{matchId}`, for example `POST /api/matches/demo/predictions`. The WebSocket connection can use `/ws?matchId=demo&since=0` for replay.
