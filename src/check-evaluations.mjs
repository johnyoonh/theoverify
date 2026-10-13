import { loadRegistry } from './catalog.mjs';
import { loadSourceManifest } from './sources.mjs';
import { loadEvaluationDataset } from './evaluation/dataset.mjs';

const registry = await loadRegistry();
const manifest = await loadSourceManifest();
const dataset = await loadEvaluationDataset(
  new URL('../fixtures/evaluation-schema-only.json',import.meta.url), registry, manifest
);
console.log('Validated ' + dataset.examples.length + ' synthetic schema-only records. ' +
  'No accuracy metrics or human theological validation claimed.');
