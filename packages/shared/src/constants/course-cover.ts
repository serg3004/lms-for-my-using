/** Stage 27.5: a course cover is a colour (the same palette as folders) and one icon from this list. */
export const COURSE_COLORS = ['purple', 'green', 'blue', 'orange', 'pink', 'gray'] as const;
export const COURSE_ICONS = ['book', 'shield', 'briefcase', 'chart', 'people', 'star'] as const;
export type CourseIcon = (typeof COURSE_ICONS)[number];
/** Stage 28.3: the colours of a course cover, in the order of the reference (each is a two-colour gradient); the other lists keep the shorter palette above. */
export const COVER_COLORS = ['purple', 'blue', 'green', 'orange', 'pink', 'violet', 'teal', 'red', 'gray'] as const;
export type CoverColor = (typeof COVER_COLORS)[number];
