import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

export { transferQuestionEvalSet } from "@persona-agent/ai/eval/transfer-questions";

const fixtureRoot = resolve(process.cwd(), "reference/fixtures");

export function fixturePath(relativePath: string): string {
  return resolve(fixtureRoot, relativePath);
}

export async function loadFixtureText(relativePath: string): Promise<string> {
  return readFile(fixturePath(relativePath), "utf8");
}

export async function loadFixtureJson<T>(relativePath: string): Promise<T> {
  return JSON.parse(await loadFixtureText(relativePath)) as T;
}
