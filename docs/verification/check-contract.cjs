// Compare the current Express route inventory with the declared API.
const assert = require('node:assert/strict');
const contract = require('../openapi.json');
const { createApp } = require('../../src/app');

const verbs = new Set(['get', 'post', 'put', 'patch', 'delete', 'head', 'options', 'trace']);
const normalizePath = path => path.replace(/\{[^}]+\}|:[^/]+/g, '{}');

function routes(router, found = new Map()) {
  for (const layer of router.stack) {
    if (layer.handle?.stack) routes(layer.handle, found);
    if (!layer.route) continue;
    for (const path of [layer.route.path].flat()) {
      for (const method of Object.keys(layer.route.methods)) {
        found.set(method + ' ' + normalizePath(path), path);
      }
    }
  }
  return found;
}

function resolve(ref) {
  assert(ref.startsWith('#/'), 'Unexpected external reference: ' + ref);
  const value = ref.slice(2).split('/').reduce((node, key) => node?.[key.replaceAll('~1', '/').replaceAll('~0', '~')], contract);
  assert(value, 'Unresolved reference: ' + ref);
  return value;
}

function checkRefs(node) {
  if (!node || typeof node !== 'object') return;
  if (node.$ref) resolve(node.$ref);
  for (const value of Object.values(node)) checkRefs(value);
}

const documented = new Map();
const operationIds = new Set();
for (const [path, pathItem] of Object.entries(contract.paths)) {
  for (const [method, op] of Object.entries(pathItem)) {
    if (!verbs.has(method)) continue;
    assert(op.operationId && !operationIds.has(op.operationId), path);
    operationIds.add(op.operationId);
    documented.set(method + ' ' + normalizePath(path), op);
    const parameters = [...(pathItem.parameters ?? []), ...(op.parameters ?? [])]
      .map(parameter => parameter.$ref ? resolve(parameter.$ref) : parameter);
    for (const [, name] of path.matchAll(/\{([^}]+)\}/g)) {
      assert(parameters.some(parameter => parameter.in === 'path' && parameter.name === name && parameter.required), path);
    }
    assert(Object.keys(op.responses ?? {}).length > 0, path);
  }
}
checkRefs(contract);
const registered = routes(createApp({}).router);
const implemented = [];
for (const [key, path] of registered) {
  if (!path.startsWith('/api/')) continue;
  const op = documented.get(key);
  assert(op, 'Undocumented API route: ' + key);
  const security = op.security ?? contract.security;
  if (op.operationId === 'login') assert.deepEqual(security, []);
  else assert.deepEqual(security, [{ sessionCookie: [] }], key);
  const headers = (op.parameters ?? []).map(parameter => parameter.$ref ? resolve(parameter.$ref) : parameter)
    .filter(parameter => parameter.in === 'header' && parameter.required).map(parameter => parameter.name.toLowerCase());
  if (!key.startsWith('get ')) assert(headers.includes('origin'), key);
  if (!key.startsWith('get ') && op.operationId !== 'login') assert(headers.includes('x-csrf-token'), key);
  if (key.startsWith('post ')) assert(op.responses['415'], key);
  assert(op.responses['503'], key);
  implemented.push(op.operationId);
}
for (const [path, entry] of Object.entries(contract['x-html-only-routes'])) {
  assert(registered.has(entry.method.toLowerCase() + ' ' + path), path);
  assert(!registered.has(entry.method.toLowerCase() + ' /api' + path), path);
}
console.log(JSON.stringify({
  implemented: implemented.sort(),
  specificationOnly: [...operationIds].filter(id => !implemented.includes(id)).sort(),
  htmlOnly: Object.keys(contract['x-html-only-routes'])
}, null, 2));
