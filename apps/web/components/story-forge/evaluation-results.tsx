'use client';

import { useMemo } from 'react';

import {
  AdherenceBreakdownSchema,
  NextStepSuggestionSchema,
  type AdherenceBreakdown,
  type NextStepSuggestion,
  type PillarStatus,
} from './evaluation-types';

import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { cn } from '@/lib/utils';

import type { WritingSessionEvaluationResponse } from '@writers-block/api/src/sessions/types';

const STATUS_LABELS: Record<PillarStatus, string> = {
  worksWell: 'Works well',
  partially: 'Partially there',
  missing: 'Needs attention',
};

const STATUS_CLASSES: Record<PillarStatus, string> = {
  worksWell: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400',
  partially: 'border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-400',
  missing: 'border-destructive/40 bg-destructive/10 text-destructive',
};

const parseBreakdown = (value: unknown): AdherenceBreakdown | null => {
  try {
    return AdherenceBreakdownSchema.parse(value);
  } catch {
    return null;
  }
};

const parseNextSteps = (value: unknown): readonly NextStepSuggestion[] => {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .map((item) => {
      try {
        return NextStepSuggestionSchema.parse(item);
      } catch {
        return null;
      }
    })
    .filter((item): item is NextStepSuggestion => item !== null);
};

const formatScore = (score: number) => score.toFixed(1);

export interface EvaluationResultsProps {
  readonly evaluation: WritingSessionEvaluationResponse | null;
  readonly includePromptAdherence: boolean;
  readonly isLoading?: boolean;
  readonly error?: string | null;
  readonly className?: string;
  readonly onSuggestionClick?: (suggestion: NextStepSuggestion) => void;
}

export const EvaluationResults = ({
  evaluation,
  includePromptAdherence,
  isLoading = false,
  error = null,
  className,
  onSuggestionClick,
}: EvaluationResultsProps) => {
  const breakdown = useMemo(
    () => (evaluation ? parseBreakdown(evaluation.breakdown) : null),
    [evaluation],
  );

  const nextSteps = useMemo(
    () => (evaluation ? parseNextSteps(evaluation.nextSteps) : []),
    [evaluation],
  );

  if (error) {
    return (
      <Card className={cn('border-destructive/40 bg-destructive/5', className)}>
        <CardHeader className="pb-4">
          <CardTitle className="text-base">Evaluation unavailable</CardTitle>
        </CardHeader>
        <CardContent className="pt-0 text-sm text-destructive">{error}</CardContent>
      </Card>
    );
  }

  if (isLoading) {
    return (
      <Card className={cn('overflow-hidden', className)}>
        <CardHeader className="space-y-2 pb-3">
          <div className="h-4 w-24 animate-pulse rounded-full bg-muted" />
          <div className="h-6 w-32 animate-pulse rounded-full bg-muted" />
        </CardHeader>
        <CardContent className="space-y-4 pt-0">
          <div className="h-20 animate-pulse rounded-lg bg-muted" />
          <div className="h-20 animate-pulse rounded-lg bg-muted" />
          <div className="h-12 animate-pulse rounded-lg bg-muted" />
        </CardContent>
      </Card>
    );
  }

  if (!evaluation) {
    return (
      <Card className={cn('bg-muted/20', className)}>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">No evaluation yet</CardTitle>
        </CardHeader>
        <CardContent className="pt-0 text-sm text-muted-foreground">
          Run an evaluation to see how your draft connects to the spark and get next-step guidance.
        </CardContent>
      </Card>
    );
  }

  const score =
    typeof evaluation.promptAdherenceScore === 'number' ? evaluation.promptAdherenceScore : null;
  const scoreBadgeClass =
    score !== null
      ? score >= 8
        ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/40'
        : score >= 5
          ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/40'
          : 'bg-destructive/10 text-destructive border border-destructive/40'
      : 'bg-muted text-muted-foreground border border-border/40';
  const scoreBadgeLabel = score !== null ? `${formatScore(score)}/10` : 'No score';

  return (
    <Card className={cn('space-y-5', className)}>
      <CardHeader className="flex flex-col gap-3 pb-0">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-1 min-w-0 flex-1">
            <CardTitle className="text-base">Evaluation results</CardTitle>
            <p className="text-sm text-muted-foreground">
              {includePromptAdherence
                ? 'See how well the draft reflects the spark and explore suggested next moves.'
                : 'Prompt adherence evaluation was skipped. Suggestions focus on next steps only.'}
            </p>
          </div>
          <Badge className={cn('text-sm font-semibold shrink-0', scoreBadgeClass)} variant="outline">
            {scoreBadgeLabel}
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-6 pt-0">
        {includePromptAdherence ? (
          <section className="space-y-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Prompt alignment
            </p>
            {breakdown ? (
              <div className="grid gap-3 sm:grid-cols-3">
                {(
                  [
                    ['Genre', breakdown.genre],
                    ['Plot point', breakdown.plotPoint],
                    ['World setting', breakdown.worldSetting],
                  ] as const
                ).map(([label, detail]) => (
                  <div
                    key={label}
                    className="rounded-lg border border-border/60 bg-muted/40 p-3 text-sm"
                  >
                    <div className="mb-2 flex items-center justify-between gap-3">
                      <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                        {label}
                      </span>
                      <Badge
                        className={cn(
                          'border text-[11px] font-semibold uppercase tracking-wide',
                          STATUS_CLASSES[detail.status],
                        )}
                        variant="outline"
                      >
                        {STATUS_LABELS[detail.status]}
                      </Badge>
                    </div>
                    <p className="text-sm text-foreground/90">{detail.rationale}</p>
                    {detail.tip ? (
                      <p className="mt-2 text-xs text-muted-foreground/80">{detail.tip}</p>
                    ) : null}
                  </div>
                ))}
              </div>
            ) : (
              <div className="rounded-lg border border-border/60 bg-muted/30 p-4 text-sm text-muted-foreground">
                Prompt adherence details were unavailable for this evaluation.
              </div>
            )}
          </section>
        ) : null}

        <section className="space-y-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Next steps
          </p>
          {nextSteps.length > 0 ? (
            <div className="space-y-3">
              {nextSteps.map((suggestion: NextStepSuggestion, index: number) => (
                <button
                  key={`${suggestion.bucket}-${index}`}
                  type="button"
                  className="w-full rounded-lg border border-border/60 bg-muted/30 p-3 text-left shadow-sm transition hover:border-primary/50 hover:bg-muted/40 focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2"
                  onClick={() => onSuggestionClick?.(suggestion)}
                >
                  <Badge variant="outline" className="mb-2">
                    {suggestion.bucket}
                  </Badge>
                  <p className="text-sm text-foreground/90">{suggestion.tip}</p>
                </button>
              ))}
            </div>
          ) : (
            <div className="rounded-lg border border-border/60 bg-muted/30 p-4 text-sm text-muted-foreground">
              No suggestions were generated for this draft. Try including more detail in your brain
              dump and run the evaluation again.
            </div>
          )}
        </section>
      </CardContent>
    </Card>
  );
};
