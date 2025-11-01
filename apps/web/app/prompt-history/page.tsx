import { StorySparkHistory } from '@/components/story-spark-history';
import { WritingSessionHistory } from '@/components/writing-session-history';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

export default function PromptHistoryPage() {
  return (
    <div className="pb-12">
      <Tabs defaultValue="sparks" className="w-full">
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
