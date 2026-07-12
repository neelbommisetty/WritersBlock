import { describe, expect, it } from 'vitest';
import { createProjectId } from '@writers-block/writing-project-domain';

import {
  createDesktopOperationalRecorder,
  type DesktopOperationalEvent,
} from '../../../src/main/instrumentation/index.js';

function createHarness() {
  const events: unknown[] = [];
  let monotonicTime = 20;
  const recorder = createDesktopOperationalRecorder({
    getAppVersion: () => '0.1.0',
    now: () => {
      const current = monotonicTime;
      monotonicTime += 7;
      return current;
    },
    occurredAt: () => 1_750_000_000_000,
    sink: {
      write(event) {
        events.push(event);
        return true;
      },
    },
  });
  return { events, recorder };
}

describe('desktop operational recorder', () => {
  it('records one terminal startup success event with monotonic duration', () => {
    const { events, recorder } = createHarness();
    const attempt = recorder.beginStartup();

    attempt.succeeded();
    attempt.failed();

    expect(events).toEqual([
      {
        appVersion: '0.1.0',
        durationMs: 7,
        event: 'desktop.startup.succeeded',
        method: 'BOOT',
        occurredAt: 1_750_000_000_000,
        outcome: 'success',
        process: 'main',
        route: 'desktop:startup',
        schemaVersion: 1,
      },
    ] satisfies DesktopOperationalEvent[]);
  });

  it('records safe startup and health failure codes without accepting errors or metadata', () => {
    const { events, recorder } = createHarness();

    recorder.beginStartup().failed();
    recorder.beginHealth().failed('INTERNAL_ERROR');

    expect(events).toHaveLength(2);
    expect(events[0]).toMatchObject({
      errorCode: 'STARTUP_FAILED',
      event: 'desktop.startup.failed',
    });
    expect(events[1]).toMatchObject({
      errorCode: 'INTERNAL_ERROR',
      event: 'desktop.health.failed',
    });
  });

  it('records one terminal privacy-safe agent run outcome', () => {
    const { events, recorder } = createHarness();

    const succeeded = recorder.beginAgentRun();
    succeeded.succeeded();
    succeeded.failed('INTERNAL_ERROR');
    succeeded.cancelled();
    recorder.beginAgentRun().failed('PROVIDER_UNAVAILABLE');
    recorder.beginAgentRun().cancelled();

    expect(events).toEqual([
      {
        appVersion: '0.1.0',
        durationMs: 7,
        event: 'desktop.agent.run.succeeded',
        method: 'RUN',
        occurredAt: 1_750_000_000_000,
        outcome: 'success',
        process: 'main',
        route: 'agent:run',
        schemaVersion: 1,
      },
      {
        appVersion: '0.1.0',
        durationMs: 7,
        errorCode: 'PROVIDER_UNAVAILABLE',
        event: 'desktop.agent.run.failed',
        method: 'RUN',
        occurredAt: 1_750_000_000_000,
        outcome: 'failure',
        process: 'main',
        route: 'agent:run',
        schemaVersion: 1,
      },
      {
        appVersion: '0.1.0',
        durationMs: 7,
        event: 'desktop.agent.run.cancelled',
        method: 'RUN',
        occurredAt: 1_750_000_000_000,
        outcome: 'cancelled',
        process: 'main',
        route: 'agent:run',
        schemaVersion: 1,
      },
    ] satisfies DesktopOperationalEvent[]);
    expect(JSON.stringify(events)).not.toMatch(
      /"(?:projectId|provider|model|tokenCount|prompt|tool|content|message|path)":/iu,
    );
  });

  it('records only the bounded proposal action and error code', () => {
    const { events, recorder } = createHarness();
    recorder.beginProposalDecision('accept').succeeded();
    recorder.beginProposalDecision('reject').failed('STALE_PROPOSAL');

    expect(events).toEqual([
      expect.objectContaining({
        action: 'accept',
        event: 'desktop.proposal.decision.succeeded',
        route: 'proposal:decide',
      }),
      expect.objectContaining({
        action: 'reject',
        errorCode: 'STALE_PROPOSAL',
        event: 'desktop.proposal.decision.failed',
        route: 'proposal:decide',
      }),
    ]);
    expect(JSON.stringify(events)).not.toMatch(/proposalId|content|reason|path/);
  });

  it('records one bounded project success or failure with no path or prose fields', () => {
    const { events, recorder } = createHarness();
    const projectId = createProjectId();

    recorder.beginProject('create').succeeded(projectId);
    recorder.beginProject('open').failed('PROJECT_LOCKED');

    expect(events).toEqual([
      {
        appVersion: '0.1.0',
        durationMs: 7,
        event: 'desktop.project.create.succeeded',
        method: 'INVOKE',
        occurredAt: 1_750_000_000_000,
        operation: 'create',
        outcome: 'success',
        process: 'main',
        projectId,
        route: 'project:create',
        schemaVersion: 1,
      },
      {
        appVersion: '0.1.0',
        durationMs: 7,
        errorCode: 'PROJECT_LOCKED',
        event: 'desktop.project.open.failed',
        method: 'INVOKE',
        occurredAt: 1_750_000_000_000,
        operation: 'open',
        outcome: 'failure',
        process: 'main',
        route: 'project:open',
        schemaVersion: 1,
      },
    ] satisfies DesktopOperationalEvent[]);
  });

  it('records privacy-safe directory and import outcomes with bounded counts only', () => {
    const { events, recorder } = createHarness();
    const projectId = createProjectId();

    recorder.beginDirectorySelection('import-destination').succeeded(false);
    recorder.beginImportPreview().succeeded({ included: 2, issues: 1, supported: 3 });
    recorder.beginImportConfirm().succeeded(projectId, { included: 2, issues: 1, supported: 3 });
    recorder.beginImportCancel().failed('IMPORT_CONFLICT');

    expect(events).toEqual([
      expect.objectContaining({
        event: 'desktop.directory.selection.succeeded',
        purpose: 'import-destination',
        selected: false,
      }),
      expect.objectContaining({
        event: 'desktop.import.preview.succeeded',
        importType: 'directory',
        includedCount: 2,
        issueCount: 1,
        supportedCount: 3,
      }),
      expect.objectContaining({
        event: 'desktop.import.confirm.succeeded',
        projectId,
      }),
      expect.objectContaining({
        errorCode: 'IMPORT_CONFLICT',
        event: 'desktop.import.cancel.failed',
      }),
    ]);
    expect(JSON.stringify(events)).not.toMatch(/path|content|manuscript|requestId|grantId/iu);
  });

  it('records artifact list and read state without content or identity', () => {
    const { events, recorder } = createHarness();
    recorder.beginArtifactList().succeeded('ready', 3);
    recorder.beginArtifactRead().succeeded('too-large');
    recorder.beginArtifactRead().failed('INVALID_RESPONSE');

    expect(events).toEqual([
      expect.objectContaining({
        artifactCount: 3,
        event: 'desktop.artifact.list.succeeded',
        route: 'workspace:list-artifacts',
        state: 'ready',
      }),
      expect.objectContaining({
        event: 'desktop.artifact.read.succeeded',
        route: 'workspace:read-artifact',
        state: 'too-large',
      }),
      expect.objectContaining({
        errorCode: 'INVALID_RESPONSE',
        event: 'desktop.artifact.read.failed',
      }),
    ]);
    expect(JSON.stringify(events)).not.toMatch(/content|artifactId|projectId|versionId/iu);
  });

  it('records artifact save status or bounded failure without artifact identity', () => {
    const { events, recorder } = createHarness();
    recorder.beginArtifactSave().succeeded('unchanged');
    recorder.beginArtifactSave().failed('SAVE_CONFLICT');

    expect(events).toEqual([
      expect.objectContaining({
        event: 'desktop.artifact.save.succeeded',
        route: 'workspace:save-artifact',
        status: 'unchanged',
      }),
      expect.objectContaining({
        errorCode: 'SAVE_CONFLICT',
        event: 'desktop.artifact.save.failed',
      }),
    ]);
    expect(JSON.stringify(events)).not.toMatch(
      /content|artifactId|projectId|versionId|requestId|path/iu,
    );
  });

  it('contains sink, version, and clock adapter failures', () => {
    let clockCalls = 0;
    const recorder = createDesktopOperationalRecorder({
      getAppVersion() {
        throw new Error('private version adapter failure');
      },
      now() {
        clockCalls += 1;
        throw new Error('private clock failure');
      },
      sink: {
        write() {
          throw new Error('private sink failure');
        },
      },
    });

    expect(() => recorder.beginStartup().succeeded()).not.toThrow();
    expect(() => recorder.beginHealth().failed('INVALID_REQUEST')).not.toThrow();
    expect(clockCalls).toBeGreaterThan(0);
  });
});
