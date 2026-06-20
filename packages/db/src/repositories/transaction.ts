export interface TransactionRunner<TConnection> {
  transaction<TResult>(callback: (tx: TConnection) => Promise<TResult>): Promise<TResult>;
}

export type TransactionCallback<TConnection, TResult> = (tx: TConnection) => Promise<TResult>;

export async function withTransaction<TConnection, TResult>(
  runner: TransactionRunner<TConnection>,
  callback: TransactionCallback<TConnection, TResult>
): Promise<TResult> {
  return runner.transaction(callback);
}
