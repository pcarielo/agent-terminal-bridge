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
export declare const AGENT_MESSAGE_START = "\u27E6AGENT-MSG\u27E7";
export declare const AGENT_MESSAGE_END = "\u27E6/AGENT-MSG\u27E7";
export declare function makeAgentMessageEnvelope(options: AgentMessageOptions): AgentMessageEnvelope;
export declare function formatAgentMessage(options: AgentMessageOptions): string;
export declare function formatAgentMessageEnvelope(envelope: AgentMessageEnvelope): string;
export declare function parseAgentMessage(input: string, now?: Date): ParsedAgentMessage | null;
