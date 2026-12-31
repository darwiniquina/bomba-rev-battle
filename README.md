# BOMBA: Rev Battle

A 90-second browser game. Rev, wake the barangay, beat three surprise challengers, run from the tanod.

- Play locally: `python -m http.server 4173`, then open http://localhost:4173
- Test the rules: `npm test`
- Play online: https://darwiniquina.github.io/bomba-rev-battle/
- Deploy: GitHub Pages serves the `main` branch as is, with no build step. Push to `main` to update it.
- Camera mode is free revving on your real street with no rivals. It needs HTTPS (or localhost). Video stays in the page; nothing is recorded or uploaded.

`js/sim.js` holds the rules and rival AI. Change `ROUND_SKILL` there to make rivals easier or harder.

Tambutsos and their sounds are in `js/pipes.js`. The one picked in the menu is used in both modes.
