export type TopicResult = { topic: string; right: number; total: number; weak: boolean };

/** Below this share of right answers a topic is called weak. */
const WEAK_TOPIC_PERCENT = 70;

/** Right and all answers of every named topic, the weakest first. */
export function topicResults(answers: { topic?: string | null; right: boolean }[]): TopicResult[] {
  const topics = new Map<string, { right: number; total: number }>();
  for (const answer of answers) {
    const topic = answer.topic?.trim();
    if (!topic) continue;
    const found = topics.get(topic) ?? { right: 0, total: 0 };
    topics.set(topic, { right: found.right + (answer.right ? 1 : 0), total: found.total + 1 });
  }
  return [...topics].map(([topic, value]) => ({ topic, ...value, weak: value.right * 100 < value.total * WEAK_TOPIC_PERCENT }))
    .sort((left, right) => left.right / left.total - right.right / right.total || left.topic.localeCompare(right.topic));
}
