import {register} from 'node:module'; import {pathToFileURL} from 'node:url'; import path from 'node:path';
register(pathToFileURL(path.join(path.dirname(new URL(import.meta.url).pathname), 'loader.mjs')).href);
