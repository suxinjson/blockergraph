// Regression tests for the 2026-12-09 deployed-resolver crash:
// "TypeError: out_namespaceObject is not a constructor" at new Resolver(),
// caused by @forge/resolver's CJS exports.default shape under webpack/ESM
// interop. pickDefault must unwrap every plausible shape.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import ResolverModule from '@forge/resolver';
import apiModule from '@forge/api';
import { pickDefault } from '../src/interop.js';

test('pickDefault unwraps the real @forge/resolver import into a constructor', () => {
  const Resolver = pickDefault(ResolverModule, (c) => typeof c === 'function');
  assert.equal(typeof Resolver, 'function');
  const resolver = new Resolver();
  resolver.define('ping', () => 'pong');
  assert.equal(typeof resolver.getDefinitions(), 'function');
});

test('pickDefault unwraps the real @forge/api import into a client with asUser', () => {
  const api = pickDefault(apiModule, (c) => typeof c?.asUser === 'function');
  assert.equal(typeof api.asUser, 'function');
});

test('pickDefault handles namespace / module.exports / direct shapes', () => {
  class Fake {}
  const isFn = (c) => typeof c === 'function';
  assert.equal(pickDefault(Fake, isFn), Fake);
  assert.equal(pickDefault({ default: Fake }, isFn), Fake);
  assert.equal(pickDefault({ default: { default: Fake } }, isFn), Fake);
  assert.equal(pickDefault({ __esModule: true, default: { default: Fake } }, isFn), Fake);
});
