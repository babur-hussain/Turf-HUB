import { describe, it, expect } from 'vitest';
import { compareSemver } from '../src/gate/semver';

describe('UpdateGate Semver Version Policy Rules', () => {
  it('correctly compares major, minor, and patch numbers', () => {
    expect(compareSemver('1.0.0', '1.0.0')).toBe(0);
    expect(compareSemver('1.2.0', '1.1.9')).toBe(1);
    expect(compareSemver('1.1.9', '1.2.0')).toBe(-1);
    expect(compareSemver('2.0.0', '1.9.9')).toBe(1);
    expect(compareSemver('1.0.1', '1.0.2')).toBe(-1);
  });

  it('determines force update when currentVersion < minSupportedVersion', () => {
    const currentVersion = '1.0.0';
    const minSupported = '1.1.0';
    const isForceUpdateRequired = compareSemver(currentVersion, minSupported) < 0;
    expect(isForceUpdateRequired).toBe(true);
  });

  it('determines optional update when minSupportedVersion <= currentVersion < latestVersion', () => {
    const currentVersion = '1.1.0';
    const minSupported = '1.0.0';
    const latestVersion = '1.2.0';

    const isForceUpdate = compareSemver(currentVersion, minSupported) < 0;
    const isOptionalUpdate = !isForceUpdate && compareSemver(currentVersion, latestVersion) < 0;

    expect(isForceUpdate).toBe(false);
    expect(isOptionalUpdate).toBe(true);
  });

  it('recognizes fully up-to-date versions', () => {
    const currentVersion = '1.2.0';
    const minSupported = '1.0.0';
    const latestVersion = '1.2.0';

    const isForceUpdate = compareSemver(currentVersion, minSupported) < 0;
    const isOptionalUpdate = !isForceUpdate && compareSemver(currentVersion, latestVersion) < 0;

    expect(isForceUpdate).toBe(false);
    expect(isOptionalUpdate).toBe(false);
  });
});
