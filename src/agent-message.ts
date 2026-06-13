export interface AgentMessageOptions {
  from: string;
  to: string;
  body: string;
  expects?: 'none' | 'ack';
  kind?: string;
  id?: string;
  timestamp?: Date;
  expires?: Date;
  replyTo?: string | null;
}

export interface AgentMessageEnvelope {
  v: 1;
  id: string;
  kind: string;
  from: string;
  to: string;
  expects: 'none' | 'ack';
  ts: string;
  expires?: string;
  replyTo?: string | null;
  body: string;
}

export interface ParsedAgentMessage {
  envelope: AgentMessageEnvelope;
  expired: boolean;
}

export const AGENT_MESSAGE_START = '⟦AGENT-MSG⟧';
export const AGENT_MESSAGE_END = '⟦/AGENT-MSG⟧';

export function makeAgentMessageEnvelope(options: AgentMessageOptions): AgentMessageEnvelope {
  const timestamp = options.timestamp ?? new Date();
  const id = options.id ?? `am_${timestamp.toISOString().replace(/[-:.]/g, '').replace('T', '_').replace('Z', 'Z')}`;
  const envelope: AgentMessageEnvelope = {
    v: 1,
    id,
    kind: options.kind ?? 'message',
    from: options.from,
    to: options.to,
    expects: options.expects ?? 'none',
    ts: timestamp.toISOString(),
    body: options.body.trimEnd(),
  };
  if (options.expires) envelope.expires = options.expires.toISOString();
  if (options.replyTo !== undefined) envelope.replyTo = options.replyTo;
  return envelope;
}

export function formatAgentMessage(options: AgentMessageOptions): string {
  return formatAgentMessageEnvelope(makeAgentMessageEnvelope(options));
}

export function formatAgentMessageEnvelope(envelope: AgentMessageEnvelope): string {
  return `${AGENT_MESSAGE_START} ${JSON.stringify(envelope)}\n${AGENT_MESSAGE_END}`;
}

export function parseAgentMessage(input: string, now = new Date()): ParsedAgentMessage | null {
  const start = input.indexOf(AGENT_MESSAGE_START);
  if (start < 0) return null;
  const afterStart = input.slice(start + AGENT_MESSAGE_START.length);
  const end = afterStart.indexOf(AGENT_MESSAGE_END);
  if (end < 0) return null;
  const jsonText = afterStart.slice(0, end).trim();
  try {
    const raw = JSON.parse(jsonText) as Partial<AgentMessageEnvelope>;
    if (raw.v !== 1) return null;
    if (!raw.id || !raw.kind || !raw.from || !raw.to || !raw.ts || !raw.body) return null;
    const expects = raw.expects === 'ack' ? 'ack' : 'none';
    const envelope: AgentMessageEnvelope = {
      v: 1,
      id: String(raw.id),
      kind: String(raw.kind),
      from: String(raw.from),
      to: String(raw.to),
      expects,
      ts: String(raw.ts),
      body: String(raw.body),
    };
    if (raw.expires) envelope.expires = String(raw.expires);
    if (raw.replyTo !== undefined) envelope.replyTo = raw.replyTo === null ? null : String(raw.replyTo);
    const expiresAt = envelope.expires ? Date.parse(envelope.expires) : Number.NaN;
    return {
      envelope,
      expired: Number.isFinite(expiresAt) ? expiresAt < now.getTime() : false,
    };
  } catch {
    return null;
  }
}
