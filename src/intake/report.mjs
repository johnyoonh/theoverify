/** Research preview format. A finding about a source is never synthesized without a reviewed source. */
export function createIntakePreview(parsed) {
  if (!parsed || parsed.mode !== 'local_parse_only' || !Array.isArray(parsed.segments)) {
    throw new TypeError('Requires a parsed, local-only intake result.');
  }
  const breakdown = Object.create(null);
  for (const segment of parsed.segments) {
    breakdown[segment.kind] = (breakdown[segment.kind] ?? 0) + 1;
  }
  return {
    schema_version: '1.0.0',
    type: 'research_intake_preview',
    source_type: parsed.source_type,
    source_length: parsed.input_length,
    reviewed_source_available: false,
    evidence_verified: false,
    doctrinal_findings: [],
    safeguarding_findings: [],
    overall_heresy_or_cult_label: null,
    confessional_alignment: 'not_assessed',
    label: 'Transcript structure only — theological and safeguarding verification not performed',
    breakdown: { ...breakdown },
    segments: parsed.segments.map(s => ({ ...s, status: 'not_verified', source_citation: { ...s.span }, confession_citation: null })),
    next_steps: [
      'Confirm speaker identities and candidate propositions with the person who supplied the material.',
      'Source-based confessional comparisons require reviewed doctrinal propositions and cited passages.',
      'Potential coercion requires contextual evidence and safeguarding review, not a cult score.',
    ],
  };
}
