// Marks the CommonJS build as CommonJS, so Node and TypeScript read it as such.
import { writeFileSync } from 'node:fs';

writeFileSync(new URL('../dist/cjs/package.json', import.meta.url), '{\n  "type": "commonjs"\n}\n');
