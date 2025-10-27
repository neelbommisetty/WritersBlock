declare module 'synonyms' {
  export interface SynonymLookup {
    [partOfSpeech: string]: string[] | undefined;
  }

  const synonyms: (term: string) => SynonymLookup | undefined;
  export default synonyms;
}
