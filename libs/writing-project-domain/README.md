# `@writers-block/writing-project-domain`

Provider-, storage-, and UI-independent contracts for a durable WritersBlock
Writing Project.

This package defines the records that survive application restarts: artifacts,
immutable artifact versions, conversations, agent runs, proposals, decisions,
project memory, and evaluations. It contains no Electron, React, database,
filesystem, or model-provider integration.

## Install in this workspace

```json
{
  "dependencies": {
    "@writers-block/writing-project-domain": "workspace:*"
  }
}
```

## Public usage

Create stable identifiers with the package factories and validate all data at a
process or persistence boundary:

```ts
import {
  BUILTIN_ARTIFACT_TYPES,
  CURRENT_SCHEMA_VERSION,
  ProjectSchema,
  createProjectId,
  type Project,
} from '@writers-block/writing-project-domain';

const now = new Date().toISOString();

const project: Project = ProjectSchema.parse({
  schemaVersion: CURRENT_SCHEMA_VERSION,
  kind: 'project',
  id: createProjectId(),
  name: 'Harbor novel',
  description: null,
  createdAt: now,
  updatedAt: now,
});

const manuscriptType = BUILTIN_ARTIFACT_TYPES.manuscript;
```

For untrusted serialized input, use `safeParse` and handle unsupported or
invalid records explicitly:

```ts
import { WritingProjectRecordSchema } from '@writers-block/writing-project-domain';

const result = WritingProjectRecordSchema.safeParse(JSON.parse(serialized));

if (!result.success) {
  // Surface recovery or migration guidance. Do not silently coerce the record.
  throw new Error('Unsupported or invalid Writing Project record');
}
```

Every durable record includes a `kind` discriminator and `schemaVersion`.
Durable record roots preserve unknown additive properties so a read/write cycle
does not erase data introduced by a newer compatible writer. Nested value
objects are strict to catch misspelled contract fields. A record with an
unsupported schema version is rejected; future versions must add an explicit
migration and extend the versioned schema union.

## Stable identity and time

Entity identifiers are branded, entity-prefixed UUIDv7 strings, such as
`artifact_…` and `revisionProposal_…`. Use the exported factories instead of
constructing identifiers from paths, titles, array positions, or timestamps.
An artifact ID survives a rename or move; `relativePath` is mutable metadata.

Timestamps are serialized ISO-8601 strings. New timestamps should use
`new Date().toISOString()`. Domain records never expose `Date` instances.

Content hashes use the explicit `sha256:<lowercase hex>` format. Callers are
responsible for computing and verifying hashes at their trusted I/O boundary.

## Artifact truth and history

An `Artifact` describes writer-visible Markdown and points to exactly one
current immutable `ArtifactVersion`. Its `canonicalStatus` is independent from
its active/archive lifecycle:

- `canonical` means the artifact is eligible durable project truth.
- `non-canonical` means it is retained for reference but must not be treated as
  established project truth.

Conversation messages, agent runs, reviews, proposed text, and tool output are
history or evidence. They do not become canonical project truth merely because
they were generated. Manuscript changes become truth only through an explicit
writer decision that creates a new artifact version.

Artifact types and relation kinds are keyed value objects rather than closed
TypeScript enums. Prefer the exported built-ins, but render and preserve unknown
keys so later releases and project-specific classifications remain readable.

## Pinned evidence and provenance

All project-specific evidence uses `ArtifactVersionRef`, never an unversioned
pointer to an artifact's current content. `GroundedCitation` adds a writer-
visible title, excerpt or location, and a reason the source supports the nearby
claim.

Every agent-produced message, proposal, and evaluation carries
`AgentOutputProvenance` with:

- the producing run;
- the writer instruction message;
- a bounded manifest of exact artifact versions and ranges;
- the provider/model snapshot; and
- the workflow key and version.

This data belongs in local project history. Manuscript content, instructions,
model output, and tool payloads must not be copied into logs, analytics, crash
reports, or error telemetry.

## Revision proposals

A `RevisionProposal` targets one artifact and one immutable base version. Its
half-open ranges use JavaScript UTF-16 code-unit offsets (`[start, end)`). Every
hunk must:

- belong to the same project, proposal, artifact, and base version;
- sit inside the proposal target range;
- have original text whose UTF-16 length matches its range; and
- be ordered and non-overlapping with the other hunks.

The proposal fingerprint must cover all acceptance-relevant immutable content,
including the base, ranges, text, instruction, known uncertainty, constraints,
and provenance. An
evaluation records the exact fingerprint it evaluated. Acceptance code must
still compare `proposal.baseVersionId` with the artifact's current version
inside the same transaction that writes the Markdown, version, decision, and
index update. A stored `stale` status or an earlier check is not sufficient.

Use `computeProposalFingerprint` when creating a proposal,
`completeRevisionProposalEvaluation` to enter `ready` or `blocked`, and
`acceptRevisionProposal` for the accepted transition, and
`rejectRevisionProposal` for an explicit whole-proposal rejection. The generic
proposal transition API intentionally cannot produce `ready`, `blocked`,
`accepted`, or `rejected`.
The evaluation-backed transition verifies the exact fingerprint and result;
the guarded acceptance API then requires a current base, valid fingerprint and
hunks, and the proposal's pending writer decision. The first MVP also permits a
current `proposed` record whose `evaluationId` is null to be accepted without
inventing evaluation history. A future `ready` proposal still requires its exact
passing evaluation.

`applyRevisionProposal` is the canonical deterministic content operation. It
validates ordered, non-overlapping hunks against the immutable base and applies
them without changing content outside their ranges. A committed acceptance is
invalid unless its result version content and hash exactly match this output.

Revision hunks are durable nested entities owned by a proposal, not standalone
Writing Project records. Their identifiers and ordinals must be unique inside
that proposal.

The first self-revision uses a new proposal ID, references the old proposal,
and sets `revisionAttempt` to `1`. The old proposal becomes `superseded`.
Automatic rebasing and revival of stale proposals are intentionally absent.

## State machines

Schemas reject impossible state-dependent field combinations. State transition
functions additionally enforce the allowed edges:

- Agent run: `queued -> running | cancelled`, then
  `running -> cancel-requested | succeeded | failed | cancelled`; terminal
  states do not transition.
- Proposal: guarded `completeRevisionProposalEvaluation` moves `proposed` to
  `ready | blocked`; generic transitions cover `stale | superseded`; guarded
  accept/reject functions require matching pending writer decisions. Acceptance
  permits the current unevaluated MVP `proposed` state or a future evaluated
  `ready` state.
  Accepted, rejected, stale, and superseded are terminal.
- Decision: `pending -> committed | aborted`; terminal states do not
  transition. A committed acceptance requires the resulting artifact version.
- Evaluation: `pending -> running`, then a terminal pass, failure, error, or
  cancellation. A passing evaluation must pass protected constraints.

An inferred project memory cannot become active without an explicit writer
confirmation decision. Rejection feedback remains evidence unless the writer
separately confirms it as memory.

## Validation boundaries

The entity schemas validate record shape and invariants that can be proven from
one record. Cross-record checks belong in the aggregate invariant layer and
must verify at least:

- every record belongs to the same existing project;
- `Artifact.currentVersionId` identifies a version owned by that artifact;
- version parents belong to the artifact and do not form cycles;
- relation endpoints and cited artifact versions exist;
- provenance agrees with the referenced agent run;
- a ready proposal has a passing persisted evaluation for its exact
  fingerprint;
- an accepted decision, proposal, and resulting version agree; and
- acceptance compares the exact base version again at commit time.

Restore and undo are additive, decision-backed operations. Their result version
must reproduce the selected source version, reference a matching committed
writer decision, and remain in the artifact's current version history.

Zod parsing is necessary boundary validation, not proof that an entire Writing
Project graph is internally consistent.
