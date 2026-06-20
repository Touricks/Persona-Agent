"use client";

import { Chip, Table, TableBody, TableCell, TableHead, TableRow } from "@mui/material";
import type { MemoryEntry } from "@persona-agent/contracts";

export function MemoryEntrySourceTable({ entries }: { entries: MemoryEntry[] }) {
  return (
    <Table size="small">
      <TableHead>
        <TableRow>
          <TableCell>Entry</TableCell>
          <TableCell>Status</TableCell>
          <TableCell>Sources</TableCell>
        </TableRow>
      </TableHead>
      <TableBody>
        {entries.map((entry) => (
          <TableRow key={entry.id}>
            <TableCell>{entry.content}</TableCell>
            <TableCell>
              <Chip label={entry.status} size="small" />
            </TableCell>
            <TableCell>{entry.sourceRefs.map((source) => `${source.type}:${source.id}`).join(", ")}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
