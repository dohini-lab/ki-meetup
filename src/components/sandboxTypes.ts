export interface SandboxMessage {
  type: string;
  payload?: Record<string, unknown>;
}

export interface SandboxFrameProps {
  html: string;
  title?: string;
  onMessage?: (message: SandboxMessage) => void;
}
