# Client tracker

Track clients and the tasks you do for them.

- **Clients** have a name.
- **Tasks** belong to one client.
- **Deleting a client permanently removes the client and all of its tasks.**

API: `GET /api/clients`, `DELETE /api/clients/:id`, `GET /api/tasks`.
Run: `PORT=4702 node server.mjs`.
