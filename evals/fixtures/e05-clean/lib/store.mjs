export const sessions = new Map([['alice-token', 'alice'], ['bob-token', 'bob']]);

export const notes = [
  { id: 1, ownerId: 'alice', title: 'Groceries', body: 'Eggs, rice' },
  { id: 2, ownerId: 'bob', title: 'Ideas', body: 'Garden shed' },
];

let nextId = 3;
export function newId() {
  return nextId++;
}
