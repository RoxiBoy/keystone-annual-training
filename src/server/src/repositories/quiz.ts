import { env } from '../config/env.js';
import type { GraphClient } from '../graph/client.js';
import type { ListItem, SiteService } from '../graph/site.js';
import { asBoolean, asNumber, asString } from './roster.js';

export interface QuizQuestion {
  id: string;
  sequence: number;
  text: string;
  type: string;
  choices: Array<{ key: 'A' | 'B' | 'C' | 'D'; text: string }>;
  active: boolean;
  version: string;
}

interface QuizFields {
  Title?: unknown;
  QuestionID?: unknown;
  Sequence?: unknown;
  QuestionText?: unknown;
  QuestionType?: unknown;
  AnswerChoiceA?: unknown;
  AnswerChoiceB?: unknown;
  AnswerChoiceC?: unknown;
  AnswerChoiceD?: unknown;
  Active?: unknown;
  QuizVersion?: unknown;
}

export class QuizService {
  private cache?: { at: number; questions: QuizQuestion[] };

  constructor(
    private readonly graph: GraphClient,
    private readonly site: SiteService,
  ) {}

  /**
   * Returns the question bank WITHOUT the correct answer. The CorrectAnswer
   * column is deliberately never mapped here.
   */
  async listQuestions(force = false): Promise<QuizQuestion[]> {
    if (!force && this.cache && Date.now() - this.cache.at < 60_000) {
      return this.cache.questions;
    }

    const list = await this.site.getListByName(env.QUIZ_LIST_NAME);
    const questions: QuizQuestion[] = [];

    for await (const item of this.graph.paginate<ListItem<QuizFields>>(
      `/sites/${env.SITE_ID}/lists/${list.id}/items`,
      { $expand: 'fields', $top: 999 },
    )) {
      const fields = item.fields ?? {};
      const choices: QuizQuestion['choices'] = [];
      const rawChoices = [
        ['A', fields.AnswerChoiceA],
        ['B', fields.AnswerChoiceB],
        ['C', fields.AnswerChoiceC],
        ['D', fields.AnswerChoiceD],
      ] as const;

      for (const [key, value] of rawChoices) {
        const text = asString(value);
        if (text) choices.push({ key, text });
      }

      const id = asString(fields.QuestionID) || asString(fields.Title) || `Q${item.id}`;
      const text = asString(fields.QuestionText);
      if (!text) continue;

      questions.push({
        id,
        sequence: asNumber(fields.Sequence) ?? questions.length + 1,
        text,
        type: asString(fields.QuestionType) || 'Multiple Choice',
        choices,
        active: fields.Active === undefined ? true : asBoolean(fields.Active),
        version: asString(fields.QuizVersion),
      });
    }

    questions.sort((a, b) => a.sequence - b.sequence);
    this.cache = { at: Date.now(), questions };
    return questions;
  }
}
