import { it, expect } from 'vitest';
import { defaultConnectionType, defaultElementName, defaultRelationship } from '../packages/core/src/connection-defaults.js';
it('uses only permitted relationship defaults and falls back without assuming meaning', () => {
  expect(defaultRelationship('ApplicationComponent', 'ApplicationFunction', ['Assignment', 'Association'])).toBe('Assignment');
  expect(defaultRelationship('ApplicationComponent', 'ApplicationFunction', ['Association'])).toBe('Association');
  expect(defaultRelationship('BusinessActor', 'BusinessRole', [])).toBe('');
  expect(defaultRelationship('ApplicationFunction', 'ApplicationComponent', ['Association', 'Flow'])).toBe('Association');
  expect(defaultRelationship('ApplicationFunction', 'ApplicationService', ['Realization', 'Association'])).toBe('Realization');
});
it('starts with related types and readable editable names', () => {
  expect(defaultConnectionType('BusinessActor')).toBe('BusinessRole');
  expect(defaultConnectionType('ApplicationComponent')).toBe('ApplicationService');
  expect(defaultElementName('ApplicationService')).toBe('New application service');
});
