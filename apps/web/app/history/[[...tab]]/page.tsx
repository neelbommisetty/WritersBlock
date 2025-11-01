'use client';

import { useParams, useRouter } from 'next/navigation';
import type { Route } from 'next';
import { use, useCallback, useMemo } from 'react';
import { StorySparkHistory } from '@/components/story-spark-history';
import { WritingSessionHistory } from '@/components/writing-session-history';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

type TabValue = 'sparks' | 'sessions';

const VALID_TABS: readonly TabValue[] = ['sparks', 'sessions'] as const;
const DEFAULT_TAB: TabValue = 'sparks';

type HistoryPageProps = {
  params: Promise<{ tab?: string[] }>;
};

export default function HistoryPage({ params }: HistoryPageProps) {
  const resolvedParams = use(params);
  const router = useRouter();

  const currentTab = useMemo(() => {
    const tabSegment = resolvedParams.tab?.[0];
    if (tabSegment && VALID_TABS.includes(tabSegment as TabValue)) {
      return tabSegment as TabValue;
    }
    return DEFAULT_TAB;
  }, [resolvedParams.tab]);

  const handleTabChange = useCallback(
    (value: string) => {
      const tabValue = value as TabValue;
      if (VALID_TABS.includes(tabValue)) {
        if (tabValue === DEFAULT_TAB) {
          router.push('/history' as Route, { scroll: false });
        } else {
          router.push(`/history/${tabValue}` as Route, { scroll: false });
        }
      }
    },
    [router],
  );

  return (
    <div className="pb-12">
      <Tabs value={currentTab} onValueChange={handleTabChange} className="w-full">
        <TabsList className="mb-6">
          <TabsTrigger value="sparks">Story Sparks</TabsTrigger>
          <TabsTrigger value="sessions">Writing Sessions</TabsTrigger>
        </TabsList>
        <TabsContent value="sparks">
          <StorySparkHistory />
        </TabsContent>
        <TabsContent value="sessions">
          <WritingSessionHistory />
        </TabsContent>
      </Tabs>
    </div>
  );
}

