// Móc resolve: 'three' và ./body-collider.js trỏ tới bản giả khi chạy test cloth.
import {pathToFileURL} from 'node:url'; import path from 'node:path';
const dir = path.dirname(new URL(import.meta.url).pathname);
export async function resolve(spec, ctx, next) {
  if (spec === 'three') return {url: pathToFileURL(path.join(dir, 'three.mjs')).href, shortCircuit: true};
  if (/body-collider\.js(\?.*)?$/.test(spec)) return {url: pathToFileURL(path.join(dir, 'body-collider.mjs')).href, shortCircuit: true};
  return next(spec, ctx);
}
