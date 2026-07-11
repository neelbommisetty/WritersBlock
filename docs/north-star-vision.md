# WritersBlock North Star Vision

## 1. Executive Vision

WritersBlock is Codex for creative writing.

The equivalent of a codebase is a writing project: a manuscript surrounded by
its outline, scenes, characters, world, research, creative decisions, revision
history, and the writer's evolving sense of what the work should become.

A writer can create a new project or bring in an existing one, then work with an
agent that can understand what exists, answer questions about it, review its
current state, identify problems, propose and apply changes, continue the work,
and preserve continuity over time.

The internal system should have the power and extensibility of a modern coding
agent. It should be able to inspect project artifacts, gather context, use
tools, follow skills, execute multi-step work, evaluate results, maintain
history, and integrate with external systems. Writers should experience that
power through a humane desktop application built around writing concepts, not
through a terminal or technical agent interface.

The north star is:

> A writer can open any long-running creative project, express what they are
> trying to understand or accomplish, and trust WritersBlock to investigate the
> right material, work coherently across the project, preserve creative intent,
> present controlled changes, and become better aligned with the writer over
> time.

WritersBlock should be simple enough that a nontechnical writer can use its
full core experience without learning about prompts, context windows, tool
calls, MCP, or model routing. It should also be open enough that an advanced
user can bring custom instructions, skills, tools, MCP servers, models, and
integrations into the environment.

The product should be complete by default and deeply programmable by choice.

## 2. The Codex Analogy

Codex is valuable because it does more than generate snippets. It can enter an
existing repository, inspect its structure, understand instructions, find the
relevant files, make coordinated changes, run checks, show what changed, and
continue from the resulting state.

WritersBlock should bring that operating model to creative work.

| Coding agent concept      | WritersBlock concept                                    |
| ------------------------- | ------------------------------------------------------- |
| Repository                | Writing project                                         |
| Source files              | Manuscript, chapters, scenes, notes, and outlines       |
| Project instructions      | Creative brief, voice guide, canon, and project rules   |
| Codebase search           | Project-aware reading and retrieval                     |
| Edit tool                 | Structured manuscript revision                          |
| Diff                      | Proposed writing change                                 |
| Tests and static analysis | Continuity, prose, intent, and quality checks           |
| Branch                    | Alternative direction, draft, or revision path          |
| Commit history            | Revision history and provenance                         |
| Coding skill              | Creative or editorial workflow                          |
| MCP server or integration | Research, publishing, document, or knowledge connection |
| Terminal agent            | Writer-native desktop collaborator                      |

This analogy should guide the architecture, not dictate the interface. A writer
should work with scenes, drafts, alternatives, revision goals, feedback, and
project memory. They should not need to manage repositories, patches, tool
schemas, or context windows.

There is also an important difference between code and writing. Code can often
be checked against objective behavior. Creative quality is contextual,
subjective, and frequently ambiguous. WritersBlock must therefore optimize for
the writer's intent rather than a universal idea of "better writing." The agent
can investigate, propose, compare, and evaluate, but the writer remains the
creative authority.

## 3. Product Definition

WritersBlock is an agentic desktop workspace for persistent creative writing
projects.

It is not primarily:

- A prompt generator.
- A generic chatbot.
- A document editor with AI buttons.
- A one-shot story generator.
- A grammar checker.
- A passive critique tool.
- A technical agent harness presented to writers.

These capabilities can exist inside the product, but none of them defines it.
The defining unit is the Writing Project. The defining behavior is an agent
working coherently across that project over time.

The initial design center should be serious long-form fiction writers working
on projects too large and interconnected for ordinary AI chat. Novels,
novellas, serialized fiction, and substantial short-story projects create the
clearest need for cross-chapter context, character memory, continuity,
revision history, and project-specific taste.

The architecture should remain broad enough to support screenwriting, memoir,
narrative nonfiction, poetry, game writing, and other creative forms through
new artifact types, skills, and project packs. The first experience should not
attempt to serve every form equally.

## 4. The Core Product Loop

The core interaction loop is:

1. The writer expresses an intention.
2. The agent determines whether the writer wants to understand, review, or
   change the project.
3. The agent examines the relevant manuscript and project context.
4. It forms an approach and asks for clarification when a consequential choice
   is genuinely underspecified.
5. It uses writing-specific tools and skills to perform the work.
6. It checks the result against the writer's request, project rules, and
   applicable quality criteria.
7. It presents an answer, critique, alternative, project update, or proposed
   revision.
8. The writer accepts, rejects, edits, compares, or redirects the result.
9. The accepted project state and useful preference signals carry forward.

This is the product. Chat is an important orchestration surface for the loop,
but WritersBlock is not merely a chat application.

## 5. Project Lifecycle

### Create A New Project

A writer should be able to begin with an idea, an outline, a partial scene,
reference material, or nothing at all.

WritersBlock should help establish only as much structure as the writer needs:

- Project premise and intent.
- Working manuscript structure.
- Initial outline or exploratory notes.
- Characters and relationships.
- World or research context.
- Voice and style guidance.
- Constraints and protected decisions.
- Initial goals and open questions.

The product should not force every writer into extensive planning before they
can write. A discovery writer can begin with a scene and allow project
understanding to emerge. A planner can create a structured project before
drafting.

### Onboard An Existing Project

A writer should be able to bring an existing manuscript and supporting material
into WritersBlock without first reorganizing everything for the agent.

The onboarding process should:

1. Import or connect the supplied material.
2. Identify manuscripts, chapters, scenes, outlines, notes, and references.
3. Build an initial map of the project.
4. Produce a concise explanation of what appears to exist.
5. Extract possible characters, relationships, timeline events, world facts,
   themes, and unresolved threads.
6. Identify contradictions and uncertain interpretations.
7. Ask the writer to confirm consequential assumptions.
8. Build initial project memory from confirmed understanding.

Onboarding should be non-destructive. The system should preserve source
material, distinguish extracted facts from interpretations, and make it clear
what WritersBlock believes about the project.

### Resume And Continue

Returning to a project should feel like returning to an ongoing collaboration,
not starting a new chatbot conversation.

The writer should be able to ask:

- Where did I leave off?
- What changed in the last session?
- What decisions are still unresolved?
- Which revision goals remain open?
- What should I review before continuing?
- Continue from the current scene using the direction we chose yesterday.

The project, not one chat thread, is the source of continuity.

## 6. The Writing Project Substrate

The Writing Project is the durable object shared by every surface and every
agent run.

### Human-Visible Layer

This is what the writer works with directly:

- Manuscript.
- Chapters and scenes.
- Outline and story structure.
- Characters and relationships.
- Timeline.
- Locations, world rules, and lore.
- Research and reference material.
- Notes and fragments.
- Creative brief.
- Voice and style guide.
- Revision goals.
- Open questions and unresolved threads.
- Alternatives and discarded directions.
- Draft and revision history.

These should feel like normal creative materials. They can be read, edited,
discussed, imported, exported, linked, and reorganized.

### System Layer

This is what allows the agent to work coherently:

- Stable artifact identifiers.
- Artifact types and metadata.
- Relationships between artifacts.
- Canonical and non-canonical status.
- Context indexes and retrieval signals.
- Accepted and rejected changes.
- Agent run history.
- Revision provenance.
- Memory sources and confidence.
- Evaluation definitions and results.
- User preference signals.
- Model, skill, tool, and integration metadata.

The system layer should surround the visible project rather than replace it. If
WritersBlock stores only documents, the agent has weak continuity and weak
structure. If it stores only database objects, the writer loses the natural
feel and portability of writing materials. The product needs both human-readable
artifacts and machine-readable project state.

The project's truth must not live only in an agent session. Conversations and
runs are evidence and history; the Writing Project is the durable source of
state.

## 7. Three Forms Of Agent Work

Most work should fit one of three understandable modes.

### Understand

The agent investigates the project without changing it.

Examples:

- What has happened so far?
- What does Mara currently believe?
- Where did we establish this world rule?
- Which plot threads remain unresolved?
- Explain the structure of the second act.
- How has this relationship changed across the manuscript?
- What was I trying to accomplish in the last revision?

Answers should cite or link to relevant project artifacts. The agent should
separate confirmed facts, likely interpretations, and uncertainty.

### Review

The agent examines the work against a goal and produces findings before making
changes.

Examples:

- Review current progress.
- Find continuity errors.
- Identify abandoned plot threads.
- Check character motivation.
- Flag pacing problems.
- Compare the manuscript with the outline.
- Proofread this chapter.
- Review tone and voice consistency.
- Determine whether this scene fulfills its purpose.

Review results should provide evidence, severity or importance, rationale, and
a concrete next action. The agent may propose fixes, but should not silently
rewrite the manuscript during a review.

### Change

The agent creates or revises project artifacts.

Examples:

- Correct the confirmed continuity problems.
- Fix grammar without changing the voice.
- Make the dialogue less expository.
- Increase tension while preserving the revelation.
- Rewrite the transition between these scenes.
- Update the outline to match the manuscript.
- Produce three alternatives for the ending.
- Continue the scene from the current stopping point.

Changes should be scoped, reviewable, reversible, and connected to the
instruction and context that produced them.

The product can infer these modes from natural language. They do not need to
become technical controls, but the user should always understand whether the
agent is reading, assessing, or changing the project.

## 8. Desktop Product Experience

The primary product should be a desktop application that feels calm,
writer-native, and useful for sustained work.

Its core environment should connect three spaces:

### Project

The project's manuscript, scenes, outline, characters, notes, references,
memory, and history.

### Work

The artifact currently being read, written, compared, or revised.

### Collaboration

Conversation, agent activity, revision goals, alternatives, review findings,
and decisions.

These are not separate products. They are views into the same Writing Project.
A decision made in collaboration should be visible during revision. An accepted
revision should update project state. A review should link directly to the
relevant text. The agent should be able to explain what changed after the user
moves between surfaces.

The agent should normally return one or more writer-understandable objects:

- An answer grounded in project material.
- A review with findings.
- A proposed revision.
- A set of alternatives with tradeoffs.
- A project update, such as a character note or confirmed continuity fact.

Raw tool logs, context assembly, provider details, and execution internals can
remain available for diagnostics or advanced users without dominating the
writing experience.

The desktop application should remain useful as a writing and project
environment even when generation is unavailable. The writer owns the work and
can export it in durable formats.

## 9. Project Memory And User Memory

Memory should make collaboration more coherent without becoming a hidden set of
assumptions the writer must fight.

### Project Memory

Project memory contains information that is true or useful within one project:

- Canonical story facts.
- Character state and relationships.
- Timeline and continuity.
- World rules.
- Narrative perspective.
- Voice and style guidance.
- Themes and motifs.
- Protected creative decisions.
- Intent behind important scenes.
- Current revision goals.
- Rejected directions.
- Unresolved questions.

Project memory answers:

> What must the agent know to work coherently on this project?

### User Memory

User memory contains preferences that may apply across projects:

- Preferred collaboration style.
- Desired amount of explanation.
- Default permission preferences.
- Common prose dislikes.
- Formatting preferences.
- Typical proofreading strictness.
- Preference for alternatives or direct recommendations.
- Repeated feedback patterns.

User memory answers:

> How does this person prefer to write and collaborate?

The priority order should be:

1. Current instruction.
2. Project-specific guidance.
3. User preference.
4. General writing defaults.

This prevents global taste from flattening deliberate differences between
projects.

Memory should record its source and distinguish explicit instructions from
inferred signals. The writer should be able to inspect, edit, reject, scope, or
forget memories. The agent can suggest a durable memory after meaningful
feedback, but consequential creative conclusions should not silently become
permanent rules.

## 10. Taste And Quality

WritersBlock should compete on project understanding, taste alignment, and
iterative quality rather than model access alone.

Strong output should emerge from:

- The current creative intention.
- Relevant project context.
- Explicit voice and style guidance.
- Accepted and rejected revisions.
- User-defined quality criteria.
- Critique and revision passes.
- Comparison between alternatives.
- The writer's direct edits after an agent proposal.

Proofreading, grammar correction, and tone adjustment are important default
skills, but they are not the product identity. Their value comes from operating
inside the project. WritersBlock should know which unusual grammar is
intentional, which character is speaking, which voice the project requires,
and what meaning a cleanup must preserve.

The system should not optimize for generic polish. Generic polish often removes
specificity, tension, ambiguity, rhythm, or voice. Its job is to help the work
become more itself according to the writer's intent.

## 11. Evaluation Philosophy

Creative evaluations should be user-driven and evidence-based.

The writer should be able to define what matters in natural language:

- Preserve the restrained first-person voice.
- Increase emotional pressure.
- Avoid overexplaining the mystery.
- Keep the scene grounded in physical action.
- Make sure the character does not sound too modern.
- Maintain continuity with the previous chapter.
- Make the ending feel inevitable but not predictable.

WritersBlock should turn these standards into structured checks containing:

- A score, judgment, or finding.
- Rationale.
- Evidence from the work.
- Specific failure points.
- Uncertainty where appropriate.
- A suggested next revision.
- Links to the evaluated artifact and producing run.

The default quality loop should be:

1. Understand the user's goal.
2. Retrieve relevant context.
3. Produce or revise the work.
4. Evaluate it against the requested outcome and project rules.
5. Identify meaningful gaps.
6. Revise again or present the tradeoff to the writer.

Predefined evaluation packs can provide useful defaults for continuity, voice,
scene purpose, pacing, character motivation, genre promise, emotional effect,
clarity, and prose density. They should remain editable and should not replace
project-specific intent.

## 12. Skills As Creative Workflows

Skills teach the agent how to perform recurring forms of creative and editorial
work. They are not merely saved prompts.

A skill should define:

- When it applies.
- What context it requires.
- Which tools and connections it may use.
- What it is allowed to change.
- What must remain protected.
- Which process or passes it follows.
- What output contract it uses.
- How it evaluates its result.
- What the writer reviews afterward.

WritersBlock should ship with meaningful default skills, including:

- Project onboarding.
- Project orientation and summarization.
- Draft continuation.
- Developmental review.
- Continuity audit.
- Character consistency review.
- Scene revision.
- Dialogue revision.
- Line editing.
- Proofreading.
- Voice and tone review.
- Outline development and reconciliation.
- Pacing analysis.
- Ending exploration.
- Research integration.
- Submission preparation.

The product should select appropriate skills automatically from the writer's
request. Writers can inspect or explicitly invoke them when useful.

Users should also be able to create, import, modify, and share skills. A writer
could say:

> This is the five-pass editing process I use for every chapter. Turn it into a
> reusable skill.

WritersBlock should help create, test, explain, and refine that skill. Advanced
users should be able to edit its underlying representation directly.

## 13. Tools, MCP, And Connections

Skills describe how the agent works. Tools and integrations expand what it can
know or do.

WritersBlock should support compatible MCP servers and other integration
mechanisms. In the normal product experience, these should be presented as
Connections rather than protocol configuration.

Potential connections include:

- Local files and folders.
- Google Docs and Drive.
- Dropbox and other storage providers.
- Scrivener import and export.
- Obsidian and note systems.
- Notion and knowledge bases.
- Zotero and research libraries.
- Web research.
- Dictionaries and language references.
- World-building databases.
- Image and visual reference libraries.
- Publishing platforms.
- Editorial and project-management systems.
- Custom private databases and tools.

A fantasy writer could connect a lore database. A historical novelist could
connect a research archive. A writing team could connect shared documents. A
publisher could connect an internal style guide and submission workflow.

WritersBlock should provide a small, high-quality set of default connections
for common writing workflows while allowing users to bring their own MCP
servers and tools. The extension boundary should not be limited to integrations
anticipated by the WritersBlock team.

## 14. Creative Packs And Ecosystem

Skills, project instructions, tools, memory schemas, artifact types, and
evaluation rubrics should be bundleable into installable Creative Packs.

Examples include:

- Mystery Writing Pack.
- Romance Revision Pack.
- Screenwriting Pack.
- Historical Fiction Research Pack.
- Developmental Editor Pack.
- Publishing Submission Pack.
- A particular editor's revision methodology.
- A writing community's workshop process.

Creative Packs create an ecosystem around writing practice rather than around
isolated prompts. A pack can carry a coherent method while remaining inspectable
and customizable.

The long-term platform should allow writers, editors, writing teachers,
publishers, and developers to create and distribute these extensions. Discovery,
trust, compatibility, and quality signals will matter as much as installation.

## 15. Progressive Extensibility

WritersBlock should provide two depths of experience inside one product.

### Default Experience

The writer opens a project and starts working. Appropriate context, skills, and
tools are selected automatically. Strong defaults make the product valuable
without configuration.

### Studio Experience

Advanced users can inspect and customize:

- Project instructions.
- Installed skills and Creative Packs.
- Connections and tools.
- Models and providers.
- Permissions.
- Context policies.
- Project and user memory.
- Evaluation rubrics.
- Automations and recurring workflows.
- Agent behavior and output contracts.

The principle is:

> Simple by default, deeply programmable by choice.

Writers should ask for outcomes rather than configure an agent stack. No serious
user should eventually be constrained by only the workflows WritersBlock's
creators anticipated.

## 16. Product And Platform Boundary

WritersBlock has distinct layers with clear ownership.

### WritersBlock Desktop Product

The writer-facing workspace: projects, manuscript, editor, collaboration,
review, changes, alternatives, history, memory, skills, and connections.

### Writing Project Substrate

The durable creative object: artifacts, relationships, canon, project state,
revision history, and provenance.

### Creative Workflow Layer

Writing-specific skills, context recipes, tools, permissions, output contracts,
and evaluation loops.

### Agent Harness

Model interaction, streaming, tool-call execution, turn loops, retries,
compaction, provider authentication, and low-level session mechanics.

### Models And External Systems

Model providers, MCP servers, document services, research sources, publishing
systems, and user-provided tools.

WritersBlock must own the desktop product, project substrate, and creative
workflow layer. Those layers contain the product's identity and accumulated
advantage.

An agent harness such as Pi is a promising implementation foundation because it
is lightweight, extensible, and embeddable. It can accelerate model access,
sessions, tools, skills, events, and execution. It should remain behind a
WritersBlock-owned runtime boundary.

Pi's sessions, filesystem conventions, and built-in tools must not become the
permanent product data model. WritersBlock projects, memories, revisions, and
skills should remain valid if the underlying harness or model provider changes.

The platform is mostly invisible to ordinary users but deliberately exposes
stable extension points for advanced users and ecosystem developers.

## 17. Control, Trust, And Privacy

The product should feel safe even when the platform is powerful and extensible.

Permission modes can exist internally and become visible when helpful:

- Ask: confirm meaningful changes before applying them.
- Auto: allow safe, scoped changes and routine actions.
- Broad autonomy: allow wider action inside an explicitly chosen project or
  task scope.

Read-only investigation should generally be low friction. Manuscript changes,
destructive actions, publishing, external writes, and broad project
restructuring should respect explicit scope and permissions.

Every skill, tool, Creative Pack, or connection should be able to declare:

- What it can read.
- What it can change.
- Whether it accesses the network.
- Which project data it receives.
- Whether it can operate automatically.
- Its source and author.
- Whether its instructions are inspectable.

The desktop application should translate these capabilities into plain
language. For example:

> This connection can read your manuscript and research notes. It cannot change
> project files or publish anything.

The system must preserve trust by showing:

- What changed.
- Why it changed.
- What context was used.
- Which skill, model, and connections participated.
- Which checks passed or failed.
- What remains uncertain.
- How to undo or revise the result.

Creative work should be private by default. Writers should control where their
work is stored, which providers receive it, and which integrations can access
it. Extensibility must not quietly broaden data access.

## 18. The Durable Advantage

The product's advantage is not access to a particular model, an initial system
prompt, or integration with a particular harness. Those can be reproduced or
replaced.

The accumulating advantage is:

- A project representation designed for creative work.
- High-quality writing tools and context recipes.
- Reliable onboarding of existing projects.
- The history of what the writer accepted, rejected, and rewrote.
- Editable project and user memory.
- Trustworthy revision and comparison workflows.
- Evaluations grounded in intended reader effect.
- A growing ecosystem of skills, connections, and Creative Packs.
- A desktop environment writers can inhabit for sustained work.

Over time, WritersBlock should become better at collaborating with this writer
on this project even as the underlying models change.

## 19. Vision Validation Scenarios

The vision is working when the following scenarios feel natural.

### Existing Project Onboarding

A writer imports a partial novel, outline, and character notes. WritersBlock
maps the material, explains its initial understanding, identifies uncertain
facts, asks for confirmation, and creates editable project memory without
altering the manuscript.

### Project Orientation

After several weeks away, the writer asks:

> Where did I leave off, and what decisions do I need to make before continuing?

WritersBlock summarizes recent progress, unresolved revision goals, active plot
threads, and the current scene without requiring the writer to find an old chat.

### Scene Revision

The writer asks:

> Make this scene more tense but keep the narrator restrained. Do not change the
> revelation at the end.

The system loads the scene, voice guidance, relevant character history, and the
protected plot beat. It revises the scene, evaluates the requested effect, and
presents a reviewable change.

### Continuity Review And Repair

The writer asks:

> Find anything in this chapter that violates what we established earlier, then
> show me how you would fix it.

The system checks prior scenes, notes, timeline, character facts, and world
rules. It cites evidence, distinguishes confirmed errors from ambiguity, and
proposes scoped fixes rather than silently rewriting the chapter.

### Proofreading With Voice Preservation

The writer asks:

> Proofread this chapter, but do not smooth out the narrator's fragments or make
> the dialogue more formal.

The system corrects genuine errors while preserving intentional style and
explains any uncertain changes.

### Taste Correction

The writer rejects a revision and says:

> I hated how quippy this became. That is wrong for this project.

WritersBlock helps identify the failed pattern, records a project-scoped
preference with the writer's approval, and avoids repeating it.

### Custom Skill

The writer provides a personal chapter-review checklist and asks WritersBlock
to turn it into a reusable skill. The system creates an inspectable workflow,
tests it against a chosen chapter, and lets the writer refine the results.

### External Connection

A fantasy writer connects a private lore database through MCP. WritersBlock can
consult it during continuity review within the granted read-only scope, shows
when the connection was used, and does not expose unrelated manuscript data.

### Multi-Surface Continuity

The writer moves from collaboration to editor to review mode, accepts part of a
revision, updates a character fact, and returns to conversation. Every surface
understands the same project state and history.

## 20. Product Principles

### The project is the source of continuity.

The agent should not depend on a single chat thread to understand the work.

### The writer is the creative authority.

The agent can investigate, propose, evaluate, and act, but it should optimize
for the writer's intent rather than a universal definition of quality.

### The writer's taste is the source of alignment.

Taste should be learned through explicit guidance and feedback while remaining
visible, scoped, and editable.

### Understand before changing.

The agent should gather relevant project context and identify protected intent
before performing consequential revisions.

### Iteration beats one-shot generation.

The system should make drafting, critique, revision, comparison, and selection
natural.

### Every surface shares one project.

Editor, collaboration, review, automation, and future APIs should operate on
the same substrate.

### Trust comes from legibility.

The writer should know what changed, why, what was consulted, and how to undo
it.

### Complete by default, programmable by choice.

Strong built-in skills and connections should serve ordinary writers. Open
extension points should serve workflows the product team cannot anticipate.

### Infrastructure is replaceable.

Models and harnesses will change. The Writing Project, creative workflows,
memory, and writer experience are the durable product.

## 21. What To Build Toward

Implementation should move toward five durable capabilities.

### Persistent Writing Projects

Create, import, map, edit, export, and resume projects with structured artifacts
and shared project state.

### Project-Aware Agent Work

Support Understand, Review, and Change workflows that gather context, use tools,
and return grounded, reviewable results.

### Revision, Memory, And Quality

Build controlled changes, alternatives, project and user memory, revision
provenance, and user-defined evaluation loops.

### Writer-Native Desktop Experience

Unify project navigation, focused writing, agent collaboration, and revision
review without exposing unnecessary infrastructure.

### Open Creative Platform

Ship meaningful default skills and connections, then support custom skills,
MCP servers, tools, models, automations, and Creative Packs through stable
extension boundaries.

The long-term product is not an AI that writes instead of the user. It is a
creative operating environment where the writer can understand, draft, revise,
review, and extend a living project with an agent that carries context and
improves through feedback.

The project is the source of continuity.

The writer is the source of intent and taste.

The agent carries context and performs the work.

The open platform removes the ceiling.
