import { loadRegistry } from './catalog.mjs';
import { loadSourceManifest, validateClaimSources } from './sources.mjs';

const registry = await loadRegistry();
const manifest = await loadSourceManifest();
validateClaimSources(registry, manifest);
console.log('Checked ' + manifest.sources.length + ' metadata-only sources and ' +
  registry.claims.length + ' canonical claim references. No third-party text downloaded.');
