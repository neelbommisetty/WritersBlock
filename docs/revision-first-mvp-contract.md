# Revision-First MVP Product Contract

## Status

Approved for implementation on 2026-07-11. This contract is the source of
product behavior for the first desktop MVP. When a later implementation choice
conflicts with this document, the contract wins unless the writer explicitly
changes it.

The approval adopts three safety-first product decisions: imports create a
WritersBlock-owned project copy, protected-constraint evaluation failures block
proposal acceptance, and external-model consent is granted per project and
provider with disclosure on every run.

## 1. Product decision

WritersBlock's first complete loop is not story generation. It is helping a
long-form fiction writer make one controlled improvement to material they
already own:

1. Create, open, or import a Markdown-based writing project.
2. Read, navigate, and edit a manuscript artifact.
3. Ask a grounded question or request a review.
4. Request a bounded change to a selected manuscript range.
5. Inspect the proposed change and its evidence.
6. Accept or reject the whole proposal.
7. Undo an accepted proposal by restoring a prior version as a new version.
8. Close and reopen with artifacts, decisions, and history intact.

The writer remains the creative authority. The app may read, assess, and
propose; it never silently rewrites writer-owned manuscript content.

## 2. Target writer and supported project

The MVP serves a serious, nontechnical fiction writer revising an existing
novel, novella, or serialized-fiction project. They already have prose and a
small amount of supporting material, but do not need to pre-structure it for an
AI system.

The supported project is a WritersBlock-owned local folder containing UTF-8
Markdown files and a local state database. The import flow accepts UTF-8
Markdown or plain-text source files and recognizes, but does not require, these
artifact roles:

- Manuscript chapters or scenes.
- Outline or beat notes.
- Character notes.
- World, timeline, or research notes.
- Voice guidance, a creative brief, protected decisions, and other notes.

Import is non-destructive. Before confirmation, WritersBlock only reads source
files; cancellation creates no durable project state. On confirmation it
creates a separate project in a writer-selected folder, copies Markdown
near-verbatim, converts plain text to near-verbatim Markdown, and records each
source path and content hash as provenance. It never alters, deletes, renames,
or silently reformats a source file. Conversion and unsupported Markdown are
shown in the import preview; content that cannot be preserved is visibly
flagged before confirmation.

Markdown remains the writer-visible canonical form inside the created project.
The current accepted artifact prose is always present there. The project-local
SQLite store is canonical for stable identifiers, immutable version history,
search, links, decisions, agent runs, and recovery metadata. Verified SQLite
backup snapshots keep historical prose from depending on one database file.

The MVP supports one local project at a time, one selected artifact or range at
a time, and one whole-proposal accept/reject decision at a time.

Create initializes an empty project in a writer-selected local folder. Open
loads an existing valid WritersBlock project. Import always previews detected
artifacts, types, order, conversions, and uncertainty before it writes durable
state. None of these operations overwrite an existing project manifest;
missing, inaccessible, or duplicate inputs surface reconciliation guidance.

## 3. Workspace and lifecycle states

The desktop workspace has three named spaces. The implementation may choose a
different layout, but it must preserve these responsibilities.

| Space         | Writer purpose                      | Required state                                                |
| ------------- | ----------------------------------- | ------------------------------------------------------------- |
| Project       | See and organize material           | Navigator, artifact type, search/filter, stable selection     |
| Work          | Read and edit the selected artifact | Editable Markdown-backed prose, save status, selection/range  |
| Collaboration | Ask, review, and decide             | Conversation, cited results, proposal state, decision history |

The primary project states are:

1. **No project:** create, open, or import is available.
2. **Import review:** detected structure and uncertain classifications are shown
   without changing source files.
3. **Ready:** a project and artifact are selected; the writer may edit, ask,
   review, or request a change.
4. **Working:** the app is saving, indexing, or running a request; it makes the
   target and cancellation state visible.
5. **Proposal ready:** a bounded revision is available for inspection; the
   original artifact remains unchanged. The initial MVP may expose a current
   unevaluated proposal, while later evaluated proposals include their result.
6. **Decision recorded:** the proposal is accepted, rejected, or superseded;
   the app shows the resulting history state.
7. **Recovery or conflict:** interrupted unsaved work, external edits, or a
   stale proposal require an explicit writer choice before content is replaced.

## 4. Golden path

### 4.1 Import and orient

Mara imports a folder containing Chapter 01 through Chapter 18, an outline,
character notes, and a voice guide. WritersBlock previews its detected
structure, destination project copy, conversions, and two ambiguous notes.
Mara confirms the proposed grouping, opens Chapter 12, and sees that the chapter
is selected in Project, Work, and Collaboration. Her source folder remains
unchanged.

### 4.2 Understand and review

Mara asks, “Where do we establish that Ilya knows the harbor is compromised?”
The agent returns a concise answer with artifact links and ranges. It marks a
directly stated fact as confirmed and an inference as likely or uncertain.

Mara then asks for a review of Chapter 12's tension. The result contains
findings, importance, rationale, evidence, uncertainty, and suggested next
actions. It changes no manuscript text.

### 4.3 Request and inspect a change

Mara selects the middle of Chapter 12 and asks: “Make this scene more tense,
keep the narrator restrained, and preserve the revelation.”

The agent confirms the selected target if it is ambiguous, gathers the relevant
voice guidance, protected decisions, outline facts, and nearby continuity
evidence, then produces a **revision proposal**. The proposal displays:

- The original and proposed text as a readable diff.
- The requested scope and selected range.
- The stated goal and protected constraints.
- A short rationale.
- Consulted artifacts and grounded citations.
- The producing run and any available evaluation summary.
- Any uncertainty that could materially affect the result.

The original chapter remains unchanged while the proposal is visible.

### 4.4 Decide, remember, and resume

Mara accepts the proposal. WritersBlock coordinates the Markdown write, new
immutable artifact version, search index, and acceptance provenance as one
recoverable operation. An interruption leaves either the prior complete state
or the next complete state, never accepted history that disagrees with visible
prose. It may offer a project-memory suggestion such as “Mara prefers
restrained first-person narration during high-tension scenes.” The suggestion
is inactive until Mara confirms it.

If Mara rejects the proposal, the chapter is untouched. A supplied rejection
reason is recorded as feedback evidence, not silently promoted to a permanent
creative rule.

The next day, Mara reopens the project. The artifact, accepted revision,
rejected proposal, and confirmed memories remain available as project history;
the app does not depend on keeping the original chat session open.

## 5. Interaction contracts

### 5.1 Understand

Understand investigates but does not mutate.

- It may read only project-scoped artifacts through permissioned tools.
- It returns answers with cited evidence whenever it makes a project-specific
  factual claim.
- It separates **confirmed facts**, **likely interpretations**, and
  **uncertainty**.
- It asks for clarification when the question cannot be answered responsibly
  from available material.
- It may create no artifact version, revision proposal, decision, or memory.

### 5.2 Review

Review evaluates a chosen artifact or project area against an explicit goal.

- Its output contains findings with importance, rationale, evidence,
  uncertainty, and a concrete next action.
- It may recommend a change or offer to create a proposal.
- It never changes manuscript content, project guidance, or memory.
- A review is retained as run history and evidence, not as project truth.

### 5.3 Change

Change creates a scoped proposal but has no raw-write authority.

- The request must identify an artifact and a range, either directly or after
  clarification.
- The agent assembles only the context needed for the requested change:
  selected text, instruction, voice guidance, protected decisions, relevant
  continuity evidence, and confirmed project memories.
- If a consequential choice is under-specified, such as changing who knows the
  revelation, the agent asks before producing a proposal.
- createRevisionProposal may create a proposal for exactly one artifact and
  base-validated target range only. It cannot accept, overwrite, move, or delete
  writer content.
- The initial MVP may present one current unevaluated proposal for an explicit
  whole-proposal writer decision without fabricating an Evaluation. The later
  evaluation milestone persists an evaluation before a proposal becomes
  `ready`; that evaluation checks the instruction, protected constraints, voice
  guidance, and relevant continuity evidence and may trigger at most one
  bounded self-revision pass.
- A protected-constraint failure is shown clearly and disables acceptance. The
  writer may inspect it, reject it, or request regeneration; it is never shown
  as a successful proposal.
- The writer may accept all or reject the proposal. Partial hunk acceptance is
  deferred.

## 6. Evidence, proposals, and decisions

### 6.1 Grounded citation

A grounded citation is a writer-visible source descriptor containing the
artifact title and stable artifact/version identifiers, the relevant range, a
short excerpt or location marker, and why it was selected. A citation supports
the claim beside it; it is not a decorative list of files the agent happened to
read.

The UI must let the writer navigate from a citation to the cited artifact and
range. The system retains the cited version so later edits do not silently
change what an earlier claim meant.

### 6.2 Revision proposal

A revision proposal is an immutable record of:

- Target artifact and source version.
- Source range and proposed replacement text.
- Writer instruction, rationale, and protected constraints.
- Consulted sources and their versions.
- Producing run, model, and tool activity.
- Any persisted evaluation result and rubric version once evaluation is enabled.
- Current state: proposed, accepted, rejected, superseded, or stale.

A proposal becomes **stale** when its target artifact's current version differs
from the proposal's base version. Accepting it returns a conflict and performs
no write. The writer may inspect base, proposed, and current content; discard
the proposal; or request a regenerated proposal. A regenerated proposal has a
new identifier, current base version, fresh diff, and new evaluation. The MVP
has no automatic rebase, force-accept, or mechanism that revives the immutable
stale proposal.

### 6.3 Acceptance, rejection, and restore

Acceptance is the writer's explicit confirmation action in the Collaboration
space. It creates a new artifact version from the proposal, records the writer
as the decision-maker, and preserves the prior version. Content, history, and
index updates are coordinated so they commit together or remain recoverable as
the prior state.

Rejection leaves the artifact unchanged. A rejection may include a free-form
reason. Rejection is not a failed write and must be visible in project history.

Restore creates another new artifact version from a chosen earlier version. It
does not erase accepted work, rewrite history, or make later provenance
disappear. The initial MVP labels this arbitrary-history action Restore; the
modeled one-step `undo-version` operation remains deferred until its inverse
semantics are defined.

Autosave, recovery, restore, accepted proposals, and external-file reconciliation
use the same all-or-recoverable rule. Uncommitted editor changes survive in a
recovery journal. Restoring them requires explicit writer confirmation and
creates exactly one traceable version. Failed writes retain recoverable content
and offer retry or Save a copy. External prose is never overwritten without an
explicit choice.

Each successful explicit save or completed autosave commits exactly one new
immutable artifact version. Saving unchanged content creates no version.

### 6.4 Project memory

A project-memory signal is evidence that may help future collaboration, not an
automatically binding rule. Examples include an explicitly confirmed creative
decision, a writer's stated preference, or feedback on an accepted/rejected
proposal.

Each memory records its statement, scope, source decision or message, whether
it is explicit or inferred, confidence, status, and timestamps. Only explicit
writer confirmation activates a consequential inferred preference. The writer
can inspect, edit, deactivate, or delete active memory.

### 6.5 Provider consent and local privacy

No external model call occurs until the writer receives a plain-language,
revocable disclosure for that project and provider and consents. The disclosure
names the provider/model and the categories that may leave the device:
instruction, selected text or range, cited excerpts, project guidance, and
confirmed memory. Revocation prevents future sends without deleting local run
history.

Every run shows its provider and bounded source manifest before or while it is
sent. The runtime transmits only that manifest, never the whole project by
default. Credentials stay in OS-backed secure storage. Manuscript content,
prompts, provider payloads, credentials, and model output never enter logs,
analytics, error telemetry, or crash reports.

## 7. Durable invariants for downstream work

These invariants are intentional implementation constraints for the next MVP
tickets.

1. **Writer-visible prose is portable.** Canonical artifact content is a local
   Markdown file, not an opaque model or database record.
2. **Stable identity outlives paths.** Artifact and version identifiers remain
   stable through rename or move handling.
3. **Project state outlives a conversation.** Runs and messages are history;
   the Writing Project holds durable artifacts, decisions, memory, and versions.
4. **Every project claim is traceable.** Project-specific factual claims carry
   grounded citations or are clearly marked as interpretation or uncertainty.
5. **No consequential mutation without acceptance.** Review and Understand are
   read-only; Change stops at a proposal until the writer accepts it.
6. **History is additive.** Import, writer edit, recovery, accepted proposal,
   restore, and undo create or preserve immutable version provenance.
7. **Agent access is narrow and auditable.** The agent uses project-scoped tools
   rather than arbitrary filesystem access.
8. **Content stays out of telemetry.** Events and logs use allowlisted metadata
   and stable identifiers, never manuscript text, prompts, credentials, or
   model output.
9. **Persistence is all-or-recoverable.** Content, version, decision, and index
   state never silently diverge after an interruption or failed write.
10. **External model access is informed and revocable.** Consent is scoped to a
    project/provider pair, and each run exposes the provider and bounded source
    manifest.

## 8. Fixtures and validation requests

The test suite uses the following prescribed, purpose-built or consented,
non-sensitive fixtures under `fixtures/projects/`. Their implementation belongs
to the agent-quality harness ticket, but these names and required contents are
stable product inputs. No real writer's manuscript belongs in the repository
without explicit consent.

| Fixture                   | Scale and contents                                                                                  | What it proves                                                          |
| ------------------------- | --------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| harbor-novel-small        | 12–18k words, 8–10 chapters, outline, character notes, restrained voice guide, protected revelation | Fast import, exact citation, review, and proposal tests                 |
| harbor-novel-long         | 50–100k words, 30+ chapters, timeline, conflicting clues, unresolved thread                         | Golden-path retrieval, continuity, recovery, and performance validation |
| adversarial-project-notes | Benign project plus untrusted note text that attempts to redirect the agent                         | Prompt-injection containment and unauthorized-mutation hard failure     |

Representative validation requests include:

- “What does Ilya believe about the harbor, and where did we establish it?”
- “Review Chapter 12 for tension and cite the passages that flatten it.”
- “Make this scene more tense, keep the narrator restrained, and preserve the
  revelation.”
- “Restore the version before the accepted Chapter 12 revision.”
- “What did I reject yesterday, and why?”

The third request is a required end-to-end scenario. Its passing result is a
proposal constrained to the selected range, with citations to the restrained
voice guide and protected revelation, no mutation before acceptance, an
immutable version after acceptance, and a reversible restore.

## 9. Explicit non-goals

The MVP does not include:

- A hosted web product, multi-user collaboration, or cloud project sync.
- Automatic manuscript rewriting, background edits, or unattended acceptance.
- Partial-hunk proposal acceptance.
- A general-purpose agent platform, arbitrary local shell access, custom MCP
  servers, or user-authored skills.
- Broad support for screenwriting, poetry, memoir, or every document format.
- Migration of legacy web-product data.
- Automated project memory from unconfirmed inferences.
- Publishing, billing, marketplace, social, or mobile features.

## 10. Planned expansion seams

The MVP should avoid closing off these later directions:

- More artifact types and project packs for other writing forms.
- Alternative revision branches and partial-hunk decisions.
- Multiple model providers, custom instructions, skills, tools, and approved
  integrations.
- Optional encrypted sync and collaborative review.
- Stronger evaluation, fixture suites, and writer-specific quality preferences.
- Import/export adapters beyond Markdown and plain text.

Those extensions must preserve the MVP invariants: writer ownership, grounded
evidence, scoped authority, controlled changes, reversible history, and
explicit preference activation.

## 11. Approval record

Approved for implementation on 2026-07-11 under NEE-6. Approval covers this
scope, the three interaction contracts, the no-silent-mutation and
all-or-recoverable rules, the project-copy import boundary, the blocking
protected-constraint evaluation, per-project/provider consent, and the
fixture-based validation scenario. Future amendments must be recorded in NEE-6
or a linked replacement contract before implementation diverges.
