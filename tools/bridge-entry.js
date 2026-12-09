// Bundled into each Custom UI resource as bridge.js (see npm run build:bridge).
// Exposes @forge/bridge invoke/view to the framework-free pages.
import { invoke, view } from '@forge/bridge';
window.BlockerBridge = { invoke, view };
