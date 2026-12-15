import { SCHEMA, textHashes } from './contract.mjs';

// Original English contrastive controls, NOT gold, NOT a native-speaker evaluation.
// Target is a placeholder, not a claimed Pashto translation.
export function demoRequest() {
  const source = 'The speaker said that the Son did not condemn the visitor.';
  const cases = [
    ['faithful_control', source],
    ['injected_fault', 'The speaker said that the Son condemned the visitor.'],
    ['injected_fault', 'The speaker said that the Father did not condemn the visitor.'],
    ['injected_fault', 'The visitor said that the Son did not condemn the speaker.'],
    ['injected_fault', 'The visitor arrived.'],
    ['injected_fault', null]
  ];
  return { schema_version: SCHEMA, asset_id: 'synthetic-demo', locale: 'ps-AF', rights: 'synthetic_non_gold',
    segments: cases.map(([control, back_translation],i) => {
      const s = { segment_id: 'control-' + (i+1), start_ms: i*1000, end_ms: (i+1)*1000,
        source, target: 'د بېلګې متن', back_translation, control };
      return { ...s, hashes: textHashes(s) };
    }) };
}
// Explicit canned fixture, never a semantic engine. Nothing in this module
// can produce live provenance or call a provider.
export const fixtureVerifier = {
  async verify({ claim, evidence }) {
    const original = 'The speaker said that the Son did not condemn the visitor.';
    const changed = ['The speaker said that the Son condemned the visitor.',
      'The speaker said that the Father did not condemn the visitor.',
      'The visitor said that the Son did not condemn the speaker.'];
    const other = evidence[0]?.text;
    const verdict = claim === original && other === original ? 'supported' :
      (claim === original && changed.includes(other)) || (other === original && changed.includes(claim))
        ? 'contradicted' : 'insufficient';
    return { claim, verdict, evidenceIds: verdict === 'insufficient' ? [] : [evidence[0].id] };
  },
  async verifyMany(inputs) { return Promise.all(inputs.map(i => this.verify(i))); }
};
