/**
 * Keeps packages/structures-angular/README.md honest. Every ```ts block of the README must appear
 * here, verbatim (modulo whitespace): the component is rendered and clicked, the other snippets are
 * run and their commented results asserted. The last tests fail when a README block has no
 * counterpart in this file.
 */
/* eslint-disable @angular-eslint/component-selector -- the README uses the conventional `app-` prefix */
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  provideZonelessChangeDetection,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { LRUCache, Queue, Stack } from '@synapse-engineering/structures';
import { reactive } from './index';

// The Angular test builder bundles specs, so `import.meta.url` is not available: Nx runs the
// tests from the workspace root, a direct run from the package folder.
function read(relativePath: string): string {
  const candidates = [
    resolve(process.cwd(), 'packages/structures-angular', relativePath),
    resolve(process.cwd(), relativePath),
  ];
  const found = candidates.find((path) => existsSync(path));
  if (!found)
    throw new Error(`Cannot find ${relativePath} from ${process.cwd()}`);
  return readFileSync(found, 'utf8');
}

const readme = read('README.md');
const self = read('src/readme.spec.ts');

@Component({
  selector: 'app-undo-stack',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button type="button" (click)="record()">Record</button>
    <button type="button" (click)="undo()" [disabled]="actions.size() === 0">
      Undo
    </button>
    <p>{{ actions.size() }} action(s). Last: {{ top() ?? 'none' }}</p>
    <ul>
      @for (action of actions.items(); track action) {
        <li>{{ action }}</li>
      }
    </ul>
  `,
})
export class UndoStackComponent {
  // Created in an injection context: the subscription is released with the component.
  protected readonly actions = reactive(new Stack<string>());
  protected readonly top = this.actions.select((stack) => stack.peek());
  private counter = 0;

  protected record(): void {
    this.actions.structure.push(`action ${++this.counter}`);
  }

  protected undo(): void {
    this.actions.structure.pop();
  }
}

let logs: unknown[];

beforeEach(() => {
  TestBed.configureTestingModule({
    providers: [provideZonelessChangeDetection()],
  });
  logs = [];
  vi.spyOn(console, 'log').mockImplementation((value: unknown) => {
    logs.push(value);
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('README examples', () => {
  it('renders the OnPush component and follows the stack', async () => {
    const fixture = TestBed.createComponent(UndoStackComponent);
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;
    const [record, undo] = Array.from(root.querySelectorAll('button'));
    const text = () => root.querySelector('p')?.textContent;
    const items = () =>
      Array.from(root.querySelectorAll('li')).map((li) => li.textContent);

    expect(text()).toBe('0 action(s). Last: none');
    expect(undo?.disabled).toBe(true);

    record?.click();
    record?.click();
    await fixture.whenStable();
    expect(text()).toBe('2 action(s). Last: action 2');
    expect(items()).toEqual(['action 2', 'action 1']);
    expect(undo?.disabled).toBe(false);

    undo?.click();
    await fixture.whenStable();
    expect(text()).toBe('1 action(s). Last: action 1');
    expect(items()).toEqual(['action 1']);
  });

  it('releases the subscription with the component', () => {
    const fixture = TestBed.createComponent(UndoStackComponent);
    const component = fixture.componentInstance as unknown as {
      actions: ReturnType<typeof reactive<Stack<string>>>;
    };
    const stack = component.actions.structure;
    const version = component.actions.version();

    fixture.destroy();
    stack.push('late');

    expect(component.actions.version()).toBe(version);
  });

  it('select, version and equal', () => {
    const stack = reactive(new Stack<number>());
    const total = stack.select((s) =>
      s.toArray().reduce((sum, n) => sum + n, 0),
    );
    const evens = stack.select((s) => s.toArray().filter((n) => n % 2 === 0), {
      equal: (a, b) => a.length === b.length && a.every((n, i) => n === b[i]),
    });

    stack.structure.push(2);
    stack.structure.push(3);
    console.log(total()); // 5
    console.log(stack.version()); // 2
    console.log(evens()); // [2]
    stack.destroy(); // see "The destroy contract" below

    expect(logs).toEqual([5, 2, [2]]);
  });

  it('destroy contract', () => {
    // Outside an injection context: you own the cleanup.
    const jobs = reactive(new Queue<string>());
    jobs.structure.enqueue('first');
    console.log(jobs.size()); // 1
    jobs.destroy(); // unsubscribes; calling it twice is fine
    jobs.structure.enqueue('second');
    console.log(jobs.size()); // 1: the signals no longer follow the structure

    // Outside an injection context, but with a DestroyRef at hand: pass it.
    function createJobs(destroyRef: DestroyRef) {
      return reactive(new Queue<string>(), { destroyRef });
    }

    expect(logs).toEqual([1, 1]);
    expect(jobs.structure.size).toBe(2);
    jobs.destroy();

    const destroyRef = TestBed.inject(DestroyRef);
    const owned = createJobs(destroyRef);
    owned.structure.enqueue('a');
    expect(owned.size()).toBe(1);
    TestBed.resetTestingModule();
    owned.structure.enqueue('b');
    expect(owned.size()).toBe(1);
  });

  it('selectors only read: peek, not get, on an LRUCache', () => {
    const cache = reactive(new LRUCache<string, number>(100));
    cache.structure.set('answer', 42);
    cache.structure.set('other', 7);

    // peek() neither reorders nor notifies: safe inside a selector.
    const answer = cache.select((c) => c.peek('answer'));
    console.log(answer()); // 42

    // get('answer') would reorder the cache, notify, and throw NG0600 here.
    const unsafe = cache.select((c) => c.get('answer'));
    try {
      unsafe();
    } catch (error) {
      console.log(String(error).includes('NG0600')); // true
    }
    cache.destroy();

    expect(logs).toEqual([42, true]);
    // get() reordered the cache before its notification threw (mutations are never rolled
    // back), while the signals missed that change: version still counts the two set() calls.
    expect(cache.structure.toArray().map(([key]) => key)).toEqual([
      'answer',
      'other',
    ]);
    expect(cache.version()).toBe(2);
  });
});

describe('README sync', () => {
  // Whitespace and trailing commas are ignored: Prettier wraps README and spec code differently.
  const squash = (code: string): string =>
    code.replace(/\s+/g, '').replace(/,([)\]}])/g, '$1');
  const body = (block: string): string =>
    block.replace(/^import[\s\S]*?from\s+'[^']+';\n/gm, '');
  const blocks = (markdown: string): string[] =>
    [...markdown.matchAll(/```ts\n([\s\S]*?)```/g)].map(
      (match) => match[1] as string,
    );
  const importedNames = (code: string, from: string): string[] =>
    [
      ...code.matchAll(
        new RegExp(`import (?:type )?\\{([^}]*)\\} from '${from}'`, 'g'),
      ),
    ].flatMap((match) =>
      (match[1] as string)
        .split(',')
        .map((name) => name.replace(/^\s*type\s+/, '').trim())
        .filter(Boolean),
    );

  it('has a README with TypeScript examples to check', () => {
    expect(blocks(readme).length).toBeGreaterThanOrEqual(3);
  });

  it('has every README example in this file, verbatim', () => {
    const haystack = squash(self);
    const missing = blocks(readme)
      .map(body)
      .filter((code) => !haystack.includes(squash(code)));
    expect(missing).toEqual([]);
  });

  it('only imports names that this file also imports from the real sources', () => {
    const pairs = [
      ['@angular/core', '@angular/core'],
      ['@synapse-engineering/structures', '@synapse-engineering/structures'],
      ['@synapse-engineering/structures-angular', './index'],
    ] as const;
    const code = blocks(readme).join('\n');
    for (const [published, local] of pairs) {
      const known = new Set(importedNames(self, local));
      const unknown = importedNames(code, published).filter(
        (name) => !known.has(name),
      );
      expect(unknown).toEqual([]);
    }
  });
});
