/**
 * Outbound Morning Brief delivery adapter (Phase 4.1 transports).
 *
 * `getMorningBriefTransportStatus` reports which real transports are
 * configured from the environment — Email (Resend) needs both
 * `RESEND_API_KEY` and `MORNING_BRIEF_FROM_EMAIL`, LINE OA needs
 * `LINE_CHANNEL_ACCESS_TOKEN`, and the one-click unsubscribe link needs
 * `morningBriefUnsubscribeSecret()`.
 *
 * `createMorningBriefDeliverer` builds the `deliver` hook consumed by
 * `runMorningBriefCron`: it sends the built brief through the Resend REST
 * API (`POST https://api.resend.com/emails`, with a `List-Unsubscribe`
 * header when an unsubscribe URL exists) and/or the LINE OA push API
 * (`POST https://api.line.me/v2/bot/message/push` with the Flex Message
 * payload), following the workspace's `morning_brief_channel`. When a
 * requested channel, its recipient, or its env config is missing the
 * deliverer returns `{ delivered: false, reason: "unconfigured" }` — it
 * never fakes a delivery.
 */

import {
  type MorningBrief,
  type MorningBriefTierSetting,
  morningBriefUnsubscribeSecret,
} from "./morning-brief";

export type MorningBriefTransportStatus = {
  emailConfigured: boolean;
  lineConfigured: boolean;
  unsubscribeConfigured: boolean;
};

export type MorningBriefDeliveryChannelResult = {
  channel: "email" | "line";
  delivered: boolean;
  reason?: string;
  status?: number;
  error?: string;
};

export type MorningBriefDeliveryResult = {
  delivered: boolean;
  reason?: string;
  partial?: boolean;
  results: MorningBriefDeliveryChannelResult[];
  emailDelivered: boolean;
  lineDelivered: boolean;
};

export type MorningBriefDeliverer = (
  brief: MorningBrief,
  setting?: MorningBriefTierSetting | null,
) => Promise<MorningBriefDeliveryResult>;

export type MorningBriefRecipientResolver = (
  brief: MorningBrief,
  setting: MorningBriefTierSetting | null,
) => string | null | undefined;

export type CreateMorningBriefDelivererOptions = {
  env?: Record<string, string | undefined>;
  fetch?: typeof fetch;
  fetchFn?: typeof fetch;
  fromEmail?: string;
  resendApiKey?: string;
  lineChannelAccessToken?: string;
  defaultChannel?: string;
  emailRecipient?: string | MorningBriefRecipientResolver;
  recipientEmail?: string;
  emailTo?: string;
  to?: string | string[];
  lineRecipient?: string | MorningBriefRecipientResolver;
  lineUserId?: string | MorningBriefRecipientResolver;
  lineTo?: string;
  recipients?: Record<
    string,
    { email?: string; emailRecipient?: string; lineUserId?: string; lineRecipient?: string }
  >;
};

const RESEND_EMAILS_URL = "https://api.resend.com/emails";
const LINE_PUSH_URL = "https://api.line.me/v2/bot/message/push";

function cleanString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

/**
 * Which Morning Brief transports are really configured in `env`
 * (defaults to `process.env`). Email requires both the Resend API key and
 * the sender address; LINE requires the channel access token; the
 * unsubscribe link requires a signing secret.
 */
export function getMorningBriefTransportStatus(
  env: Record<string, string | undefined> = process.env,
): MorningBriefTransportStatus {
  return {
    emailConfigured: Boolean(
      cleanString(env.RESEND_API_KEY) && cleanString(env.MORNING_BRIEF_FROM_EMAIL),
    ),
    lineConfigured: Boolean(cleanString(env.LINE_CHANNEL_ACCESS_TOKEN)),
    unsubscribeConfigured: Boolean(morningBriefUnsubscribeSecret(env as NodeJS.ProcessEnv)),
  };
}

type RequestedChannel = "email" | "line";

function requestedChannels(
  brief: MorningBrief,
  setting: MorningBriefTierSetting | null,
  options: CreateMorningBriefDelivererOptions,
  status: MorningBriefTransportStatus,
): RequestedChannel[] {
  const raw =
    cleanString(setting?.morning_brief_channel) ||
    cleanString(setting?.morningBriefChannel) ||
    cleanString(options.defaultChannel);
  const channel = raw.toLowerCase();
  if (channel === "email") return ["email"];
  if (channel === "line") return ["line"];
  if (channel === "both") return ["email", "line"];
  // No explicit channel: fall back to whichever transports are configured.
  void brief;
  const fallback: RequestedChannel[] = [];
  if (status.emailConfigured) fallback.push("email");
  if (status.lineConfigured) fallback.push("line");
  return fallback;
}

function resolveRecipientFromSetting(
  setting: MorningBriefTierSetting | null,
  keys: string[],
): string {
  if (!setting) return "";
  for (const key of keys) {
    const value = cleanString(setting[key]);
    if (value) return value;
  }
  return "";
}

function resolveOptionRecipient(
  value: string | MorningBriefRecipientResolver | undefined,
  brief: MorningBrief,
  setting: MorningBriefTierSetting | null,
): string {
  if (typeof value === "function") return cleanString(value(brief, setting));
  return cleanString(value);
}

function resolveEmailRecipient(
  brief: MorningBrief,
  setting: MorningBriefTierSetting | null,
  options: CreateMorningBriefDelivererOptions,
  env: Record<string, string | undefined>,
): string {
  const fromOptions =
    resolveOptionRecipient(options.emailRecipient, brief, setting) ||
    resolveOptionRecipient(options.emailTo, brief, setting) ||
    cleanString(options.recipientEmail) ||
    (Array.isArray(options.to) ? cleanString(options.to[0]) : cleanString(options.to));
  if (fromOptions) return fromOptions;
  const perWorkspace =
    cleanString(options.recipients?.[brief.workspaceId]?.email) ||
    cleanString(options.recipients?.[brief.workspaceId]?.emailRecipient);
  if (perWorkspace) return perWorkspace;
  const fromSetting = resolveRecipientFromSetting(setting, [
    "morning_brief_email",
    "morningBriefEmail",
    "recipient_email",
    "recipientEmail",
    "email_address",
    "emailAddress",
    "email",
    "to",
  ]);
  if (fromSetting) return fromSetting;
  return cleanString(env.MORNING_BRIEF_RECIPIENT_EMAIL);
}

function resolveLineRecipient(
  brief: MorningBrief,
  setting: MorningBriefTierSetting | null,
  options: CreateMorningBriefDelivererOptions,
  env: Record<string, string | undefined>,
): string {
  const fromOptions =
    resolveOptionRecipient(options.lineRecipient, brief, setting) ||
    resolveOptionRecipient(options.lineUserId, brief, setting) ||
    cleanString(options.lineTo);
  if (fromOptions) return fromOptions;
  const perWorkspace =
    cleanString(options.recipients?.[brief.workspaceId]?.lineRecipient) ||
    cleanString(options.recipients?.[brief.workspaceId]?.lineUserId);
  if (perWorkspace) return perWorkspace;
  const fromSetting = resolveRecipientFromSetting(setting, [
    "morning_brief_line_user_id",
    "morningBriefLineUserId",
    "line_user_id",
    "lineUserId",
    "line_userId",
    "line_recipient",
    "lineRecipient",
    "line_to",
    "lineTo",
  ]);
  if (fromSetting) return fromSetting;
  return cleanString(env.MORNING_BRIEF_LINE_USER_ID) || cleanString(env.LINE_USER_ID);
}

function unsubscribeHeaderValue(brief: MorningBrief): string {
  const url = cleanString(brief.unsubscribeUrl) || cleanString(brief.unsubscribeLink);
  if (!url) return "";
  return url.startsWith("<") && url.endsWith(">") ? url : `<${url}>`;
}

function responseOk(response: Response): boolean {
  if (typeof response.ok === "boolean") return response.ok;
  return response.status >= 200 && response.status < 300;
}

async function sendEmail(
  brief: MorningBrief,
  setting: MorningBriefTierSetting | null,
  options: CreateMorningBriefDelivererOptions,
  env: Record<string, string | undefined>,
  fetchFn: typeof fetch,
): Promise<MorningBriefDeliveryChannelResult> {
  const apiKey = cleanString(options.resendApiKey) || cleanString(env.RESEND_API_KEY);
  const from =
    cleanString(options.fromEmail) ||
    cleanString(env.MORNING_BRIEF_FROM_EMAIL) ||
    cleanString(env.RESEND_FROM_EMAIL) ||
    cleanString(env.EMAIL_FROM);
  const recipient = resolveEmailRecipient(brief, setting, options, env);
  if (!apiKey || !from || !recipient) {
    return { channel: "email", delivered: false, reason: "unconfigured" };
  }
  const listUnsubscribe = unsubscribeHeaderValue(brief);
  const body: Record<string, unknown> = {
    from,
    to: [recipient],
    subject: brief.email?.subject || brief.subject || brief.title,
    html: brief.email?.html || brief.emailHtml || brief.html,
    text: brief.email?.text || brief.emailText || brief.text,
    ...(listUnsubscribe ? { headers: { "List-Unsubscribe": listUnsubscribe } } : {}),
  };
  try {
    const response = await fetchFn(RESEND_EMAILS_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });
    if (!responseOk(response)) {
      return {
        channel: "email",
        delivered: false,
        reason: "delivery_failed",
        status: response.status,
      };
    }
    return { channel: "email", delivered: true, status: response.status };
  } catch (error) {
    return {
      channel: "email",
      delivered: false,
      reason: "delivery_failed",
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

async function sendLine(
  brief: MorningBrief,
  setting: MorningBriefTierSetting | null,
  options: CreateMorningBriefDelivererOptions,
  env: Record<string, string | undefined>,
  fetchFn: typeof fetch,
): Promise<MorningBriefDeliveryChannelResult> {
  const token =
    cleanString(options.lineChannelAccessToken) ||
    cleanString(env.LINE_CHANNEL_ACCESS_TOKEN) ||
    cleanString(env.LINE_ACCESS_TOKEN);
  const recipient = resolveLineRecipient(brief, setting, options, env);
  if (!token || !recipient) {
    return { channel: "line", delivered: false, reason: "unconfigured" };
  }
  const message = brief.line ?? brief.lineFlex ?? brief.lineMessage ?? brief.flexMessage;
  try {
    const response = await fetchFn(LINE_PUSH_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ to: recipient, messages: [message] }),
    });
    if (!responseOk(response)) {
      return {
        channel: "line",
        delivered: false,
        reason: "delivery_failed",
        status: response.status,
      };
    }
    return { channel: "line", delivered: true, status: response.status };
  } catch (error) {
    return {
      channel: "line",
      delivered: false,
      reason: "delivery_failed",
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

/**
 * Build the production `deliver` hook for `runMorningBriefCron`. The
 * returned function sends via Resend and/or LINE OA according to the
 * workspace setting's channel; unconfigured transports report
 * `{ delivered: false, reason: "unconfigured" }` instead of pretending.
 */
export function createMorningBriefDeliverer(
  options: CreateMorningBriefDelivererOptions = {},
): MorningBriefDeliverer {
  const env = options.env ?? process.env;
  const fetchFn = options.fetch ?? options.fetchFn ?? globalThis.fetch;
  const status = getMorningBriefTransportStatus(env);

  return async (brief, setting) => {
    const row = setting ?? null;
    if (row?.morning_brief_enabled === false) {
      return {
        delivered: false,
        reason: "disabled",
        results: [],
        emailDelivered: false,
        lineDelivered: false,
      };
    }
    const channelValue =
      cleanString(row?.morning_brief_channel) || cleanString(row?.morningBriefChannel);
    if (channelValue.toLowerCase() === "off") {
      return {
        delivered: false,
        reason: "disabled",
        results: [],
        emailDelivered: false,
        lineDelivered: false,
      };
    }

    const channels = requestedChannels(brief, row, options, status);
    if (channels.length === 0 || typeof fetchFn !== "function") {
      return {
        delivered: false,
        reason: "unconfigured",
        results: channels.map((channel) => ({
          channel,
          delivered: false,
          reason: "unconfigured",
        })),
        emailDelivered: false,
        lineDelivered: false,
      };
    }

    const results: MorningBriefDeliveryChannelResult[] = [];
    for (const channel of channels) {
      results.push(
        channel === "email"
          ? await sendEmail(brief, row, options, env, fetchFn)
          : await sendLine(brief, row, options, env, fetchFn),
      );
    }

    const emailResult = results.find((result) => result.channel === "email");
    const lineResult = results.find((result) => result.channel === "line");
    const delivered = results.some((result) => result.delivered);
    const partial = delivered && results.length > 1 && results.some((r) => !r.delivered);
    const reason = delivered
      ? partial
        ? "partial"
        : undefined
      : results.every((result) => result.reason === "unconfigured")
        ? "unconfigured"
        : "delivery_failed";

    return {
      delivered,
      ...(reason ? { reason } : {}),
      ...(partial ? { partial: true } : {}),
      results,
      emailDelivered: Boolean(emailResult?.delivered),
      lineDelivered: Boolean(lineResult?.delivered),
    };
  };
}
