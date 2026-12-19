# RIPPLE v1

[Explore RIPPLE v1](https://ripple-ten-delta.vercel.app) · Built with Fireworks Nexus

**Explore how a geopolitical event could affect people and places around the world.**

This is the first release of RIPPLE. **Version 1** focuses on geopolitical disruptions, trade and energy. You can ask follow-up questions on a globe, explore a timeline and compare two versions of an event.

**Our long-term vision is the ultimate What If machine for global scenarios.** Imagine asking how a drought could affect food prices across a region, then comparing emergency imports with a change in planting policy. We want the globe to show whom each response could help, what it would take to implement it, and how the likely outcomes and trade-offs could change over time. That broader decision support is on the roadmap. Today’s AI scenarios are illustrative.

## A question a reporter might ask

A reporter covering a possible closure of the Strait of Hormuz has two different questions. Which cargoes could be delayed? And why might a driver in the United States feel the effects even if their fuel never passed through the strait?

RIPPLE lets journalists, students and analysts ask those questions on an interactive globe. Follow a connection, move through time, then change one assumption and compare the two outcomes.

![RIPPLE showing a 30-day Hormuz closure and a dashed line to the United States labeled as indirect exposure](docs/hormuz.png)

*In this example, the line represents possible exposure to global energy prices. It does not trace a tanker voyage.*

[Run locally](#run-locally) · [Try a scenario](#try-a-scenario) · [Sources and assumptions](SOURCES.md) · [Calculation reference](docs/calculations.md)

## Run locally

Use Node.js 24.24 or later and a modern browser. Run commands from the repository root. The application has no package installation or build step.

### Explore without an API key

```sh
node scripts/mock-earth.mjs
```

Open [RIPPLE on port 4184](http://127.0.0.1:4184). Choose **Browse offline examples**, select **Unite Africa**, then send it. Select **What would its capital be?** next. The globe changes from a regional view to candidate cities. These examples use fixed replies and run without a provider.

For a numerical example, run `node server.mjs` and open the [calculation workspace](http://127.0.0.1:4173/simulator.html). Enter “What if the Suez Canal closes for 180 days?” Move to day 30 and ask “What if the canal reopens today?” Compare the results at day 180.

### Ask your own questions with Fireworks Nexus

Create a local `.env` file in the repository root. Fill in your own dedicated key and keep the file private.

```dotenv
RIPPLE_PROVIDER=nexus
RIPPLE_NEXUS_KEY=
RIPPLE_MODEL=auto
RIPPLE_AI=enabled
RIPPLE_PORT=4176
```

Run `zsh scripts/nexus.zsh` and open [RIPPLE on port 4176](http://127.0.0.1:4176). Without zsh, run `node --env-file=.env server.mjs` and open [port 4173](http://127.0.0.1:4173). Restart after editing settings. Provider charges and quotas may apply. Set `RIPPLE_LIMIT` to a positive integer for an optional per-process request cap.

## Try a scenario

Use the connected app for this walkthrough. The exact wording and places can vary between responses.

| Step | What to ask or do | What to look for |
| --- | --- | --- |
| 1 | What if the Strait of Hormuz closed for 30 days? | The location, affected countries and a 30-day timeline. |
| 2 | How does this affect the US? | A geographic link and an explanation of indirect exposure. |
| 3 | Take me to day 15. What's happening now? | The selected day changes while the original scenario stays in context. |
| 4 | Select **Branch here** and ask “What if the strait reopened today?” | Review the proposed change and select **Apply to simulation**. |
| 5 | Select **Compare** and move the timeline. | Inspect what the two futures share and where they diverge. |

In the wide view, drag Earth to inspect the other side. Focus locks the camera. **Replay** revisits the timeline without calling the model. **Saved** keeps conversations in this browser. The overflow menu exports a globe image or a scenario file for another RIPPLE user to import.

## Reading the results

- **Geopolitical scenarios** illustrate possible consequences. A selected day sets the context for a question. It does not establish when an effect will occur. Verify claims independently before publication.
- **Suez calculations** model one hypothetical daily shipping service with two route options. Losing both options describes that service alone.
- **Nigerian oil calculations** estimate missed exports against a historical baseline. A modeled export gap does not measure a price change or a shortage.
- **Geography** uses sampled land data and representative points. Small islands, borders and labels have limited precision. See [data sources and assumptions](SOURCES.md).

## How it works

The browser sends the question, recent conversation, map and active scenario to a local Node server. The model proposes an explanation and structured map edits. RIPPLE checks the locations and operations before drawing them. The timeline records changes by day so the original and alternative can be replayed independently.

| Component | Responsibility |
| --- | --- |
| [Conversation](public/earth.ts) and [timeline](public/story.ts) | Follow-ups, saved state, branches and replay |
| [Globe](public/paint.ts) and [map operations](public/canvas.ts) | Project geography, draw links and manage visual layers |
| [Server](server.mjs) and [provider adapter](reasoning.mjs) | Keep credentials server-side and validate model responses |
| [Suez](public/suez.ts) and [oil](public/oil.ts) | Calculate outcomes using explicit assumptions |

**Privacy.** Connected mode sends prompts and recent context to the configured provider. Avoid confidential material. Scenario exports omit chat history and credentials, but include event text and labels. Review them before sharing. Browser storage can be cleared or exhausted.

## Development and verification

Built for the Fireworks Ultra-fast Buildathon using Codex with Fireworks Nexus Auto. One development challenge was keeping the globe aligned with conversational follow-ups. The browser tests check that a distant country can come into view alongside the event and that dragging works in the overview while focus stays locked.

For the full test suite, install Google Chrome and Playwright. Only the browser tests need Playwright.

```sh
npm install --no-save --no-package-lock playwright
node --test
```

The tests use local servers and mock responses. For additional visual checks, run `node scripts/canvas-check.mjs`. See the [calculation reference](docs/calculations.md) for alternate provider settings and scenario constraints.

## Hosted version

The public v1 site allows ten AI submissions per IP address per hour through the Vercel firewall. People on the same network may share this allowance. Each function instance also limits bursts to four requests per IP per minute and has a 100-request provider budget. These counters are independent across instances. They do not guarantee an account-wide spending ceiling. The local version uses its own settings.

To host your own copy, use Node.js 24 on Vercel, set `RIPPLE_NEXUS_KEY` as a sensitive production variable, and configure a firewall rule for POST requests to `/api/`. The repository contains the browser build and function code. Firewall settings belong to the hosting project.
