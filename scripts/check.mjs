import { read, validate, checkLinks } from './lib.mjs';
const errors=[...validate(read('harness/tasks.json'),read('harness/decisions.json'),read('config/product.json')),...checkLinks()];
if(errors.length){console.error(errors.join('\n'));process.exitCode=1;}else console.log('Harness integrity OK (not application validation).');
