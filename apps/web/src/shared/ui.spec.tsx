import { Children, isValidElement, type ReactElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

import { Avatar, Badge, Button, Card, DataTable, Dialog, InlineFeedback, Input, Menu, Pagination, ProgressBar, SearchInput, Select, SkipLink, Spinner, Textarea, Toast, Toolbar, WizardDialog } from './ui';
import { ConfirmDialog } from './ConfirmDialog';
import { EmptyState, PageState, StatusBadge } from './ui';

function visitElements(node: ReactNode, visit: (element: ReactElement<Record<string, unknown>>) => void) {
  Children.forEach(node, (child) => {
    if (!isValidElement<Record<string, unknown>>(child)) return;
    visit(child);
    visitElements(child.props.children as ReactNode, visit);
  });
}

function findButtons(tree: ReactNode) {
  const buttons: ReactElement<Record<string, unknown>>[] = [];
  visitElements(tree, (element) => {
    if (element.type === 'button') buttons.push(element);
  });
  return buttons;
}

describe('shared UI state components', () => {
  it('renders a skip link targeting the main landmark', () => {
    const html = renderToStaticMarkup(<SkipLink label="Skip to content" />);

    expect(html).toContain('href="#main-content"');
    expect(html).toContain('Skip to content');
  });

  it('renders StatusBadge with neutral tone by default', () => {
    const html = renderToStaticMarkup(<StatusBadge>draft</StatusBadge>);

    expect(html).toContain('ui-status-badge--neutral');
    expect(html).toContain('draft');
  });

  it('renders PageState loading as an accessible busy status', () => {
    const html = renderToStaticMarkup(<PageState message="Loading courses" variant="loading" />);

    expect(html).toContain('role="status"');
    expect(html).toContain('aria-busy="true"');
    expect(html).toContain('Loading courses');
  });

  it('renders EmptyState through PageState info markup', () => {
    const html = renderToStaticMarkup(<EmptyState title="No items" message="Nothing to show yet" />);

    expect(html).toContain('role="status"');
    expect(html).toContain('No items');
    expect(html).toContain('Nothing to show yet');
  });
});

describe('shared feedback and interactive primitives', () => {
  it('uses the common live-region contract for inline and toast feedback', () => {
    expect(renderToStaticMarkup(<InlineFeedback tone="error">Save failed</InlineFeedback>)).toContain('role="alert"');
    const toast = renderToStaticMarkup(<Toast tone="success" title="Saved">Changes are live</Toast>);
    expect(toast).toContain('aria-live="polite"');
    expect(toast).toContain('ds-feedback--success');
  });

  it('connects labels, hints and errors for select and textarea fields', () => {
    const select = renderToStaticMarkup(<Select id="role" label="Role" error="Required"><option>Admin</option></Select>);
    expect(select).toContain('for="role"');
    expect(select).toContain('aria-invalid="true"');
    expect(select).toContain('aria-describedby="role-description"');
    const textarea = renderToStaticMarkup(<Textarea id="bio" label="Bio" hint="Keep it short" />);
    expect(textarea).toContain('aria-describedby="bio-description"');
  });

  it('renders an ARIA-labelled confirmation dialog', () => {
    const html = renderToStaticMarkup(<ConfirmDialog message="This cannot be undone" onCancel={vi.fn()} onConfirm={vi.fn()} open={false} title="Delete course" />);
    expect(html).toContain('<dialog');
    expect(html).toContain('aria-labelledby=');
    expect(html).toContain('aria-describedby=');
  });

  it('renders a generic Dialog shell with the ds-dialog class', () => {
    const html = renderToStaticMarkup(
      <Dialog labelledBy="dlg-title" onClose={vi.fn()} open={false}>
        <h2 id="dlg-title">Custom dialog</h2>
      </Dialog>,
    );
    expect(html).toContain('<dialog');
    expect(html).toContain('ds-dialog');
    expect(html).toContain('aria-labelledby="dlg-title"');
  });

  it('renders a WizardDialog with a numbered step tracker and Next/Cancel actions', () => {
    const steps = [
      { key: 'participants', label: 'Participants' },
      { key: 'checklist', label: 'Checklist' },
    ];
    const html = renderToStaticMarkup(
      <WizardDialog currentStep={0} onBack={vi.fn()} onClose={vi.fn()} onNext={vi.fn()} open={false} steps={steps} title="New session">
        <p>Step content</p>
      </WizardDialog>,
    );
    expect(html).toContain('<dialog');
    expect(html).toContain('ds-wizard-dialog');
    expect(html).toContain('aria-current="step"');
    expect(html).toContain('Participants');
    expect(html).toContain('Checklist');
    expect(html).toContain('Step content');
  });

  it('exposes menu state and ownership on the trigger', () => {
    const html = renderToStaticMarkup(<Menu label="Actions"><button role="menuitem" type="button">Edit</button></Menu>);
    expect(html).toContain('aria-haspopup="menu"');
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain('aria-controls=');
  });
});

describe('design system — Button', () => {
  it('renders primary button by default', () => {
    const html = renderToStaticMarkup(<Button>Save</Button>);
    expect(html).toContain('ds-button--primary');
    expect(html).toContain('Save');
  });

  it('applies variant and size classes', () => {
    const html = renderToStaticMarkup(<Button variant="secondary" size="sm">Cancel</Button>);
    expect(html).toContain('ds-button--secondary');
    expect(html).toContain('ds-button--sm');
  });

  it('renders as disabled button', () => {
    const html = renderToStaticMarkup(<Button disabled>Disabled</Button>);
    expect(html).toContain('disabled');
  });
});

describe('design system — Badge', () => {
  it('renders neutral badge by default', () => {
    const html = renderToStaticMarkup(<Badge>Draft</Badge>);
    expect(html).toContain('ds-badge--neutral');
  });

  it('renders accent badge', () => {
    const html = renderToStaticMarkup(<Badge variant="accent">Active</Badge>);
    expect(html).toContain('ds-badge--accent');
  });

  it('renders published badge', () => {
    const html = renderToStaticMarkup(<Badge variant="published">Published</Badge>);
    expect(html).toContain('ds-badge--published');
    expect(html).toContain('Published');
  });

  it('renders overdue badge', () => {
    const html = renderToStaticMarkup(<Badge variant="overdue">Overdue</Badge>);
    expect(html).toContain('ds-badge--overdue');
  });

  // Generic tone variants (PR 294 UI foundation) -- reused by status families other than the
  // checklist template, e.g. ChecklistInstance/ChecklistSession lifecycle status.
  it('renders success badge', () => {
    const html = renderToStaticMarkup(<Badge variant="success">Success</Badge>);
    expect(html).toContain('ds-badge--success');
  });

  it('renders info badge', () => {
    const html = renderToStaticMarkup(<Badge variant="info">Info</Badge>);
    expect(html).toContain('ds-badge--info');
  });

  it('renders danger badge', () => {
    const html = renderToStaticMarkup(<Badge variant="danger">Danger</Badge>);
    expect(html).toContain('ds-badge--danger');
  });
});

describe('design system — Card', () => {
  it('renders card with children', () => {
    const html = renderToStaticMarkup(<Card><p>Content</p></Card>);
    expect(html).toContain('ds-card');
    expect(html).toContain('Content');
  });

  it('applies compact modifier', () => {
    const html = renderToStaticMarkup(<Card compact>Content</Card>);
    expect(html).toContain('ds-card--compact');
  });
});

describe('design system — Input', () => {
  it('renders label and input', () => {
    const html = renderToStaticMarkup(<Input id="name" label="Full name" />);
    expect(html).toContain('ds-input');
    expect(html).toContain('Full name');
    expect(html).toContain('for="name"');
  });

  it('renders error state', () => {
    const html = renderToStaticMarkup(<Input error="Required" />);
    expect(html).toContain('ds-input--error');
    expect(html).toContain('Required');
  });
});

describe('design system — SearchInput', () => {
  it('renders search icon and input', () => {
    const html = renderToStaticMarkup(
      <SearchInput value="" onChange={() => {}} placeholder="Search…" />,
    );
    expect(html).toContain('ds-search__input');
    expect(html).toContain('ds-search__icon');
    expect(html).toContain('aria-label="Search…"');
  });
});

describe('design system — ProgressBar', () => {
  it('renders accessible progress bar', () => {
    const html = renderToStaticMarkup(<ProgressBar value={60} label="Progress" />);
    expect(html).toContain('role="progressbar"');
    expect(html).toContain('aria-valuenow="60"');
    expect(html).toContain('width:60%');
  });

  it('clamps value to 0–100', () => {
    const over = renderToStaticMarkup(<ProgressBar value={150} />);
    expect(over).toContain('width:100%');

    const under = renderToStaticMarkup(<ProgressBar value={-10} />);
    expect(under).toContain('width:0%');
  });
});

describe('design system — Avatar', () => {
  it('renders initials from first and last name', () => {
    const html = renderToStaticMarkup(<Avatar firstName="John" lastName="Doe" />);
    expect(html).toContain('JD');
    expect(html).toContain('ds-avatar--md');
  });

  it('uses only first initial when no last name', () => {
    const html = renderToStaticMarkup(<Avatar firstName="Admin" />);
    expect(html).toContain('A');
  });

  it('applies size class', () => {
    const html = renderToStaticMarkup(<Avatar firstName="A" size="lg" />);
    expect(html).toContain('ds-avatar--lg');
  });
});

describe('design system — Spinner', () => {
  it('renders accessible spinner', () => {
    const html = renderToStaticMarkup(<Spinner />);
    expect(html).toContain('role="status"');
    expect(html).toContain('ds-spinner--md');
  });

  it('applies size class', () => {
    const html = renderToStaticMarkup(<Spinner size="sm" />);
    expect(html).toContain('ds-spinner--sm');
  });
});

describe('design system — DataTable', () => {
  type Item = { id: string; name: string; score: number };

  const responsiveDetails = {
    label: 'More details',
    expandLabel: (row: Item) => `More details: ${row.name}`,
    collapseLabel: (row: Item) => `More details: ${row.name}`,
  };

  const columns = [
    { key: 'name', label: 'Name', priority: 'primary' as const, render: (row: Item) => row.name },
    { key: 'score', label: 'Score', priority: 'secondary' as const, render: (row: Item) => row.score },
  ];

  it('renders column headers and row data', () => {
    const rows: Item[] = [
      { id: '1', name: 'Alice', score: 90 },
      { id: '2', name: 'Bob', score: 75 },
    ];

    const html = renderToStaticMarkup(
      <DataTable label="Assessment results" columns={columns} rows={rows} keyExtractor={(r) => r.id} responsiveDetails={responsiveDetails} />,
    );

    expect(html).toContain('<th data-priority="primary" scope="col">Name</th>');
    expect(html).toContain('aria-label="Assessment results"');
    expect(html).toContain('<th data-priority="secondary" scope="col">Score</th>');
    expect(html).toContain('Alice');
    expect(html).toContain('90');
    expect(html).toContain('Bob');
  });

  it('marks end-aligned columns on the header and every cell', () => {
    const html = renderToStaticMarkup(
      <DataTable
        label="Assessment results"
        columns={[columns[0], { ...columns[1], align: 'end' as const }]}
        rows={[{ id: '1', name: 'Alice', score: 90 }]}
        keyExtractor={(r) => r.id}
        responsiveDetails={responsiveDetails}
      />,
    );

    expect(html).toContain('<th data-align="end" data-priority="secondary" scope="col">Score</th>');
    expect(html).toContain('<td data-align="end" data-priority="secondary">90</td>');
    expect(html).not.toContain('<th data-align="end" data-priority="primary"');
  });

  it('renders empty state when rows array is empty', () => {
    const html = renderToStaticMarkup(
      <DataTable label="Assessment results" columns={columns} rows={[]} keyExtractor={(r) => r.id} responsiveDetails={responsiveDetails} emptyMessage="Nothing here." />,
    );

    expect(html).toContain('Nothing here.');
    expect(html).not.toContain('<table');
  });

  it('uses default empty message when none provided', () => {
    const html = renderToStaticMarkup(
      <DataTable label="Assessment results" columns={columns} rows={[]} keyExtractor={(r) => r.id} responsiveDetails={responsiveDetails} />,
    );

    expect(html).toContain('No items.');
  });

  it('renders opt-in sorting, density and responsive column priorities', () => {
    const operationalColumns = [
      { ...columns[0], sortable: true, priority: 'primary' as const },
      { ...columns[1], priority: 'secondary' as const },
    ];
    const html = renderToStaticMarkup(
      <DataTable
        columns={operationalColumns}
        density="dense"
        keyExtractor={(row) => row.id}
        responsiveDetails={responsiveDetails}
        label="Assessment results"
        onSortChange={vi.fn()}
        rows={[{ id: '1', name: 'Alice', score: 90 }]}
        sort={{ key: 'name', direction: 'ascending' }}
      />,
    );

    expect(html).toContain('ds-data-table--dense');
    expect(html).toContain('aria-sort="ascending"');
    expect(html).toContain('data-priority="primary"');
    expect(html).toContain('data-priority="secondary"');
    expect(html).toContain('ds-data-table__sort');
    expect(html).toContain('ds-data-table__details-control');
    expect(html).toContain('aria-label="More details: Alice"');
    expect(html).toContain('More details');
  });

  it('always exposes secondary columns through the mobile details control', () => {
    const html = renderToStaticMarkup(
      <DataTable
        columns={columns}
        keyExtractor={(row) => row.id}
        responsiveDetails={responsiveDetails}
        label="Assessment results"
        rows={[{ id: '1', name: 'Alice', score: 90 }]}
      />,
    );

    expect(html).toContain('ds-data-table__details-control');
    expect(html).toContain('aria-label="More details: Alice"');
  });

  it('renders controlled selection, batch actions and expanded row content', () => {
    const rows = [{ id: '1', name: 'Alice', score: 90 }, { id: '2', name: 'Bob', score: 75 }];
    const html = renderToStaticMarkup(
      <DataTable
        batchActions={(selected) => <button type="button">Archive {selected.length}</button>}
        columns={columns}
        expansion={{
          expandedKeys: new Set(['1']),
          onChange: vi.fn(),
          render: (row) => <p>Details for {row.name}</p>,
        }}
        keyExtractor={(row) => row.id}
        responsiveDetails={responsiveDetails}
        label="Assessment results"
        rows={rows}
        selection={{
          selectedKeys: new Set(['1']),
          onChange: vi.fn(),
          rowLabel: (row) => `Select ${row.name}`,
          selectedLabel: (count) => `Выбрано: ${count}`,
        }}
      />,
    );

    expect(html).toContain('aria-label="Выбрано: 1"');
    expect(html).toContain('Archive 1');
    expect(html).toContain('aria-label="Select Alice"');
    expect(html).toContain('aria-expanded="true"');
    expect(html).toContain('Details for Alice');
    expect(html).toContain('<dt>Score</dt>');
    expect(html).toContain('colSpan="4"');
  });

  it('uses the shared loading state instead of rendering stale rows', () => {
    const html = renderToStaticMarkup(
      <DataTable label="Assessment results" columns={columns} rows={[{ id: '1', name: 'Alice', score: 90 }]} keyExtractor={(row) => row.id} responsiveDetails={responsiveDetails} loading loadingMessage="Loading results" />,
    );

    expect(html).toContain('aria-busy="true"');
    expect(html).toContain('Loading results');
    expect(html).not.toContain('<table');
  });
});

describe('design system — Toolbar', () => {
  it('renders left and right slots', () => {
    const html = renderToStaticMarkup(
      <Toolbar left={<span>Search</span>} right={<button type="button">Create</button>} />,
    );

    expect(html).toContain('admin-toolbar');
    expect(html).toContain('admin-toolbar__left');
    expect(html).toContain('admin-toolbar__right');
    expect(html).toContain('Search');
    expect(html).toContain('Create');
  });

  it('renders nothing for missing slots', () => {
    const html = renderToStaticMarkup(<Toolbar right={<button type="button">Go</button>} />);

    expect(html).not.toContain('admin-toolbar__left');
    expect(html).toContain('admin-toolbar__right');
  });
});

describe('design system — Pagination', () => {
  it('renders nothing when there is only one page', () => {
    const html = renderToStaticMarkup(<Pagination page={1} pageSize={20} total={10} onPage={vi.fn()} />);
    expect(html).toBe('');
  });

  it('renders page info and disables Prev on the first page', () => {
    const html = renderToStaticMarkup(<Pagination page={1} pageSize={20} total={100} onPage={vi.fn()} />);
    expect(html).toContain('1 / 5');
    expect(html).toContain('disabled=""');
    expect(html).toContain('<nav aria-label="Pagination"');
    expect(html).toContain('aria-live="polite"');
  });

  it('calls onPage with the previous and next page numbers when clicked', () => {
    const onPage = vi.fn();
    const tree = Pagination({ page: 2, pageSize: 20, total: 100, onPage });
    const [prevButton, nextButton] = findButtons(tree);

    (prevButton.props.onClick as () => void)();
    (nextButton.props.onClick as () => void)();

    expect(onPage).toHaveBeenNthCalledWith(1, 1);
    expect(onPage).toHaveBeenNthCalledWith(2, 3);
  });

  it('disables Next on the last page', () => {
    const tree = Pagination({ page: 5, pageSize: 20, total: 100, onPage: vi.fn() });
    const [, nextButton] = findButtons(tree);
    expect(nextButton.props.disabled).toBe(true);
  });

  it('uses prevLabel/nextLabel when given, defaulting to the English text otherwise (PR 315)', () => {
    const defaultHtml = renderToStaticMarkup(<Pagination page={2} pageSize={20} total={100} onPage={vi.fn()} />);
    expect(defaultHtml).toContain('← Prev');
    expect(defaultHtml).toContain('Next →');

    const localizedHtml = renderToStaticMarkup(
      <Pagination page={2} pageSize={20} total={100} onPage={vi.fn()} prevLabel="← Назад" nextLabel="Далее →" />,
    );
    expect(localizedHtml).toContain('← Назад');
    expect(localizedHtml).toContain('Далее →');
    expect(localizedHtml).not.toContain('Prev');
  });
});
