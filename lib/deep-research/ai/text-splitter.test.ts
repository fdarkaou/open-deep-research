import { describe, expect, it } from 'vitest';

import { RecursiveCharacterTextSplitter } from './text-splitter';

describe('RecursiveCharacterTextSplitter', () => {
  it('splits text by hierarchical separators', () => {
    const splitter = new RecursiveCharacterTextSplitter({
      chunkSize: 50,
      chunkOverlap: 10,
    });
    expect(
      splitter.splitText(
        'Hello world, this is a test of the recursive text splitter.',
      ),
    ).toEqual([
      'Hello world',
      'this is a test of the recursive text splitter',
    ]);

    splitter.chunkSize = 100;
    expect(
      splitter.splitText(
        'Hello world, this is a test of the recursive text splitter. If I have a period, it should split along the period.',
      ),
    ).toEqual([
      'Hello world, this is a test of the recursive text splitter',
      'If I have a period, it should split along the period.',
    ]);

    splitter.chunkSize = 110;
    expect(
      splitter.splitText(
        'Hello world, this is a test of the recursive text splitter. If I have a period, it should split along the period.\nOr, if there is a new line, it should prioritize splitting on new lines instead.',
      ),
    ).toEqual([
      'Hello world, this is a test of the recursive text splitter',
      'If I have a period, it should split along the period.',
      'Or, if there is a new line, it should prioritize splitting on new lines instead.',
    ]);
  });

  it('handles empty strings', () => {
    const splitter = new RecursiveCharacterTextSplitter({
      chunkSize: 50,
      chunkOverlap: 10,
    });
    expect(splitter.splitText('')).toEqual([]);
  });

  it('throws when chunkOverlap is greater than or equal to chunkSize', () => {
    expect(
      () =>
        new RecursiveCharacterTextSplitter({
          chunkSize: 50,
          chunkOverlap: 50,
        }),
    ).toThrow('Cannot have chunkOverlap >= chunkSize');
  });
});
