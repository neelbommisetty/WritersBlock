import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';
import stableStringify from 'json-stable-stringify';

import type { RevisionProposal } from './schemas.js';
import { ContentHashSchema, type ContentHash } from './schemas.js';

const encoder = new TextEncoder();

export function hashContent(content: string): ContentHash {
  return ContentHashSchema.parse('sha256:' + bytesToHex(sha256(encoder.encode(content))));
}

export function computeProposalFingerprint(
  proposal: Pick<
    RevisionProposal,
    | 'projectId'
    | 'targetArtifactId'
    | 'baseVersionId'
    | 'targetRange'
    | 'hunks'
    | 'instruction'
    | 'rationale'
    | 'protectedConstraints'
    | 'citations'
    | 'provenance'
    | 'revisionAttempt'
    | 'previousProposalId'
  > &
    Partial<Pick<RevisionProposal, 'knownUncertainty'>>,
): ContentHash {
  const acceptanceRelevantProposal = {
    projectId: proposal.projectId,
    targetArtifactId: proposal.targetArtifactId,
    baseVersionId: proposal.baseVersionId,
    targetRange: proposal.targetRange,
    hunks: proposal.hunks.map((hunk) => ({
      id: hunk.id,
      projectId: hunk.projectId,
      proposalId: hunk.proposalId,
      targetArtifactId: hunk.targetArtifactId,
      baseVersionId: hunk.baseVersionId,
      ordinal: hunk.ordinal,
      range: hunk.range,
      originalText: hunk.originalText,
      originalTextHash: hunk.originalTextHash,
      replacementMarkdown: hunk.replacementMarkdown,
    })),
    instruction: proposal.instruction,
    rationale: proposal.rationale,
    ...(proposal.knownUncertainty === undefined || proposal.knownUncertainty === null
      ? {}
      : { knownUncertainty: proposal.knownUncertainty }),
    protectedConstraints: proposal.protectedConstraints,
    citations: proposal.citations,
    provenance: proposal.provenance,
    revisionAttempt: proposal.revisionAttempt,
    previousProposalId: proposal.previousProposalId,
  };

  const serialized = stableStringify(acceptanceRelevantProposal);
  if (serialized === undefined) {
    throw new TypeError('Proposal fingerprint input is not serializable');
  }
  return hashContent(serialized);
}
