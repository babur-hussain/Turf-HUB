import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { defaultPackRegistry } from '@turfhub/scoring-engine';
import { hasPermission, TenantPermission, TenantRole } from '@turfhub/shared';
import {
  SchemaConfigForm,
  summarizeMatchRules,
  type JsonConfigSchema,
} from '@/components/scoring/SchemaConfigForm';

describe('Group 1: SchemaConfigForm & Pack Rules Summary', () => {
  it('renders fields dynamically for every registered sport pack config schema', () => {
    for (const meta of defaultPackRegistry.list()) {
      const onChange = vi.fn();
      const { container, unmount } = render(
        <SchemaConfigForm
          jsonSchema={meta.configSchema as unknown as JsonConfigSchema}
          config={meta.defaultConfig}
          onChange={onChange}
          packLabel={meta.sportId}
        />,
      );

      const renderedFields = container.querySelectorAll('[data-schema-field]');
      const schemaObj = meta.configSchema as { properties?: Record<string, unknown> };
      const expectedKeys = Object.keys(schemaObj?.properties || {}).filter(k => k !== 'sportKind');
      expect(renderedFields.length, meta.sportId).toBe(expectedKeys.length);

      expect(summarizeMatchRules(meta.defaultConfig, meta.sportId).length).toBeGreaterThan(0);
      unmount();
    }
  });

  it('toggles boolean house switches and increments numeric steppers', () => {
    const cricketMeta = defaultPackRegistry.list().find(m => m.sportId === 'CRICKET')!;
    const onChange = vi.fn();
    render(
      <SchemaConfigForm
        jsonSchema={cricketMeta.configSchema as unknown as JsonConfigSchema}
        config={cricketMeta.defaultConfig}
        onChange={onChange}
        packLabel="CRICKET"
      />,
    );

    const incBtn = screen.getByRole('button', { name: /Increase Overs per innings/i });
    fireEvent.click(incBtn);
    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({
        oversPerInnings: Number(cricketMeta.defaultConfig.oversPerInnings) + 1,
      }),
    );

    const switchBtn = screen.getByRole('switch', { name: /Free hit on no-ball/i });
    fireEvent.click(switchBtn);
    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({
        freeHitOnNoBall: !cricketMeta.defaultConfig.freeHitOnNoBall,
      }),
    );
  });

  it('matches RBAC permissions matrix for OWNER, MANAGER, and STAFF', () => {
    expect(hasPermission(TenantRole.OWNER, TenantPermission.MATCH_CORRECT)).toBe(true);
    expect(hasPermission(TenantRole.MANAGER, TenantPermission.MATCH_CORRECT)).toBe(true);
    expect(hasPermission(TenantRole.STAFF, TenantPermission.MATCH_SCORE)).toBe(true);
    expect(hasPermission(TenantRole.STAFF, TenantPermission.MATCH_CREATE)).toBe(true);
    expect(hasPermission(TenantRole.STAFF, TenantPermission.MATCH_CORRECT)).toBe(false);
    expect(hasPermission(TenantRole.STAFF, TenantPermission.MATCH_DELETE)).toBe(false);
  });
});
