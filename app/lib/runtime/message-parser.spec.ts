import { describe, expect, it, vi } from 'vitest';
import { StreamingMessageParser, type ActionCallback, type ArtifactCallback } from './message-parser';

interface ExpectedResult {
  output: string;
  callbacks?: {
    onArtifactOpen?: number;
    onArtifactClose?: number;
    onActionOpen?: number;
    onActionClose?: number;
  };
}

describe('StreamingMessageParser', () => {
  it('should pass through normal text', () => {
    const parser = new StreamingMessageParser();
    expect(parser.parse('test_id', 'Hello, world!')).toBe('Hello, world!');
  });

  it('should allow normal HTML tags', () => {
    const parser = new StreamingMessageParser();
    expect(parser.parse('test_id', 'Hello <strong>world</strong>!')).toBe('Hello <strong>world</strong>!');
  });

  describe('no artifacts', () => {
    it.each<[string | string[], ExpectedResult | string]>([
      ['Foo bar', 'Foo bar'],
      ['Foo bar <', 'Foo bar '],
      ['Foo bar <p', 'Foo bar <p'],
      [['Foo bar <', 's', 'p', 'an>some text</span>'], 'Foo bar <span>some text</span>'],
    ])('should correctly parse chunks and strip out Hera artifacts (%#)', (input, expected) => {
      runTest(input, expected);
    });
  });

  describe('invalid or incomplete artifacts', () => {
    it.each<[string | string[], ExpectedResult | string]>([
      ['Foo bar <b', 'Foo bar '],
      ['Foo bar <ba', 'Foo bar <ba'],
      ['Foo bar <bol', 'Foo bar '],
      ['Foo bar <hera', 'Foo bar '],
      ['Foo bar <heraa', 'Foo bar <heraa'],
      ['Foo bar <heraA', 'Foo bar '],
      ['Foo bar <heraArtifacs></heraArtifact>', 'Foo bar <heraArtifacs></heraArtifact>'],
      ['Before <oltArtfiact>foo</heraArtifact> After', 'Before <oltArtfiact>foo</heraArtifact> After'],
      ['Before <heraArtifactt>foo</heraArtifact> After', 'Before <heraArtifactt>foo</heraArtifact> After'],
    ])('should correctly parse chunks and strip out Hera artifacts (%#)', (input, expected) => {
      runTest(input, expected);
    });
  });

  describe('valid artifacts without actions', () => {
    it.each<[string | string[], ExpectedResult | string]>([
      [
        'Some text before <heraArtifact title="Some title" id="artifact_1">foo bar</heraArtifact> Some more text',
        {
          output: 'Some text before  Some more text',
          callbacks: { onArtifactOpen: 1, onArtifactClose: 1, onActionOpen: 0, onActionClose: 0 },
        },
      ],
      [
        ['Some text before <heraArti', 'fact', ' title="Some title" id="artifact_1">foo</heraArtifact> Some more text'],
        {
          output: 'Some text before  Some more text',
          callbacks: { onArtifactOpen: 1, onArtifactClose: 1, onActionOpen: 0, onActionClose: 0 },
        },
      ],
      [
        [
          'Some text before <heraArti',
          'fac',
          't title="Some title" id="artifact_1"',
          ' ',
          '>',
          'foo</heraArtifact> Some more text',
        ],
        {
          output: 'Some text before  Some more text',
          callbacks: { onArtifactOpen: 1, onArtifactClose: 1, onActionOpen: 0, onActionClose: 0 },
        },
      ],
      [
        [
          'Some text before <heraArti',
          'fact',
          ' title="Some title" id="artifact_1"',
          ' >fo',
          'o</heraArtifact> Some more text',
        ],
        {
          output: 'Some text before  Some more text',
          callbacks: { onArtifactOpen: 1, onArtifactClose: 1, onActionOpen: 0, onActionClose: 0 },
        },
      ],
      [
        [
          'Some text before <heraArti',
          'fact tit',
          'le="Some ',
          'title" id="artifact_1">fo',
          'o',
          '<',
          '/heraArtifact> Some more text',
        ],
        {
          output: 'Some text before  Some more text',
          callbacks: { onArtifactOpen: 1, onArtifactClose: 1, onActionOpen: 0, onActionClose: 0 },
        },
      ],
      [
        [
          'Some text before <heraArti',
          'fact title="Some title" id="artif',
          'act_1">fo',
          'o<',
          '/heraArtifact> Some more text',
        ],
        {
          output: 'Some text before  Some more text',
          callbacks: { onArtifactOpen: 1, onArtifactClose: 1, onActionOpen: 0, onActionClose: 0 },
        },
      ],
      [
        'Before <heraArtifact title="Some title" id="artifact_1">foo</heraArtifact> After',
        {
          output: 'Before  After',
          callbacks: { onArtifactOpen: 1, onArtifactClose: 1, onActionOpen: 0, onActionClose: 0 },
        },
      ],
    ])('should correctly parse chunks and strip out Hera artifacts (%#)', (input, expected) => {
      runTest(input, expected);
    });
  });

  describe('valid artifacts with actions', () => {
    it.each<[string | string[], ExpectedResult | string]>([
      [
        'Before <heraArtifact title="Some title" id="artifact_1"><heraAction type="shell">npm install</heraAction></heraArtifact> After',
        {
          output: 'Before  After',
          callbacks: { onArtifactOpen: 1, onArtifactClose: 1, onActionOpen: 1, onActionClose: 1 },
        },
      ],
      [
        'Before <heraArtifact title="Some title" id="artifact_1"><heraAction type="shell">npm install</heraAction><heraAction type="file" filePath="index.js">some content</heraAction></heraArtifact> After',
        {
          output: 'Before  After',
          callbacks: { onArtifactOpen: 1, onArtifactClose: 1, onActionOpen: 2, onActionClose: 2 },
        },
      ],
    ])('should correctly parse chunks and strip out Hera artifacts (%#)', (input, expected) => {
      runTest(input, expected);
    });
  });
});

function runTest(input: string | string[], outputOrExpectedResult: string | ExpectedResult) {
  let expected: ExpectedResult;

  if (typeof outputOrExpectedResult === 'string') {
    expected = { output: outputOrExpectedResult };
  } else {
    expected = outputOrExpectedResult;
  }

  const callbacks = {
    onArtifactOpen: vi.fn<ArtifactCallback>((data) => {
      expect(data).toMatchSnapshot('onArtifactOpen');
    }),
    onArtifactClose: vi.fn<ArtifactCallback>((data) => {
      expect(data).toMatchSnapshot('onArtifactClose');
    }),
    onActionOpen: vi.fn<ActionCallback>((data) => {
      expect(data).toMatchSnapshot('onActionOpen');
    }),
    onActionClose: vi.fn<ActionCallback>((data) => {
      expect(data).toMatchSnapshot('onActionClose');
    }),
  };

  const parser = new StreamingMessageParser({
    artifactElement: () => '',
    callbacks,
  });

  let message = '';

  let result = '';

  const chunks = Array.isArray(input) ? input : input.split('');

  for (const chunk of chunks) {
    message += chunk;

    result += parser.parse('message_1', message);
  }

  for (const name in expected.callbacks) {
    const callbackName = name;

    expect(callbacks[callbackName as keyof typeof callbacks]).toHaveBeenCalledTimes(
      expected.callbacks[callbackName as keyof typeof expected.callbacks] ?? 0,
    );
  }

  expect(result).toEqual(expected.output);
}

describe('StreamingMessageParser Hera extensions', () => {
  it('parses legacy bolt tags when streamed character by character', () => {
    const seen: string[] = [];
    const parser = new StreamingMessageParser({
      artifactElement: () => '',
      callbacks: {
        onArtifactOpen: () => seen.push('artifactOpen'),
        onArtifactClose: () => seen.push('artifactClose'),
        onActionOpen: (data) => seen.push(`actionOpen:${data.action.type}`),
        onActionClose: (data) => seen.push(`actionClose:${data.action.type}`),
      },
    });
    const input =
      'Before <boltArtifact title="Legacy" id="a1"><boltAction type="file" filePath="index.js">console.log(1)</boltAction></boltArtifact> After';
    let message = '';
    let output = '';

    for (const char of input) {
      message += char;
      output += parser.parse('m1', message);
    }

    expect(output).toBe('Before  After');
    expect(seen).toEqual(['artifactOpen', 'actionOpen:file', 'actionClose:file', 'artifactClose']);
  });

  it('parses delete, read and search actions with their attributes', () => {
    const actions: Array<{ id: string; action: Record<string, unknown> }> = [];
    const parser = new StreamingMessageParser({
      artifactElement: () => '',
      callbacks: {
        onActionOpen: (data) =>
          actions.push({ id: data.actionId, action: data.action as unknown as Record<string, unknown> }),
        onActionClose: (data) =>
          actions.push({ id: data.actionId, action: data.action as unknown as Record<string, unknown> }),
      },
    });
    const input = [
      '<heraArtifact title="Tools" id="a1">',
      '<heraAction type="delete" filePath="old.txt"></heraAction>',
      '<heraAction type="read" filePath="src/app.tsx"></heraAction>',
      '<heraAction type="search" query="TODO"></heraAction>',
      '<heraAction type="shell">npm run build</heraAction>',
      '</heraArtifact>',
    ].join('');

    expect(parser.parse('m1', input)).toBe('');

    expect(actions.filter((entry) => entry.action.type !== 'shell' || entry.id === '3')).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ action: expect.objectContaining({ type: 'delete', filePath: 'old.txt' }) }),
        expect.objectContaining({ action: expect.objectContaining({ type: 'read', filePath: 'src/app.tsx' }) }),
        expect.objectContaining({ action: expect.objectContaining({ type: 'search', query: 'TODO', content: '' }) }),
        expect.objectContaining({ action: expect.objectContaining({ type: 'shell', content: 'npm run build' }) }),
      ]),
    );
  });
});
