// "parts" are the optional sections an account can switch on. Most requests have none.
export const PARTS = ['Billing', 'Shipping', 'Approvals', 'Time', 'Labels', 'Reminders', 'Sharing'];
const names = ['Dana', 'Eli', 'Farah', 'Gus'];
export const requests = Array.from({ length: 9 }, (_, i) => ({ id: i + 1, title: ['Desk by the window', 'New badge', 'Projector bulb', 'Parking space', 'Visitor pass'][i % 5], from: names[i % 4], text: 'Could you sort this out for me before Friday?', replies: [], set: {}, parts: [] }));
requests[6].parts = PARTS; // the finance team runs with everything on
