import { jobQueueNames, type JobQueueName } from "@persona-agent/contracts";

export type PersonaQueueName = JobQueueName;

export function listRegisteredQueues(): PersonaQueueName[] {
  return [...jobQueueNames];
}
