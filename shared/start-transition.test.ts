import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { enteredStartedStatus } from './start-transition';

describe('entered started status', () => {
  it('ignores updates that do not change status', () => {
    assert.equal(enteredStartedStatus({
      changes: [{ fieldId: 'summary', to: 'Rename' }],
      currentCategory: 'indeterminate',
    }), false);
  });

  it('pins when work moves from To Do into In Progress', () => {
    assert.equal(enteredStartedStatus({
      changes: [{ fieldId: 'status', to: '3' }],
      currentCategory: 'indeterminate',
      statuses: [
        { id: '1', category: 'new' },
        { id: '3', category: 'indeterminate' },
      ],
    }), true);
  });

  it('does not pin when work moves between two In Progress statuses', () => {
    assert.equal(enteredStartedStatus({
      changes: [{ fieldId: 'status', field: 'status', to: '4' }],
      currentCategory: 'indeterminate',
      statuses: [
        { id: '3', category: 'indeterminate' },
        { id: '4', category: 'indeterminate' },
      ],
    }), false);
  });

  it('does not pin when work leaves In Progress', () => {
    assert.equal(enteredStartedStatus({
      changes: [{ field: 'status', to: '5' }],
      currentCategory: 'done',
      statuses: [
        { id: '3', category: 'indeterminate' },
        { id: '5', category: 'done' },
      ],
    }), false);
  });

  it('still treats a status change into In Progress as a start when the previous status is missing', () => {
    assert.equal(enteredStartedStatus({
      changes: [{ fieldId: 'status', to: '3' }],
      currentCategory: 'indeterminate',
    }), true);
  });
});
