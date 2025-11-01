import { StoryForgeWorkspace } from '@/components/story-forge-workspace';

type StoryForgePageProps = {
  params: Promise<{ segments?: string[] }>;
};

export default async function StoryForgePage({ params }: StoryForgePageProps) {
  const resolvedParams = await params;
  const segments = resolvedParams.segments ?? [];

  // Parse route structure:
  // [] -> standalone session
  // ['spark', historyId] -> session for spark
  // ['spark', historyId, sessionId] -> specific session for spark
  // ['session', sessionId] -> specific standalone session

  let historyId: string | undefined;
  let sessionId: string | undefined;

  if (segments.length === 0) {
    // /story-forge - standalone session
    historyId = undefined;
    sessionId = undefined;
  } else if (segments[0] === 'spark' && segments.length >= 2) {
    // /story-forge/spark/[historyId] or /story-forge/spark/[historyId]/[sessionId]
    historyId = segments[1];
    sessionId = segments.length >= 3 ? segments[2] : undefined;
  } else if (segments[0] === 'session' && segments.length >= 2) {
    // /story-forge/session/[sessionId]
    historyId = undefined;
    sessionId = segments[1];
  }

  return (
    <div className="pb-4 sm:pb-8 lg:pb-12">
      <StoryForgeWorkspace historyId={historyId} sessionId={sessionId} />
    </div>
  );
}

