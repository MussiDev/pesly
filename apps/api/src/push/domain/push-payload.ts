import {
  pushGroupExpenseLink,
  pushGroupSettlementsLink,
  pushNoticesLink,
  PUSH_PAYLOAD_MAX_BYTES,
  type NoticeKind,
  type PushPayload,
} from '@pesly/shared';

export type PushNoticeKind = NoticeKind;

export interface RenderPushPayloadInput {
  noticeId: string;
  kind: PushNoticeKind;
  language: 'es' | 'en';
  storedText: string;
  /** `YYYY-MM-DD` */
  dueDate: string;
  /** The group of a group notice: the push opens it instead of the notices screen. */
  groupId?: string | null;
  /** The expense or settlement a group notice is about (the notice's `payment_id`). */
  subjectId?: string;
}

const STATEMENT_TEXT = {
  en: (day: string) => `A card statement is due on ${day}`,
  es: (day: string) => `Vence un resumen de tarjeta el ${day}`,
} as const;

/**
 * The text of a push. Stored notice text is already free of amounts and account names; a statement
 * notice stores the card name, so its body is re-rendered from the due day alone.
 */
export function renderPushPayload(input: RenderPushPayloadInput): PushPayload {
  const { noticeId, kind, language, storedText, dueDate, groupId, subjectId } = input;
  if (kind === 'budget_alert') throw new Error('A budget alert is never pushed');

  const body =
    kind === 'card_statement_due'
      ? STATEMENT_TEXT[language](
          new Intl.DateTimeFormat(language, {
            day: 'numeric',
            month: 'short',
            timeZone: 'UTC',
          })
            .format(new Date(`${dueDate}T00:00:00Z`))
            .replace(/\.$/, ''),
        )
      : storedText;

  const url = pushLink(kind, language, groupId, subjectId);
  const payload = { noticeId, title: 'Pesly', body, url };
  if (new TextEncoder().encode(JSON.stringify(payload)).length > PUSH_PAYLOAD_MAX_BYTES) {
    throw new Error('The push payload exceeds the byte limit');
  }
  return payload;
}

/**
 * Where a tap on the push lands: a group expense opens on that expense, a settlement on the group's
 * payments; every other notice, or a group notice missing its ids, on the notices screen.
 */
function pushLink(
  kind: PushNoticeKind,
  language: 'es' | 'en',
  groupId: string | null | undefined,
  subjectId: string | undefined,
): string {
  if (groupId === undefined || groupId === null) return pushNoticesLink(language);
  if (kind === 'group_settlement') return pushGroupSettlementsLink(language, groupId);
  if (kind === 'group_expense' && subjectId !== undefined) {
    return pushGroupExpenseLink(language, groupId, subjectId);
  }
  return pushNoticesLink(language);
}
