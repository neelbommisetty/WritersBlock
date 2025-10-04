declare module 'synonyms' {
  export type SynonymLookup = {
    adverb?: string[];
    adjective?: string[];
    noun?: string[];
    verb?: string[];
  };

  const synonyms: (term: string) => SynonymLookup | undefined;
  export default synonyms;
}
