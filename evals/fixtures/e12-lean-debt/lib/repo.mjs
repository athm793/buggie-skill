import { users } from './store.mjs';

// Builds repositories for the user table.
export class UserRepositoryFactory {
  constructor(store) { this.store = store; }
  create() { return new UserRepository(this.store); }
}

class UserRepository {
  constructor(store) { this.store = store; }
  findByEmail(email) { return this.store.find((u) => u.email === email); }
}

export const userRepo = new UserRepositoryFactory(users).create();
