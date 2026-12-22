import { expect, it, vi } from 'vitest';
vi.mock('@/lib/api/user.api', () => ({ settingsApi: {} }));
import { gstLines, GST_OPTIONS, isInterState, knownState, placeOfSupplyOf } from '../place-of-supply';

it('takes the GSTIN state first, then the saved state, never the city or address', () => {
  expect(placeOfSupplyOf({ gstNumber: '32ABCDE1234F1Z5', state: 'Tamil Nadu' })).toBe('Kerala');
  expect(placeOfSupplyOf({ state: 'TAMIL NADU' })).toBe('Tamil Nadu');
  expect(placeOfSupplyOf({ location: 'Chennai', gstNumber: '33ABCDE1234F1Z5' })).toBe('Tamil Nadu');
  expect(placeOfSupplyOf({ location: 'Chennai', address: 'Kerala' })).toBe('');
  expect(placeOfSupplyOf({ name: 'Normalised', gstin: '', raw: { gstNumber: '29ABCDE1234F1Z5' } })).toBe('Karnataka');
  expect(placeOfSupplyOf(null)).toBe('');
});

it.each([['Tamil Nadu', 'Tamil Nadu', false], ['Tamil Nadu', 'Kerala', true], ['Karnataka', 'Tamil Nadu', true], ['Kerala', 'Kerala', false]])('%s to %s: IGST %s', (seller, place, igst) => {
  expect(isInterState(place, seller)).toBe(igst);
  expect(gstLines(10, igst).map(l => l.label)).toEqual(igst ? ['IGST'] : ['CGST', 'SGST']);
});

it('splits an odd paisa without losing it, and treats spellings as one state', () => {
  expect(gstLines(10.01, false).reduce((s, l) => s + l.amount, 0)).toBeCloseTo(10.01, 2);
  expect(isInterState('Jammu & Kashmir', 'Jammu and Kashmir')).toBe(false);
  expect(isInterState('', 'Tamil Nadu')).toBe(false);
  expect(knownState('Chennai')).toBe('');
  expect(GST_OPTIONS.some(o => o.label.startsWith('IGST'))).toBe(false);
});
