import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { AdminCard, AdminPageHeader, AdminPageLayout, AdminSectionCard, ConfirmDialog, FormField, OrgStructurePageHeader, OrgStructureTabs } from './adminPage.js';

const NAV_ITEMS = [
  { label: 'Dashboard', href: '/admin' },
  { label: 'Users', href: '/admin/users', isCurrent: true },
] as const;

function renderLayout() {
  return renderToStaticMarkup(
    <AdminPageLayout
      brandLabel="Admin"
      sidebarLabel="Admin navigation"
      navItems={NAV_ITEMS}
    >
      <AdminPageHeader title="Users" subtitle="Manage users" action={<a href="/admin">Back</a>} />
      <AdminCard>
        <p>User table</p>
      </AdminCard>
    </AdminPageLayout>,
  );
}

describe('admin page toolkit', () => {
  it('renders layout navigation and current item state', () => {
    const html = renderLayout();

    expect(html).toContain('class="admin-layout"');
    expect(html).toContain('aria-label="Admin navigation"');
    expect(html).toContain('href="/admin/users"');
    expect(html).toContain('aria-current="page"');
    expect(html).toContain('Manage users');
    expect(html).toContain('class="admin-card"');
  });

  it('renders mobile hamburger button with aria-expanded false initially', () => {
    const html = renderLayout();

    expect(html).toContain('admin-hamburger');
    expect(html).toContain('aria-label="Открыть навигацию"');
    expect(html).toContain('aria-expanded="false"');
  });

  it('renders a real, interactive NotificationBell in the top header, not a static bell icon (PR 302 review fix)', () => {
    // Admins are the primary recipient of some notification types (e.g.
    // checklist_session_observer_unavailable) but previously had no in-app way to see them --
    // AdminPageLayout rendered only a non-interactive `<span>🔔</span>`, while the real
    // NotificationBell component was mounted solely in LearnerPageLayout under /learn.
    const html = renderLayout();

    expect(html).toContain('class="notification-bell"');
    expect(html).toContain('class="notification-bell__btn"');
    expect(html).not.toContain('class="admin-topheader__bell"');
  });

  it('renders sidebar close button', () => {
    const html = renderLayout();

    expect(html).toContain('aria-label="Закрыть навигацию"');
    expect(html).toContain('class="admin-sidebar-close"');
  });
});

describe('admin shell navigation (UI refresh PR 310)', () => {
  function renderAt(currentPath: string, navItems: readonly { label: string; href: string; isCurrent?: boolean }[] = []) {
    return renderToStaticMarkup(
      <AdminPageLayout
        brandLabel="Admin"
        currentPath={currentPath}
        currentUser={{ firstName: 'Admin', lastName: 'Demo', email: 'admin@demo.com' }}
        navItems={navItems}
        sidebarLabel="Admin navigation"
      >
        <p>Page</p>
      </AdminPageLayout>,
    );
  }

  function activeSidebarHrefs(html: string) {
    return [...html.matchAll(/aria-current="page" class="admin-nav-link" href="([^"]+)"/g)].map((match) => match[1]);
  }

  function breadcrumbText(html: string) {
    const nav = html.match(/<nav aria-label="[^"]*" class="admin-breadcrumbs">(.*?)<\/nav>/)?.[1] ?? '';
    return [...nav.matchAll(/<li><(?:a|span)[^>]*>([^<]*)<\/(?:a|span)><\/li>/g)].map((match) => match[1]);
  }

  it('renders an icon for every sidebar destination', () => {
    const html = renderAt('/admin/users');

    expect(html.match(/class="admin-nav-link"/g)).toHaveLength(38);
    const links = html.split('class="admin-nav-link"').slice(1).map((chunk) => chunk.slice(0, chunk.indexOf('</a>')));
    expect(links.every((link) => link.includes('class="nav-icon"'))).toBe(true);
  });

  it('keeps the Sessions entry active on nested session routes, Checklists on its own', () => {
    expect(activeSidebarHrefs(renderAt('/admin/checklists'))).toEqual(['/admin/checklists']);
    expect(activeSidebarHrefs(renderAt('/admin/checklists/sessions'))).toEqual(['/admin/checklists/sessions']);
    expect(activeSidebarHrefs(renderAt('/admin/checklists/sessions/session-1'))).toEqual(['/admin/checklists/sessions']);
  });

  it('marks the dashboard active only on its own route', () => {
    expect(activeSidebarHrefs(renderAt('/admin'))).toEqual(['/admin']);
    expect(activeSidebarHrefs(renderAt('/admin/users'))).toEqual(['/admin/users']);
  });

  it('builds breadcrumbs from the route, not from the page navItems', () => {
    const builderNavItems = [
      { label: 'Course builder', href: '/admin/courses' },
      { label: 'Assessment builder', href: '/admin/assessments' },
      { label: 'Checklists', href: '/admin/checklists', isCurrent: true },
    ];

    expect(breadcrumbText(renderAt('/admin/checklists', builderNavItems))).toEqual(['Студия', 'Чек-лист']);
    expect(breadcrumbText(renderAt('/admin/checklists/sessions'))).toEqual(['Студия', 'Сессия проверки']);
    expect(breadcrumbText(renderAt('/admin/checklists/sessions/session-1'))).toEqual(['Студия', 'Сессия проверки', 'Отчёт по сессии']);
    expect(breadcrumbText(renderAt('/admin/positions'))).toEqual(['Организация', 'Должности']);
  });

  it('groups the sidebar into collapsible sections and opens the one with the current page (PR 27.1)', () => {
    const html = renderAt('/admin/users');
    const section = (label: string) => html.match(new RegExp(`aria-controls="admin-nav-[a-z]+" aria-expanded="(true|false)"[^>]*><span>${label}</span>`))?.[1];

    expect(html).toContain('Развернуть всё');
    expect(section('Главное')).toBe('true');
    expect(section('Люди')).toBe('true');
    expect(section('Обучение')).toBe('false');
    expect(section('Доступ и безопасность')).toBe('false');
    expect(section('Система')).toBe('false');
  });

  it('shows the signed-in admin in the sidebar footer', () => {
    const html = renderAt('/admin/users');

    expect(html).toContain('class="admin-sidebar-user__name">Admin Demo');
    expect(html).toContain('class="admin-sidebar-user__email">Администратор');
  });

  it('puts the reference tools in the top bar: workspace, search, settings, profile (Stage 27 shell)', () => {
    const html = renderAt('/admin/users');

    expect(html).toContain('class="shell-workspace"');
    expect(html).toContain('class="shell-search__hint"');
    expect(html).toContain('href="/admin/appearance"');
    expect(html).toContain('class="shell-profile"');
    expect(html).toContain('Учебная платформа');
  });
});

describe('organizational structure section header (UI refresh PR 312)', () => {
  it('uses the shared section identity on every tab', () => {
    const html = renderToStaticMarkup(<OrgStructurePageHeader current="groups" />);

    expect(html).toContain('Настройки');
    expect(html).toContain('<h1>Организационная структура</h1>');
    expect(html).toContain('Управляйте подразделениями');
    expect(html).toContain('href="/admin/groups"');
    expect(html).toContain('aria-current="page"');
    expect(html).not.toContain('admin-org-tabs__count');
  });

  it('maps all API counts to their tab pills', () => {
    const html = renderToStaticMarkup(
      <OrgStructureTabs
        current="departments"
        counts={{ departments: 11, positions: 22, positionCourses: 33, groups: 44, historyEvents: 55 }}
      />,
    );

    expect(html.match(/admin-org-tabs__count/g)).toHaveLength(5);
    for (const count of [11, 22, 33, 44, 55]) expect(html).toContain(`>${count}</span>`);
  });
});

describe('AdminSectionCard (UI refresh PR 313)', () => {
  it('labels the section by its title and renders subtitle, action, toolbar and content', () => {
    const html = renderToStaticMarkup(
      <AdminSectionCard title="Position catalog" subtitle="One source" action={<button type="button">Add</button>} toolbar={<input aria-label="Search" />}>
        <table />
      </AdminSectionCard>,
    );

    const titleId = html.match(/<h2 id="([^"]+)">Position catalog<\/h2>/)?.[1];
    expect(titleId).toBeTruthy();
    expect(html).toContain(`<section aria-labelledby="${titleId}" class="admin-section-card">`);
    expect(html).toContain('<p>One source</p>');
    expect(html).toContain('<button type="button">Add</button>');
    expect(html).toContain('class="admin-section-card__toolbar"><input aria-label="Search"/>');
    expect(html).toContain('<table></table>');
  });

  it('omits the subtitle and toolbar when they are not given', () => {
    const html = renderToStaticMarkup(<AdminSectionCard title="Groups"><p>Rows</p></AdminSectionCard>);

    expect(html).not.toContain('admin-section-card__toolbar');
    expect(html).not.toContain('<p></p>');
  });
});

describe('FormField', () => {
  it('renders label with required asterisk and children', () => {
    const html = renderToStaticMarkup(
      <FormField id="name" label="Full name" required>
        <input id="name" type="text" />
      </FormField>,
    );

    expect(html).toContain('for="name"');
    expect(html).toContain('Full name *');
    expect(html).toContain('type="text"');
    expect(html).toContain('class="admin-form__field"');
  });

  it('renders error message with correct id and role', () => {
    const html = renderToStaticMarkup(
      <FormField id="email" label="Email" error="Email is required">
        <input id="email" type="email" />
      </FormField>,
    );

    expect(html).toContain('Email is required');
    expect(html).toContain('id="email-error"');
    expect(html).toContain('role="alert"');
  });

  it('renders hint when no error present', () => {
    const html = renderToStaticMarkup(
      <FormField id="slug" label="Slug" hint="Auto-generated from title">
        <input id="slug" type="text" />
      </FormField>,
    );

    expect(html).toContain('Auto-generated from title');
    expect(html).toContain('admin-form__hint');
  });
});

describe('ConfirmDialog', () => {
  it('renders title and message inside dialog element', () => {
    const html = renderToStaticMarkup(
      <ConfirmDialog
        open={true}
        title="Delete item"
        message="This cannot be undone."
        onConfirm={() => {}}
        onCancel={() => {}}
      />,
    );

    expect(html).toContain('Delete item');
    expect(html).toContain('This cannot be undone.');
    expect(html).toContain('<dialog');
  });

  it('renders danger confirm button when variant is danger', () => {
    const html = renderToStaticMarkup(
      <ConfirmDialog
        open={true}
        title="Delete"
        message="Sure?"
        confirmLabel="Yes, delete"
        cancelLabel="No"
        variant="danger"
        onConfirm={() => {}}
        onCancel={() => {}}
      />,
    );

    expect(html).toContain('ds-button--danger');
    expect(html).toContain('Yes, delete');
    expect(html).toContain('No');
  });
});
