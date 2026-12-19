# Calculation workspace and provider reference

The following instructions describe the calculation workspace at `/simulator.html`. Running `node server.mjs` serves it at http://127.0.0.1:4173/simulator.html with no account required for local calculations.

Start with “What if the Suez Canal closes for 180 days?” Jump to day 30 and type “What if the canal reopens today?” Select either result to inspect its map and counters. Scrub before the reopening to see the shared history, then go to day 180. Ask “What about Singapore?” or “Why?”

For a different model, choose Nigerian oil exports, then ask “What if Nigeria stops exporting crude oil for 30 days?” Select Spain, move to day 10 and ask “What if exports resume today?” Compare 9 days of missed exports with 30 at the end of the timeline. Try “What could happen next?” or “How could they adapt?”. These invoke the same optional AI route as Explore with AI and return labeled offline possibilities when unavailable.

Suez models one hypothetical daily service, not all traffic. Durations are whole days from 1 to 365. English matching is deliberately limited to full Suez closures, full Nigerian crude and condensate export halts, and scoped follow-ups. No forecast of prices, inventories or GDP. Routes are schematic, and a ship keeps its initial route. State disappears on refresh. See [data notes](../SOURCES.md).

## Follow a consequence

Try “Nigeria stops exporting oil for 30 days” → “What about Spain?” → “Why are they exposed?” → “Take me forward nine days” → “What if exports resume today?” → “Compare that with doing nothing” → “Undo that”. This sequence runs locally. The six most recent question/answer pairs stay in the tab until reset or replacement. A failed day change blocks a restart until a valid day is selected. The timeline triangle marks the intervention.

The numbered rail above the time controls shows causal links, **not predicted dates**. Select a link or ask “Show stage 3”, “What comes next?” or “How can they mitigate this?” Use Sources for the baseline and math. The original is retained alongside one alternative. On narrow screens the content scrolls separately from the composer and timeline.

## Compound closures · preview before applying

On day 20 of a 180-day Suez closure, ask “What if the Cape of Good Hope gets blocked too?” To shorten the preview, type “for five days”. **Apply to simulation** creates an alternative; dismissing or moving the time cursor discards the preview. The original run is unchanged. Select either row to inspect its routes. Ask “Which route is open?”, then “Reopen Suez” or “Reopen Cape” and apply. Undo removes the last edit, one at a time. The two thin tracks under the slider show closed days on the alternative (dashed Suez, solid Cape). Sources includes the event log.

Edits apply before departure, from the selected day through the stated final day inclusive. Defaults end with the simulation. Each corridor is independent. If intervals overlap on the same corridor, the most recent start wins; for equal starts, the last edit wins. Up to 12 edits are supported. Earlier voyages keep their routes. With neither route open a scheduled departure is held, not assigned an invented ETA or automatically cleared later. Only this Singapore–Rotterdam service is modeled, not alternate paths, global trade stoppages or real-time transit restrictions. Held counts refer to cumulative missed sailings, not a current queue. The AI adapter can propose a validated corridor and explanation category only. Timing and calculations come from local rules, and the model cannot apply a change.

## Optional AI

For a local Nexus trial, create a private .env in the project root with the settings below. Fill the first line locally. Keep the file out of Git and screenshots. Run `zsh scripts/nexus.zsh` and open http://127.0.0.1:4176. Restart the launcher after changing settings. Use `RIPPLE_CHECK=yes zsh scripts/nexus.zsh` for one live diagnostic request at startup. API usage may incur charges. By default RIPPLE has no request cap. Provider quotas still apply.

```dotenv
RIPPLE_NEXUS_KEY=
RIPPLE_PROVIDER=nexus
RIPPLE_MODEL=auto
RIPPLE_AI=enabled
RIPPLE_PORT=4176
```

For a different configuration set server environment variables and restart with `node server.mjs` on port 4173. Set RIPPLE_AI=enabled. Optionally set RIPPLE_LIMIT to a positive integer for a per-process cap. Choose RIPPLE_PROVIDER from the following options.

- nexus uses RIPPLE_NEXUS_KEY and defaults RIPPLE_MODEL to auto.
- fireworks uses FIREWORKS_API_KEY and RIPPLE_MODEL for the Platform account (legacy default).
- compatible uses RIPPLE_API_KEY, RIPPLE_MODEL and RIPPLE_BASE_URL, an HTTPS API base ending before /chat/completions.

## Geographic previews

Try “What if Nigeria stops producing crude oil for 30 days?”, “What about Spain?” and “Exports stop immediately”. The production preview works offline. Select Apply to simulation to run the separate full export halt calculation. Undo returns to the projection. Dismiss returns to the previous calculation or home. A preview keeps up to twelve edits in this tab.

For other topics the configured AI can propose a geographic projection. The server checks country codes, connected links and bounded fields. The browser resolves representative city coordinates locally. Dashed links show possible exposure, not routes. Predictions and AI explanations are unverified. Duration accepts whole days and weeks. A week equals seven days. Month-based previews disclose the assumption of thirty days per month. Type an exact day count to override it. The maximum is 365 days. Playback divides the slider evenly among the possible stages for illustration. Those positions do not predict onset dates. Selecting a stage moves the cursor to its first position. When there are fewer days than stages, the slider steps through stages so every effect remains reachable.

Recognized commands run locally. When a projection is open, unmatched questions include the structured preview, selected assumption, location, day and stage. When enabled, unmatched prompts, recomputed scenario facts and up to six prior structured references (market, day, branch and stage, not old prompt text) go to the selected provider. Model suggestions are checked on both sides; the app keeps AI hypotheses separate from calculated results. Branch creation and removal require a recognized local instruction or control. Possible effects use a separate reviewed set of choices and share the request budget. There is no automatic provider failover. Keep keys server-side. This server is for local use only.


### AI responses and request limits

The provider supplies a headline, short causal steps, an assumption, uncertainty and a possible intervention. Each step names one country, and the client uses local geography to display it. An opening cut off at the token limit can show a labeled partial projection if the headline and at least two complete validated steps are present. Partial sentences and incomplete interventions are discarded. No automatic retries are made. An intervention must name the action in a conditional sentence, identify a possible outcome and explain the mechanism. For reserve changes, RIPPLE checks for language about acquiring or releasing supply. It omits unsupported interventions and labels the remaining projection partial. These checks cannot verify the economic claims.

Fireworks Platform uses [JSON Schema output](https://docs.fireworks.ai/getting-started/quickstart) for openings and compact follow-ups. Set RIPPLE_STRUCTURED=off if the model lacks support. Earth requests JSON object mode on Nexus and Fireworks, with local validation and no automatic retries. Set RIPPLE_STRUCTURED=json to opt a compatible custom endpoint into Earth JSON mode. Nexus calculator requests use local validation by default. Set RIPPLE_STRUCTURED=schema only for a provider and model known to support it. The request counter is shared by the Earth conversation, calculator chat and effects within one running process. Starting another process creates a separate counter.
