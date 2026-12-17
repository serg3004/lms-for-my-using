import { FOLDER_COLORS } from './folder-colors.js';

/** Stage 27.5: a course cover is a colour (the same palette as folders) and one icon from this list. */
export const COURSE_COLORS = FOLDER_COLORS;
export const COURSE_ICONS = ['book', 'shield', 'briefcase', 'chart', 'people', 'star'] as const;
export type CourseIcon = (typeof COURSE_ICONS)[number];
