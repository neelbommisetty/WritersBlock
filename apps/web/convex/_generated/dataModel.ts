/* eslint-disable */
// Minimal data model definitions used for type-checking when Convex codegen
// cannot run inside the automated environment.

export type TableNames = 'promptStates' | 'promptHistory';

export type Id<TableName extends TableNames = TableNames> = string & {
  __tableName?: TableName;
};

export interface PromptStatesDocument {
  _id: Id<'promptStates'>;
  _creationTime: number;
  userId: string;
  selectedGenreId: string | null;
  selectedPlotPointId: string | null;
  selectedWorldSettingId: string | null;
  lastRequestGenreId: string | null;
  lastRequestPlotPointId: string | null;
  lastRequestWorldSettingId: string | null;
  lastResultId?: Id<'promptHistory'>;
  updatedAt: number;
}

export interface PromptHistoryDocument {
  _id: Id<'promptHistory'>;
  _creationTime: number;
  userId: string;
  requestGenreId: string;
  requestPlotPointId: string;
  requestWorldSettingId: string;
  responsePrompt: {
    title: string;
    prompt: string;
    hint: string | null;
  };
  responseGenre: {
    id: string;
    name: string;
    description: string | null;
  };
  responsePlotPoint: {
    id: string;
    plotPoint: string;
    premise: string | null;
    conflict: string;
    novelty: string;
  };
  responseWorldSetting: {
    id: string;
    name: string | null;
    description: string | null;
    scale: string;
    worldTime: string;
    worldType: string;
    novelty: string;
  };
  source: string;
}

export interface DataModel {
  promptStates: {
    document: PromptStatesDocument;
  };
  promptHistory: {
    document: PromptHistoryDocument;
  };
}
