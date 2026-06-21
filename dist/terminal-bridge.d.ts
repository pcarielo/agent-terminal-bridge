export interface TerminalBridgeConfig {
    host?: string;
    tmux?: string;
    socket?: string;
    target: string;
    logPath?: string;
}
export interface RunResult {
    command: string;
    stdout: string;
    stderr: string;
    status: number | null;
}
export type AgentRegistry = Record<string, Partial<TerminalBridgeConfig>>;
export declare function shellQuote(value: string): string;
export declare function stripAnsi(input: string): string;
export declare function normalizeTranscript(input: string): string;
export declare function defaultLogPath(date?: Date): string;
export declare function makeConfig(overrides?: Partial<TerminalBridgeConfig>): TerminalBridgeConfig;
export declare function defaultRegistryPath(): string;
export declare function loadAgentRegistry(path?: string): AgentRegistry;
export declare function resolveAgentConfig(config: TerminalBridgeConfig, agentName: string, registry?: AgentRegistry): TerminalBridgeConfig;
export declare function buildTmuxCommand(config: TerminalBridgeConfig, tmuxArgs: string[]): string;
export declare function runCommand(command: string): RunResult;
export declare function setupCommands(config: TerminalBridgeConfig, historyLimit?: number, width?: number, height?: number): string[];
export declare function setupBridge(config: TerminalBridgeConfig, historyLimit?: number, width?: number, height?: number): RunResult;
export declare function statusCommand(config: TerminalBridgeConfig): string;
export declare function captureCommand(config: TerminalBridgeConfig, lines?: number, joinWrapped?: boolean): string;
export declare function tailLogCommand(config: TerminalBridgeConfig, lines?: number): string;
export declare function sendTextCommand(config: TerminalBridgeConfig, text: string, enter?: boolean): string;
export declare function sendKeysCommand(config: TerminalBridgeConfig, keys: string[]): string;
export declare function bookmarkCommand(config: TerminalBridgeConfig, label: string, now?: Date): string;
export declare function inferWaitingForInput(capture: string): boolean;
