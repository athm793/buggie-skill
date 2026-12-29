# Deskmate

A chat assistant small businesses put on their website. It answers visitors and works out price estimates.

- Free accounts get 15 messages a day.
- `POST /api/signup` with `{ "email": "..." }` returns a token.
- `POST /api/chat` with `{ "message": "..." }`.
- `POST /api/estimate` with `{ "formula": "3 * (20 + 5)" }`.

The model key is read from `MODEL_KEY`.

```bash
MODEL_KEY=made-up PORT=4721 node server.mjs
```
