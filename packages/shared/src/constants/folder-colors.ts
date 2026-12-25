/** Colours a folder may have. `gray` is the old grey kept for folders made before the 12-colour palette of stage 28.3. */
export const FOLDER_COLORS = ['purple', 'green', 'blue', 'orange', 'pink', 'gray', 'tangerine', 'red', 'indigo', 'cyan', 'lime', 'slate', 'stone'] as const;
export type FolderColor = (typeof FOLDER_COLORS)[number];

/** The palette offered by the folder window of the learning lists (the reference order: amber … stone). */
export const FOLDER_PALETTE: readonly FolderColor[] = ['orange', 'tangerine', 'red', 'pink', 'purple', 'indigo', 'blue', 'cyan', 'green', 'lime', 'slate', 'stone'];
