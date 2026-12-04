import { describe, it, expect } from 'vitest';
import {
  isObjectKey,
  originalKey,
  outputKey,
  safeObjectName,
} from '../../../backend/src/modules/storage/r2-keys.js';

describe('R2 object keys', () => {
  it('namespaces originals and outputs by owner and job', () => {
    expect(originalKey({ ownerId: 'user1', jobId: 'job1', fileName: 'book.xlsx' })).toBe(
      'originals/user1/job1/book.xlsx',
    );
    expect(outputKey({ ownerId: 'user1', jobId: 'job1', fileName: 'book.json' })).toBe(
      'outputs/user1/job1/book.json',
    );
  });

  it('falls back to the guest namespace when there is no owner', () => {
    expect(originalKey({ ownerId: null, jobId: 'job2', fileName: 'a.json' })).toBe(
      'originals/guest/job2/a.json',
    );
    expect(outputKey({ ownerId: '', jobId: 'job2', fileName: 'a.xlsx' })).toBe(
      'outputs/guest/job2/a.xlsx',
    );
  });

  it('strips directory traversal and unsafe characters from the filename', () => {
    expect(safeObjectName('../../etc/passwd')).toBe('passwd');
    expect(safeObjectName('report<>:"|?.csv')).toBe('report_.csv');
    expect(safeObjectName('..')).toBe('file');
    expect(safeObjectName('')).toBe('file');
  });

  it('recognises stored object keys but not local paths', () => {
    expect(isObjectKey('originals/u/j/file.xlsx')).toBe(true);
    expect(isObjectKey('outputs/u/j/file.json')).toBe(true);
    expect(isObjectKey('conversions/legacy.txt')).toBe(true);
    expect(isObjectKey('/tmp/file.xlsx')).toBe(false);
    expect(isObjectKey('C:\\temp\\file.xlsx')).toBe(false);
    expect(isObjectKey(null)).toBe(false);
  });
});
