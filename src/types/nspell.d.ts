declare module 'nspell' {
  export interface NSpellInstance {
    correct(word: string): boolean;
    suggest(word: string): string[];
    spell(word: string): {
      correct: boolean;
      forbidden: boolean;
      warn: boolean;
    };
    add(word: string, model?: string): this;
    remove(word: string): this;
    wordCharacters(): string | undefined;
    personal(buf: string | Uint8Array): this;
    dictionary(buf: string | Uint8Array): this;
    data: Record<string, string[]>;
  }

  export interface NSpellDictionaryPair {
    aff: string | Uint8Array;
    dic?: string | Uint8Array;
  }

  export default function nspell(
    affOrDict: string | Uint8Array | NSpellDictionaryPair | NSpellDictionaryPair[],
    dic?: string | Uint8Array
  ): NSpellInstance;
}
