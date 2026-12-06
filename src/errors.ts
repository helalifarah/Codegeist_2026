export class SpecPinError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SpecPinError';
  }
}

export class ProductRequestError extends SpecPinError {
  constructor(readonly status: number, readonly product: 'jira' | 'confluence', detail?: string) {
    super(
      detail
        ?? (product === 'confluence'
          ? `Confluence returned ${status}. Confirm SpecPin is allowed to read pages on this site.`
          : `Jira returned ${status} while reading this work item.`),
    );
    this.name = 'ProductRequestError';
  }
}
