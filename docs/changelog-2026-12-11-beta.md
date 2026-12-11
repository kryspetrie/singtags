# SingTags beta update — 11 Dec 2026

Hi beta testers — here’s what’s new since the last notes (early December). The big focus this round is **Tag Studio sheet engraving**: cleaner rests, fermatas, lyrics, and expression marks so scores read more like published charts.

## Tag Studio · sheet navigation (new)

- **Click any chord stack** — Click mid-measure stacks to move the playhead and hear that column (Hear stack / playback start). Previously only the first stack in a measure landed cleanly.
- **← / →** — Step to the previous/next note or chord stack and hear it.
- **Shift+← / Shift+→** — Jump to the previous/next measure start without sounding.
- **Clean retriggers** — Stepping stacks or hitting **H** fades the previous audition quickly so chords don’t smear together.

## Tag Studio · sheet engraving

- **Multi-voice rests** — Same-staff rests no longer pile on top of each other. Upper and lower voice rests stack cleanly; half/whole rests sit on or hang from the staff line the way they should.
- **Fermatas** — Large fermata marks sit just above the free tip of the up-stem, centered on the notehead (not floating into the title, not clipping the stem).
- **Lyrics vs fermatas** — Above-staff syllables that would collide with a fermata lift just above the mark instead of jumping into empty space.
- **Melisma / ties** — Tied lyric syllables continue with underscores through the tied notes.
- **Expression marks** — Tempo, rit./accel., and fermata sit in a clearer band: above notes/lyrics, below chord labels when those are on.
- **Terminal barline** — Pieces end with a proper final double bar.
- **Import** — The project list button now says **Import Tag Studio file** (same JSON import, clearer label).
- **Examples** — Lilly Marlene (v2) and polecat mixed seeds refreshed for the new layout defaults.

## Tag Studio · sheet editing & format (recent ships)

- Lyric and part-name layout polish; Sweet Sweet Roses example refreshed.
- Format panel: lyrics/chords clearance, marks UX, measure layout lane.
- **Print preview & print menus** — Sheet print/preview uses the same font path as PDF export so SMuFL/text fonts render reliably; print menus and preview chrome cleaned up so what you see matches what you print.
- Edit-layout polish: Format fonts stay consistent across screen and export; first-measure pickup override.
- Build/type fixes so sheet layout ships cleanly to production.

## How to try it

1. Open **Tag Studio** and load **Lilly Marlene (v2)** or a polecat mixed seed.
2. Switch to **Sheet** view and scan rests, the fermata + “lene”, rit./tempo, and the final bar.
3. Click a mid-measure chord stack, then try ←/→ and Shift+←/→; hit **H** twice quickly to hear the fade.
4. Optional: **Import Tag Studio file** if you have a local project JSON.

Feedback on anything that still looks off in engraving is especially welcome — send screenshots with measure numbers when you can.

Thanks for testing!
