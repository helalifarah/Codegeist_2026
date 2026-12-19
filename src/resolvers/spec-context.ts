import type { SpecContextResponse } from '../../shared/contract';
import { acknowledgeSpec, loadSpecContext, pinSpecBaseline } from '../services/spec-context-service';
import { readAcknowledgePayload, readIssueContext, type ForgeRequest } from './request';

export async function getSpecContext(request: ForgeRequest): Promise<SpecContextResponse> {
  return loadSpecContext(readIssueContext(request));
}

export async function acknowledgeLatest(request: ForgeRequest): Promise<SpecContextResponse> {
  const issue = readIssueContext(request);
  const payload = readAcknowledgePayload(request.payload);
  return acknowledgeSpec(issue, payload.pageId);
}

export async function pinBaseline(request: ForgeRequest): Promise<SpecContextResponse> {
  const issue = readIssueContext(request);
  const payload = readAcknowledgePayload(request.payload);
  return pinSpecBaseline(issue, payload.pageId);
}
