import cosmic from './cosmic.js';
import saloon from './saloon.js';
import manor from './manor.js';

export const TABLES = [cosmic, saloon, manor];

export function getTableById(id) {
  return TABLES.find((t) => t.id === id) || TABLES[0];
}
