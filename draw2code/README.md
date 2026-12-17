# Draw2Code

Monorepo for the Draw2Code platform: drawings become a semantic model, the model is corrected by agents and the user, and code is generated and delivered to GitHub as a pull request.

- apps/studio: TypeScript web app (maxGraph cloud canvas, model review, ReactFlow workflows). Run it standalone: see apps/studio/README.md
- services/gateway: FastAPI API and webhooks
- services/agent: drawing-to-code pipeline and correction loop
- services/runner: workflow execution
- packages/schemas: JSON Schema contracts shared by both languages

Rule: services never import each other; shared code lives in packages/.
