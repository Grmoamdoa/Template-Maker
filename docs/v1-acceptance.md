# Template Builder v1 Acceptance Criteria

## AC-1: Time-to-First-Export

- A first-time user can create a new template and export a PNG or PDF in under 5 minutes.
- Pass condition:
- End-to-end manual run by following in-app controls completes in <= 5 minutes.

## AC-2: Deterministic Save/Open

- Saving and reopening the same local template preserves document content and canvas metadata without drift.
- Pass condition:
- Save -> close -> reopen yields byte-for-byte equal serialized document JSON for unchanged templates.

## AC-3: Export Dimension Accuracy

- Exported dimensions exactly match configured canvas dimensions.
- Pass condition:
- PNG width and height in pixels match canvas model.
- PDF page size maps exactly from configured canvas dimensions and DPI conversion rules.

## AC-4: Non-Destructive Grayscale Preview

- Grayscale preview does not alter stored document color values.
- Pass condition:
- Toggle grayscale on and off, then save and reload:
- Color values remain identical to pre-toggle values.

## AC-5: Editor Interaction Reliability Baseline

- Core selection and movement interactions behave deterministically in desktop browsers.
- Pass condition:
- Single click selects one node; shift-click toggles multi-selection.
- Arrow nudge moves by exact step (1px; shift+arrow 10px) per key press.
- Clicking empty canvas clears selection.
- Undo/redo restores and reapplies movement/transforms without drift.
