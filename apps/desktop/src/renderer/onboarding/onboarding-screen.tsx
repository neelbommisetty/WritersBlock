import {
  ArrowDown,
  ArrowUp,
  BookOpenText,
  Check,
  FileInput,
  FolderOpen,
  LoaderCircle,
  Plus,
  RotateCcw,
  ShieldCheck,
  TriangleAlert,
} from 'lucide-react';
import React, { type FormEvent, useMemo, useState } from 'react';

import { ImportCorrectionSchema, type ImportPreview } from '../../contracts/project-onboarding.js';
import { Alert, AlertDescription, AlertTitle } from '../components/ui/alert.js';
import { Badge } from '../components/ui/badge.js';
import { Button } from '../components/ui/button.js';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card.js';
import { Checkbox } from '../components/ui/checkbox.js';
import { Input } from '../components/ui/input.js';
import { Label } from '../components/ui/label.js';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../components/ui/select.js';
import { Textarea } from '../components/ui/textarea.js';
import type { OnboardingController } from '../state/onboarding-controller.js';
import type {
  ImportCorrection,
  OnboardingFailure,
  OnboardingState,
} from '../state/onboarding-state.js';

const ARTIFACT_TYPES = [
  ['manuscript', 'Manuscript'],
  ['outline', 'Outline'],
  ['character-notes', 'Character notes'],
  ['world-notes', 'World notes'],
  ['research', 'Research'],
  ['other', 'Other notes'],
] as const;

const UNCERTAINTY_COPY: Record<ImportPreview['items'][number]['uncertainties'][number], string> = {
  'ambiguous-type': 'Role needs review',
  'duplicate-content': 'Possible duplicate content',
  'duplicate-target-path': 'Target conflicts with another file',
  'empty-file': 'Empty file',
  'plain-text-conversion': 'Will be converted to Markdown',
};

const ISSUE_COPY: Record<ImportPreview['issues'][number]['code'], string> = {
  'duplicate-content': 'Some source files contain the same text.',
  'empty-file': 'Some source files are empty.',
  'empty-source': 'No supported writing files were found.',
  'file-inaccessible': 'Some source files could not be read.',
  'invalid-utf8': 'Some source files are not valid UTF-8 text.',
  'oversize-file': 'Some source files are too large for this import.',
  'portable-path-collision': 'Some filenames would resolve to the same project path.',
  'scan-limit-exceeded': 'This folder contains more files than one import can review.',
  'unsafe-entry': 'Some folder entries could not be inspected safely.',
  'unsupported-file': 'Some files are not Markdown or plain text.',
};

const FAILURE_COPY: Record<OnboardingFailure['code'], string> = {
  DESTINATION_EXISTS: 'That project folder already exists. Choose a different destination.',
  DIRECTORY_UNAVAILABLE: 'That folder is no longer available. Choose it again.',
  IMPORT_CANCELLED: 'The import was cancelled before it changed your source files.',
  IMPORT_CONFLICT: 'The import changed while it was being reviewed. Start a fresh preview.',
  IMPORT_PUBLISHED: 'The imported project was created. Open the published project to continue.',
  INTERNAL_ERROR: 'WritersBlock could not finish that step. Your source files were not changed.',
  INVALID_REQUEST: 'That step could not be completed. Choose the folder and try again.',
  INVALID_RESPONSE: 'The desktop returned an unexpected response. Try the step again.',
  PROJECT_CORRUPT: 'This project needs filesystem review before it can be opened.',
  PROJECT_INVALID: 'That folder is not a valid WritersBlock project.',
  PROJECT_LOCKED: 'That project is already in use. Close the other session and try again.',
  PROJECT_NEWER: 'This project was created by a newer version of WritersBlock.',
  SOURCE_INVALID: 'The import preview expired or changed. Start a fresh preview.',
  UNAUTHORIZED_SENDER: 'The desktop rejected this request. Restart WritersBlock and try again.',
};

function pendingLabel(state: OnboardingState): string | null {
  switch (state.pending?.kind) {
    case undefined:
      return null;
    case 'open-recent':
      return 'Looking for your recent project…';
    case 'select-create-directory':
    case 'select-import-destination':
    case 'select-import-source':
    case 'select-open-directory':
      return 'Waiting for folder selection…';
    case 'preview-import':
      return 'Reading the selected folder without changing it…';
    case 'create-project':
      return 'Creating your local project…';
    case 'open-project':
      return 'Opening your project…';
    case 'confirm-import':
      return 'Creating a separate WritersBlock project…';
    case 'cancel-import':
      return 'Stopping the import…';
  }
}

function Landing({
  controller,
  disabled,
}: {
  readonly controller: OnboardingController;
  readonly disabled: boolean;
}) {
  return (
    <div className="onboarding-landing">
      <div className="onboarding-intro">
        <p className="onboarding-intro__kicker">Begin with what you have</p>
        <h3>Bring a writing project to the desk.</h3>
        <p>
          Start empty, return to a WritersBlock project, or make a separate working copy of Markdown
          and text files. Imports never rewrite the source folder.
        </p>
      </div>
      <div className="onboarding-actions" aria-label="Project onboarding choices">
        <ActionCard
          icon={<Plus aria-hidden="true" />}
          title="Create a project"
          copy="Choose an empty folder and give the project a name."
          disabled={disabled}
          onClick={() => void controller.selectCreateDirectory()}
        />
        <ActionCard
          icon={<FolderOpen aria-hidden="true" />}
          title="Open a project"
          copy="Return to an existing WritersBlock project folder."
          disabled={disabled}
          onClick={() => void controller.openProject()}
        />
        <ActionCard
          icon={<FileInput aria-hidden="true" />}
          title="Import writing"
          copy="Review a folder of Markdown or text before creating a copy."
          disabled={disabled}
          onClick={() => void controller.beginImport()}
        />
      </div>
      <p className="onboarding-local-note">
        <ShieldCheck aria-hidden="true" /> Local-first. One project at a time.
      </p>
    </div>
  );
}

function ActionCard({
  copy,
  disabled,
  icon,
  onClick,
  title,
}: {
  readonly copy: string;
  readonly disabled: boolean;
  readonly icon: React.ReactNode;
  readonly onClick: () => void;
  readonly title: string;
}) {
  return (
    <button className="onboarding-action-card" disabled={disabled} onClick={onClick} type="button">
      <span className="onboarding-action-card__icon">{icon}</span>
      <strong>{title}</strong>
      <span>{copy}</span>
      <span className="onboarding-action-card__arrow" aria-hidden="true">
        →
      </span>
    </button>
  );
}

function CreateProjectForm({
  controller,
  directoryName,
  pending,
}: {
  readonly controller: OnboardingController;
  readonly directoryName: string;
  readonly pending: boolean;
}) {
  const [name, setName] = useState(directoryName);
  const [description, setDescription] = useState('');

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const boundedName = name.trim();
    if (boundedName.length === 0) return;
    void controller.createProject({
      description: description.trim() || null,
      name: boundedName,
    });
  }

  return (
    <Card className="onboarding-form-card">
      <CardHeader>
        <p className="onboarding-step">New local project</p>
        <CardTitle>Set the title on the folder you chose.</CardTitle>
        <p className="onboarding-folder">Folder: {directoryName}</p>
      </CardHeader>
      <CardContent>
        <form className="onboarding-form" onSubmit={submit}>
          <div className="onboarding-field">
            <Label htmlFor="create-project-name">Project name</Label>
            <Input
              autoFocus
              disabled={pending}
              id="create-project-name"
              maxLength={240}
              onChange={(event) => setName(event.currentTarget.value)}
              required
              value={name}
            />
          </div>
          <div className="onboarding-field">
            <Label htmlFor="create-project-description">Description (optional)</Label>
            <Textarea
              disabled={pending}
              id="create-project-description"
              maxLength={4000}
              onChange={(event) => setDescription(event.currentTarget.value)}
              placeholder="A brief note about this manuscript"
              value={description}
            />
          </div>
          <div className="onboarding-form__actions">
            <Button disabled={pending || name.trim().length === 0} type="submit">
              Create project
            </Button>
            <Button
              disabled={pending}
              onClick={() => controller.dismissFlow()}
              type="button"
              variant="ghost"
            >
              Back
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

function ImportReview({
  controller,
  state,
}: {
  readonly controller: OnboardingController;
  readonly state: OnboardingState;
}) {
  if (state.flow.kind !== 'import-review') return null;
  const { corrections, destination, preview } = state.flow;
  const [projectName, setProjectName] = useState(preview.source.displayName);
  const [projectDescription, setProjectDescription] = useState('');
  const [destinationName, setDestinationName] = useState(
    `${preview.source.displayName}-writersblock`,
  );
  const previewById = useMemo(
    () => new Map(preview.items.map((item) => [item.id, item])),
    [preview.items],
  );
  const pending = state.pending !== null;
  const included = corrections.filter((item) => item.included);
  const duplicateTargets = new Set(
    included
      .map((item) => item.targetRelativePath)
      .filter((path, index, paths) => paths.indexOf(path) !== index),
  );
  const hasBlockingUncertainty = preview.items.some(
    (item) =>
      corrections.find((correction) => correction.id === item.id)?.included === true &&
      item.uncertainties.includes('duplicate-target-path'),
  );
  const blocked = included.length === 0 || duplicateTargets.size > 0 || hasBlockingUncertainty;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (blocked || projectName.trim().length === 0 || destinationName.trim().length === 0) return;
    void controller.confirmImport({
      destinationName: destinationName.trim(),
      projectDescription: projectDescription.trim() || null,
      projectName: projectName.trim(),
    });
  }

  return (
    <div className="import-review">
      <div className="import-review__heading">
        <div>
          <p className="onboarding-step">Import review</p>
          <h3>Shape the copy before it becomes a project.</h3>
          <p>
            Source: <strong>{preview.source.displayName}</strong>. Nothing below changes the source
            folder.
          </p>
        </div>
        <Badge variant="outline">
          {included.length} of {preview.counts.supported} included
        </Badge>
      </div>

      {preview.issues.length === 0 ? null : (
        <Alert className="import-review__issues">
          <TriangleAlert aria-hidden="true" />
          <AlertTitle>Some source files need attention</AlertTitle>
          <AlertDescription>
            <ul>
              {preview.issues.map((issue, index) => (
                <li key={`${issue.code}-${index}`}>{ISSUE_COPY[issue.code]}</li>
              ))}
            </ul>
          </AlertDescription>
        </Alert>
      )}

      <ol className="import-list" aria-label="Files proposed for import">
        {corrections.map((correction, index) => {
          const previewItem = previewById.get(correction.id);
          if (previewItem === undefined) return null;
          return (
            <ImportRow
              controller={controller}
              correction={correction}
              duplicateTarget={duplicateTargets.has(correction.targetRelativePath)}
              index={index}
              key={correction.id}
              pending={pending}
              previewItem={previewItem}
              total={corrections.length}
            />
          );
        })}
      </ol>

      <form className="import-confirm" onSubmit={submit}>
        <div className="import-confirm__fields">
          <div className="onboarding-field">
            <Label htmlFor="import-project-name">Project name</Label>
            <Input
              disabled={pending}
              id="import-project-name"
              maxLength={240}
              onChange={(event) => setProjectName(event.currentTarget.value)}
              required
              value={projectName}
            />
          </div>
          <div className="onboarding-field">
            <Label htmlFor="import-destination-name">New folder name</Label>
            <Input
              disabled={pending}
              id="import-destination-name"
              maxLength={255}
              onChange={(event) => setDestinationName(event.currentTarget.value)}
              required
              value={destinationName}
            />
          </div>
          <div className="onboarding-field onboarding-field--wide">
            <Label htmlFor="import-description">Description (optional)</Label>
            <Textarea
              disabled={pending}
              id="import-description"
              maxLength={4000}
              onChange={(event) => setProjectDescription(event.currentTarget.value)}
              value={projectDescription}
            />
          </div>
        </div>

        <div className="import-destination">
          <div>
            <span>Destination parent</span>
            <strong>{destination?.displayName ?? 'Choose when you confirm'}</strong>
          </div>
          <Button
            disabled={pending}
            onClick={() => void controller.selectImportDestination()}
            type="button"
            variant="outline"
          >
            {destination === null ? 'Choose destination' : 'Change destination'}
          </Button>
        </div>

        {blocked ? (
          <p className="import-blocked" role="status">
            <TriangleAlert aria-hidden="true" /> Resolve conflicting targets and include at least
            one file before confirming.
          </p>
        ) : null}

        <div className="onboarding-form__actions">
          <Button
            disabled={
              pending ||
              blocked ||
              projectName.trim().length === 0 ||
              destinationName.trim().length === 0
            }
            type="submit"
          >
            Create project copy
          </Button>
          {state.pending?.kind === 'confirm-import' || state.pending?.kind === 'cancel-import' ? (
            <Button
              disabled={state.pending.kind === 'cancel-import'}
              onClick={() => void controller.cancelImport()}
              type="button"
              variant="outline"
            >
              Cancel import
            </Button>
          ) : (
            <Button
              disabled={pending}
              onClick={() => controller.dismissFlow()}
              type="button"
              variant="ghost"
            >
              Back
            </Button>
          )}
        </div>
      </form>
    </div>
  );
}

function ImportRow({
  controller,
  correction,
  duplicateTarget,
  index,
  pending,
  previewItem,
  total,
}: {
  readonly controller: OnboardingController;
  readonly correction: ImportCorrection;
  readonly duplicateTarget: boolean;
  readonly index: number;
  readonly pending: boolean;
  readonly previewItem: ImportPreview['items'][number];
  readonly total: number;
}) {
  const [title, setTitle] = useState(correction.title);
  const [target, setTarget] = useState(correction.targetRelativePath);
  const inputKey = correction.id;

  function commitTitle() {
    if (title.trim().length === 0) {
      setTitle(correction.title);
      return;
    }
    controller.updateImportItem(correction.id, { title: title.trim() });
  }

  function commitTarget() {
    const candidate = ImportCorrectionSchema.safeParse({
      ...correction,
      targetRelativePath: target.trim(),
    });
    if (!candidate.success) {
      setTarget(correction.targetRelativePath);
      return;
    }
    controller.updateImportItem(correction.id, {
      targetRelativePath: candidate.data.targetRelativePath,
    });
  }

  return (
    <li className="import-row" data-included={correction.included}>
      <div className="import-row__identity">
        <Checkbox
          aria-label={`Include ${previewItem.sourceLabel}`}
          checked={correction.included}
          disabled={pending}
          id={`include-${inputKey}`}
          onCheckedChange={(checked) =>
            controller.updateImportItem(correction.id, { included: checked === true })
          }
        />
        <div>
          <Label htmlFor={`include-${inputKey}`}>{previewItem.sourceLabel}</Label>
          <span>{previewItem.sourceKind === 'markdown' ? 'Markdown' : 'Plain text'}</span>
        </div>
        <div className="import-row__order" aria-label="Import order">
          <Button
            aria-label={`Move ${previewItem.sourceLabel} earlier`}
            disabled={pending || index === 0}
            onClick={() => controller.moveImportItem(correction.id, index - 1)}
            size="icon-xs"
            type="button"
            variant="ghost"
          >
            <ArrowUp />
          </Button>
          <Button
            aria-label={`Move ${previewItem.sourceLabel} later`}
            disabled={pending || index === total - 1}
            onClick={() => controller.moveImportItem(correction.id, index + 1)}
            size="icon-xs"
            type="button"
            variant="ghost"
          >
            <ArrowDown />
          </Button>
        </div>
      </div>
      <div className="import-row__fields">
        <div className="onboarding-field">
          <Label htmlFor={`role-${inputKey}`}>Artifact role</Label>
          <Select
            disabled={pending || !correction.included}
            onValueChange={(artifactType: ImportCorrection['artifactType']) =>
              controller.updateImportItem(correction.id, { artifactType })
            }
            value={correction.artifactType}
          >
            <SelectTrigger id={`role-${inputKey}`}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {ARTIFACT_TYPES.map(([value, label]) => (
                <SelectItem key={value} value={value}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="onboarding-field">
          <Label htmlFor={`title-${inputKey}`}>Title</Label>
          <Input
            disabled={pending || !correction.included}
            id={`title-${inputKey}`}
            maxLength={240}
            onBlur={commitTitle}
            onChange={(event) => setTitle(event.currentTarget.value)}
            value={title}
          />
        </div>
        <div className="onboarding-field">
          <Label htmlFor={`target-${inputKey}`}>Project target</Label>
          <Input
            aria-invalid={duplicateTarget || undefined}
            disabled={pending || !correction.included}
            id={`target-${inputKey}`}
            onBlur={commitTarget}
            onChange={(event) => setTarget(event.currentTarget.value)}
            value={target}
          />
        </div>
      </div>
      {previewItem.uncertainties.length === 0 && !duplicateTarget ? (
        <p className="import-row__clear">
          <Check aria-hidden="true" /> Ready to copy
        </p>
      ) : (
        <ul className="import-row__uncertainties" aria-label="Import notices">
          {previewItem.uncertainties.map((uncertainty) => (
            <li key={uncertainty}>{UNCERTAINTY_COPY[uncertainty]}</li>
          ))}
          {duplicateTarget && !previewItem.uncertainties.includes('duplicate-target-path') ? (
            <li>Target conflicts with another included file</li>
          ) : null}
        </ul>
      )}
    </li>
  );
}

function ActiveProject({ state }: { readonly state: OnboardingState }) {
  const project = state.activeProject;
  if (project === null) return null;
  return (
    <div className="active-project">
      <div className="active-project__mark" aria-hidden="true">
        <BookOpenText />
      </div>
      <div>
        <p className="onboarding-step">Project open</p>
        <h3>{project.name}</h3>
        <p>{project.description ?? 'This project is ready for its first writing artifact.'}</p>
      </div>
      <dl className="active-project__facts">
        <div>
          <dt>Artifacts</dt>
          <dd>{project.artifactCount}</dd>
        </div>
        <div>
          <dt>Project state</dt>
          <dd>{project.reconciliationStatus === 'clean' ? 'Ready' : 'Needs review'}</dd>
        </div>
        <div>
          <dt>Startup</dt>
          <dd>{project.startupStatus === 'restored' ? 'Restored safely' : 'Normal'}</dd>
        </div>
      </dl>
      <p className="active-project__next">
        {project.artifactCount > 0
          ? 'Artifact navigation arrives in the next writing slice; no file is invented or selected here.'
          : 'Create or import an artifact in the next writing slice.'}
      </p>
    </div>
  );
}

function FailureNotice({
  controller,
  state,
}: {
  readonly controller: OnboardingController;
  readonly state: OnboardingState;
}) {
  if (state.failure === null) return null;

  const recover = () => {
    const action = state.failure?.recoveryAction;
    if (action === 'open-published-project') {
      controller.dismissFlow();
      void controller.openProject();
      return;
    }
    if (state.flow.kind === 'import-review' || state.flow.kind === 'import-source') {
      controller.dismissFlow();
      void controller.beginImport();
      return;
    }
    if (state.flow.kind === 'create') {
      void controller.selectCreateDirectory();
      return;
    }
    if (state.flow.kind === 'open') {
      void controller.openProject();
      return;
    }
    controller.dismissFailure();
  };

  const actionLabel =
    state.failure.recoveryAction === 'update-app'
      ? 'Dismiss'
      : state.failure.recoveryAction === 'review-files'
        ? 'Choose files again'
        : state.failure.recoveryAction === 'open-published-project'
          ? 'Open project'
          : 'Try again';

  return (
    <Alert className="onboarding-failure" variant="destructive">
      <TriangleAlert aria-hidden="true" />
      <AlertTitle>That step did not finish</AlertTitle>
      <AlertDescription>
        <p>{FAILURE_COPY[state.failure.code]}</p>
        <Button onClick={recover} size="sm" type="button" variant="outline">
          <RotateCcw aria-hidden="true" /> {actionLabel}
        </Button>
      </AlertDescription>
    </Alert>
  );
}

export interface OnboardingScreenProps {
  readonly controller: OnboardingController;
  readonly state: OnboardingState;
}

export function OnboardingScreen({ controller, state }: OnboardingScreenProps) {
  const pending = pendingLabel(state);
  if (state.activeProject !== null) return <ActiveProject state={state} />;

  return (
    <div className="onboarding-screen">
      <FailureNotice controller={controller} state={state} />
      {pending === null ? null : (
        <p className="onboarding-pending" role="status">
          <LoaderCircle aria-hidden="true" /> {pending}
        </p>
      )}
      {state.flow.kind === 'landing' ? (
        <Landing controller={controller} disabled={state.pending !== null} />
      ) : null}
      {state.flow.kind === 'create' && state.flow.directory !== null ? (
        <CreateProjectForm
          controller={controller}
          directoryName={state.flow.directory.displayName}
          pending={state.pending !== null}
        />
      ) : null}
      {state.flow.kind === 'create' && state.flow.directory === null && state.pending === null ? (
        <div className="onboarding-return">
          <p>No folder was selected.</p>
          <Button onClick={() => void controller.selectCreateDirectory()} type="button">
            Choose an empty folder
          </Button>
          <Button onClick={() => controller.dismissFlow()} type="button" variant="ghost">
            Back
          </Button>
        </div>
      ) : null}
      {state.flow.kind === 'open' && state.pending === null ? (
        <div className="onboarding-return">
          <p>No project folder was opened.</p>
          <Button onClick={() => void controller.openProject()} type="button">
            Choose a project folder
          </Button>
          <Button onClick={() => controller.dismissFlow()} type="button" variant="ghost">
            Back
          </Button>
        </div>
      ) : null}
      {state.flow.kind === 'import-source' && state.pending === null ? (
        <div className="onboarding-return">
          <p>No import source was selected.</p>
          <Button onClick={() => void controller.beginImport()} type="button">
            Choose source folder
          </Button>
          <Button onClick={() => controller.dismissFlow()} type="button" variant="ghost">
            Back
          </Button>
        </div>
      ) : null}
      {state.flow.kind === 'import-review' ? (
        <ImportReview controller={controller} state={state} />
      ) : null}
    </div>
  );
}
