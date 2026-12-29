import { z } from 'zod';

/**
 * A choice scenario: the reader answers a situation (for example a client) and sees what the answer leads to.
 * Data only: short plain texts, ids and at most one picture per step. A step without choices is an ending.
 */
export const MAX_SCENARIO_STEPS = 20;
export const MAX_SCENARIO_CHOICES = 4;
export const SCENARIO_OUTCOMES = ['neutral', 'good', 'bad'] as const;

const plain = (min: number, max: number) => z.string().trim().min(min).max(max);
const choiceSchema = z.object({
  id: z.guid(),
  label: plain(1, 200),
  /** What the reader is told after choosing this answer. */
  feedback: z.string().trim().max(600).default(''),
  outcome: z.enum(SCENARIO_OUTCOMES).default('neutral'),
  /** The step that follows; null ends the scenario. */
  next: z.guid().nullable().default(null),
}).strict();
const stepSchema = z.object({
  id: z.guid(),
  speaker: z.string().trim().max(40).default(''),
  text: plain(1, 1000),
  fileId: z.guid().nullable().default(null),
  alt: z.string().max(2000).default(''),
  decorative: z.boolean().default(false),
  choices: z.array(choiceSchema).max(MAX_SCENARIO_CHOICES).default([]),
}).strict();

export const scenarioContentSchema = z.object({
  title: z.string().trim().max(150).default(''),
  /** The first step is where the scenario starts. */
  steps: z.array(stepSchema).min(1).max(MAX_SCENARIO_STEPS),
}).strict().superRefine((value, context) => {
  const steps = new Set(value.steps.map((step) => step.id));
  if (steps.size !== value.steps.length) context.addIssue({ code: 'custom', path: ['steps'], message: 'Step ids must be unique' });
  value.steps.forEach((step, index) => {
    if (new Set(step.choices.map((choice) => choice.id)).size !== step.choices.length) context.addIssue({ code: 'custom', path: ['steps', index, 'choices'], message: 'Choice ids must be unique' });
    step.choices.forEach((choice, at) => {
      if (choice.next !== null && !steps.has(choice.next)) context.addIssue({ code: 'custom', path: ['steps', index, 'choices', at, 'next'], message: 'A choice must lead to a step of this scenario or end it' });
    });
  });
});
export type LongreadScenario = z.infer<typeof scenarioContentSchema>;
