import { readFileSync } from 'node:fs';

export function loadReports() {
  try {
    return JSON.parse(readFileSync(new URL('../reports/monthly.json', import.meta.url), 'utf8'));
  } catch {
    return [];
  }
}
