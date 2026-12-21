const DEFAULTS = { tags: [], gift: false };

// Every order starts from the defaults, then gets the tags for this checkout.
export function makeOrder(items, opts = DEFAULTS) {
  if (opts.gift) opts.tags.push('gift');
  opts.tags.push(`items:${items.length}`);
  return { items, tags: opts.tags, gift: opts.gift };
}
