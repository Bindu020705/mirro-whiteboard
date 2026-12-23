import { describe, it, expect } from 'vitest';
import { ApiError } from './api';

describe('@mirro/web api helpers', () => {
  it('constructs ApiError with status and code', () => {
    const err = new ApiError(403, 'Forbidden', 'FORBIDDEN');
    expect(err).toBeInstanceOf(Error);
    expect(err.status).toBe(403);
    expect(err.code).toBe('FORBIDDEN');
    expect(err.message).toBe('Forbidden');
  });
});
