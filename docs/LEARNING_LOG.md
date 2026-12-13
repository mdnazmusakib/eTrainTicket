# Learning Log

**How this file is used:** each finished task lists the concepts it taught. A concept listed here gets only a short explanation in later tasks. Say "explain this in detail" any time for the full version.

## Task 1 (2026-12-12): backend `/api/health`

Full explanation: [docs/learn/01-backend-health-route/explanation.md](learn/01-backend-health-route/explanation.md)

- **Node and npm:** `package.json`, scripts, `package-lock.json`, dependency vs devDependency, version ranges (`^`)
- **CommonJS:** `require` and `module.exports`
- **Express:** app, `Router`, `app.use` with a prefix, `req` and `res`, `app.listen`
- **HTTP:** GET vs POST, status codes 200 and 404, JSON, `Content-Type`
- **Layers:** route -> controller, and when a service is not needed
- **`app.js` vs `server.js`:** build the app in one file, start it in another
- **Express 5 detail:** the `listen` callback also receives startup errors
- **Configuration:** `process.env.PORT`, `.env.example`, `.gitignore`
- **Testing:** Jest, Supertest, `describe`/`it`/`expect`, Arrange-Act-Assert, failing test first, coverage and its limits
- **Git:** staging, commit, feature branch from `dev`
