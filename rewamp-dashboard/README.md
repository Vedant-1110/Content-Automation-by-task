# Rewamp dashboard

Internal creator workspace prototype. The Overview is functional with demo data, and the other dashboard routes show planned-module placeholders.

## Run locally

From the repository root, with Node.js 20.19+ or 22.12+:

```sh
cd frontend
npm ci
npm run dev
```

Open http://localhost:3000/dashboard. Run `npm run lint`, `npm run typecheck`, and `npm run build` from `frontend`.

## Project structure

- `src/layouts` contains the shared sidebar, top bar, and workspace and creator controls.
- `src/components/ui` and `src/styles` contain reusable controls and theme tokens.
- `src/features/overview` contains the Overview and reach chart.
- `src/routes` defines the dashboard routes and planned-module placeholders.
- `src/mocks` contains demo profiles, posts, trends, and reach series. Theme and selected scope persist locally.
- `src/providers` owns theme and session state. The Vite dev server provides a demonstration session. Production requires a real session and displays an access screen until the team's authentication provider is connected. Integrate that provider at the session boundary and enforce creator, channel, and workspace access in the API.
