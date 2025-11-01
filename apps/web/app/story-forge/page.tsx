import { StoryForgeWorkspace } from '@/components/story-forge-workspace';

type StoryForgePageProps = {
  readonly searchParams?: Promise<{ historyId?: string; sessionId?: string }>;
};

export default async function StoryForgePage({ searchParams }: StoryForgePageProps) {
  const resolvedSearchParams = searchParams ? await searchParams : undefined;
  return (
    <div className="pb-12">
      <StoryForgeWorkspace
        historyId={resolvedSearchParams?.historyId}
        sessionId={resolvedSearchParams?.sessionId}
      />
    </div>
  );
}
