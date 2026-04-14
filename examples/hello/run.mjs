// Run the generated hello module.
import init, { greet, add, scale, is_positive } from './dist/hello.js';

await init();

console.log('greet("world") =', greet('world'));
console.log('greet("日本語") =', greet('日本語'));
console.log('add(3, 4) =', add(3, 4));
console.log('scale(2.5) =', scale(2.5));
console.log('is_positive(-5) =', is_positive(-5));
console.log('is_positive(7) =', is_positive(7));
