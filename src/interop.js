// interop.js — CJS/ESM default-export unwrapping for @forge/* packages.
//
// @forge/resolver and @forge/api ship CommonJS with `exports.default = X`
// plus named exports. Under Forge's webpack bundling (and Node ESM), a
// default import can therefore bind to the module namespace object or to
// module.exports — neither of which is the class/client itself. On
// 2026-12-09 this crashed the deployed resolver at module load:
// "TypeError: out_namespaceObject is not a constructor" at
// `new Resolver()`, so every Custom UI invoke failed and the pages fell
// back to their bundled demo data.json.
//
// pickDefault walks the plausible shapes and returns the first value that
// satisfies `isUsable`, so the same code works in Node, webpack, and tests.

export function pickDefault(mod, isUsable) {
  const candidates = [mod, mod?.default, mod?.default?.default];
  for (const candidate of candidates) {
    if (candidate != null && isUsable(candidate)) return candidate;
  }
  return candidates.find((c) => c != null);
}
