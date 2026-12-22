import { expect, it } from 'vitest';
import { padStyleOf } from '../src/input/input';

it('tells controllers apart by the names browsers give them', () => {
  expect(padStyleOf('Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)')).toBe('xbox');
  expect(padStyleOf('Xbox 360 Controller (XInput STANDARD GAMEPAD)')).toBe('xbox');
  expect(padStyleOf('8BitDo Pro 2 Wireless Controller')).toBe('xbox');
  expect(padStyleOf('DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)')).toBe('playstation');
  expect(padStyleOf('Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 09cc)')).toBe('playstation');
  expect(padStyleOf('054c-0ce6-Wireless Controller')).toBe('playstation');
});
