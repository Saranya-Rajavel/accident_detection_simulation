# Accident Simulation Lab

This is a browser-based MVP for an accident-detection project. It includes:

- a live road intersection simulation
- three virtual CCTV camera feeds
- collision detection
- an analysis panel that explains why the system predicts `accident` or `no accident`

## Run it

Open [`index.html`](./index.html) directly in a browser.

If you want to use a local server instead:

```powershell
python -m http.server 8000
```

Then visit `http://localhost:8000`.

## Controls

- `Pause Simulation`: pause or resume traffic
- `Trigger High-Risk Scenario`: inject fast vehicles that can collide
- `Reset`: clear the scene and start again

## What this MVP demonstrates

- collision simulation logic
- virtual camera coverage
- accident event logging
- explainable reasoning output tied to scene conditions

## Next upgrade ideas

- connect uploads for real image/video detection
- save clips from camera feeds
- replace rule-based reasoning with a trained vision model
- move from 2D canvas to Three.js or Unity for richer realism
