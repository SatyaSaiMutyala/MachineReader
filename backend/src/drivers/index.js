import * as access from './access.js';
import * as sensacore from './sensacore.js';

// To support another machine, add a module exporting { label, panel, tests, serial, Parser }.
export const drivers = { sensacore, access };
