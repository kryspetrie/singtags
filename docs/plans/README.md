# Feature & residual plans

Specs for work that is **not fully shipped**, or that still has residual ops. Implemented plans stay listed for history with status **Implemented**.

| Plan | Status |
| --- | --- |
| [app-feature-tour.md](app-feature-tour.md) | Proposed — hands-off read-only module walkthrough (Prev/Next/Close) |
| [tag-studio-guided-tours.md](tag-studio-guided-tours.md) | Proposed — Tag Studio first-time, Detected→Sketch→Realize, and Chords workflow tours (overlay, sample project) |
| [code-quality-hardening.md](code-quality-hardening.md) | In progress — Phases A–B shipped; Phase C next |
| [vibe-search.md](vibe-search.md) | Planned — Workers AI |
| [tag-roulette.md](tag-roulette.md) | Proposed — product |
| [tag-roulette-impl.md](tag-roulette-impl.md) | In progress — Labs phased impl |
| [virtual-piano.md](virtual-piano.md) | Proposed — poly piano: Sound Lab voice schema + Leethring samples |
| [digital-tuner.md](digital-tuner.md) | Labs `/tuner` — session zones, beat-scope, harmonics, staff, radial strobe, pitch-range presets |
| [tag-roll.md](tag-roll.md) | In progress — Phase 8 on `piano-roll` branch |
| [tag-studio-hardening.md](tag-studio-hardening.md) | In progress — A–E done; F next |
| [tag-studio-ux-polish.md](tag-studio-ux-polish.md) | In progress — A–F chrome + thin patterns on `piano-roll` |
| [tag-studio-sheet-view.md](tag-studio-sheet-view.md) | In progress — View Roll/Sheet toggle; sheet via VexFlow/Bravura |
| [tag-studio-sheet-edit-layout-mode.md](tag-studio-sheet-edit-layout-mode.md) | Active — Edit layout Phases 0–5 (lyrics + rest drag); grips retired |
| [tag-studio-ports-readiness.md](tag-studio-ports-readiness.md) | In progress — PA0–PA3 landed; TS3 rest, TS4, TS5, TS7, TS8 still open |
| [tag-studio-swing.md](tag-studio-swing.md) | Implemented — swing playback + MIDI/MP3 bake; metronome swing |
| [tag-audio-pitch-import.md](tag-audio-pitch-import.md) | MVP — Tag page “Import into Tag Studio” from learning-track pitch |
| [arranging-labs-dock.md](arranging-labs-dock.md) | In progress — timeline pillars + Arrange/Review walk |
| [arranging-coach-full-surface.md](arranging-coach-full-surface.md) | Planned — Coach theory surface + chrome/pop-out + harmonic moments (posts) |
| [coach-path-optimize-and-chord-walk.md](coach-path-optimize-and-chord-walk.md) | Implemented — Path Optimizer + Chord Walk; cadence windows + prefs |
| [../arranging/coach-next-steps-2026-10.md](../arranging/coach-next-steps-2026-10.md) | Planned — strong/passing replaces manual pillars; honest polecat next steps |
| [catalog-split-and-s3-pull.md](catalog-split-and-s3-pull.md) | Planned — Slim core + catalog-media.json.gz; S3→local library pull |
| [local-library-ux.md](local-library-ux.md) | Proposed — Browse-like search options + Browse-lite query |
| [my-library-import-and-drive.md](my-library-import-and-drive.md) | Proposed — bulk folder/zip import, Drive-linked files, app-data sync, device cache tiers; gates My Library leaving Labs |
| [non-recombinable-tracks.md](non-recombinable-tracks.md) | Mostly implemented — residual spot-listen ops |
| [local-library-transfer.md](local-library-transfer.md) | Optical Entry transfer shipped; Phase C S3 deferred |
| [sheet-qr-transfer.md](sheet-qr-transfer.md) | Catalog buttons demoted; Decimen for ad-hoc/receive |
| [optical-transfer-bandwidth.md](optical-transfer-bandwidth.md) | In progress — XZ wire + audio format dropdown; multi-stream QR (JAB dropped) |
| [labs-wireless-transfer-and-drive-sync.md](labs-wireless-transfer-and-drive-sync.md) | In progress — WebRTC + OS Share; Drive Link deferred; Drive sync → dedicated plan |
| [google-drive-sync-and-cache.md](google-drive-sync-and-cache.md) | Implemented as-built (auth + app-state + documents/user-blobs + opt-in cache) — see finalize plan for residuals |
| [google-drive-sync-finalize.md](google-drive-sync-finalize.md) | In progress — F0–F1 + F3/F4 done; F2 live smoke open (Phase 0 console) |
| [offline-optical-bootstrap-feasibility.md](offline-optical-bootstrap-feasibility.md) | Research only — stock-camera cold bootstrap not feasible |
| [sing-session-ux.md](sing-session-ux.md) | Implemented (phased UX shipped) |
| [sing-session-hardening.md](sing-session-hardening.md) | Implemented (practice off; bake UX; edge fixes) |
| [local-library-hardening.md](local-library-hardening.md) | Implemented |
| [product-honesty.md](product-honesty.md) | Implemented |

Shipped behavior belongs in [../decisions/](../decisions/README.md) or [../status.md](../status.md), not new plan files. Implemented plan bodies are **history** — do not treat unchecked phase tables as current backlog unless the status line says residual/open.
