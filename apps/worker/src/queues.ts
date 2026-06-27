import { jobPayloadSchemas, jobQueueNames, type JobQueueName } from "@persona-agent/contracts";

export type PersonaQueueName = JobQueueName;

export function listRegisteredQueues(): PersonaQueueName[] {
  return [...jobQueueNames];
}

export function getQueuePayloadSchema(queueName: PersonaQueueName) {
  return jobPayloadSchemas[queueName];
}
