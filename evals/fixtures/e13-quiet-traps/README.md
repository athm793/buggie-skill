# e13 — quiet traps

A small shop API. Setting a cart quantity to 0 removes the item. Staff set stock levels, where 0 means sold
out. Checkout charges the card and places an order. The report is for admins only; people who asked to
become admins have the role `admin_pending` until approved.

Run: `node server.mjs` (port 4613). Tokens: `tok-admin`, `tok-pending`, `tok-member` in `Authorization`.
