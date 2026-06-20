"use client";

import { Button, Chip, Stack, Table, TableBody, TableCell, TableHead, TableRow } from "@mui/material";
import type { AttitudeCard, CardReviewStatus } from "@persona-agent/contracts";

export function AttitudeCardAuditTable({
  cards,
  onEdit,
  onTransition,
  onInspectEvidence
}: {
  cards: AttitudeCard[];
  onEdit: (card: AttitudeCard) => void;
  onTransition: (cardId: string, reviewStatus: CardReviewStatus) => void;
  onInspectEvidence: (card: AttitudeCard) => void;
}) {
  return (
    <Table size="small">
      <TableHead>
        <TableRow>
          <TableCell>Card</TableCell>
          <TableCell>Status</TableCell>
          <TableCell>Confidence</TableCell>
          <TableCell>Actions</TableCell>
        </TableRow>
      </TableHead>
      <TableBody>
        {cards.map((card) => (
          <TableRow key={card.id}>
            <TableCell>{card.title}</TableCell>
            <TableCell>
              <Chip label={card.reviewStatus} size="small" />
            </TableCell>
            <TableCell>{Math.round(card.confidence * 100)}%</TableCell>
            <TableCell>
              <Stack direction="row" spacing={1}>
                <Button onClick={() => onTransition(card.id, "accepted")} size="small">
                  Accept
                </Button>
                <Button onClick={() => onEdit(card)} size="small">
                  Edit
                </Button>
                <Button onClick={() => onTransition(card.id, "disabled")} size="small">
                  Disable
                </Button>
                <Button onClick={() => onTransition(card.id, "deferred")} size="small">
                  Defer
                </Button>
                <Button onClick={() => onTransition(card.id, "proposed")} size="small">
                  Re-enable
                </Button>
                <Button onClick={() => onInspectEvidence(card)} size="small" variant="outlined">
                  Evidence
                </Button>
              </Stack>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
