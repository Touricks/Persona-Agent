// Public ArtifactStore contracts for PersonaMemory v10 byte storage boundaries.
export type ArtifactBody = Uint8Array | Buffer | string;

export interface ArtifactReference {
  storageUri: string;
  storageKey: string;
  contentType: string;
  byteLength: number;
  sha256: string;
  updatedAt?: Date;
}

export interface ArtifactObject {
  reference: ArtifactReference;
  body: Uint8Array;
}

export interface PutArtifactInput {
  key: string;
  body: ArtifactBody;
  contentType?: string;
}

export interface ArtifactStore {
  put(input: PutArtifactInput): Promise<ArtifactReference>;
  get(key: string): Promise<ArtifactObject>;
  stat(key: string): Promise<ArtifactReference>;
  delete(key: string): Promise<void>;
  uriForKey(key: string): string;
  // Optional startup self-heal for backends that own a provisioned namespace (e.g. S3 bucket).
  // Local filesystem adapters create directories on demand and do not implement this.
  ensureBucket?(): Promise<void>;
}

// Selects which ArtifactStore adapter the runtime constructs.
export type ArtifactStoreDriver = "local" | "s3";

export interface LocalArtifactStoreConfig {
  rootDir: string;
  uriPrefix?: string;
}

export interface S3ArtifactStoreConfig {
  endpoint: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  forcePathStyle?: boolean;
}
