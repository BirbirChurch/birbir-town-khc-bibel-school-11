declare module 'mammoth' {
  export interface MammothInput {
    arrayBuffer?: ArrayBuffer;
    buffer?: unknown;
    path?: string;
  }

  export interface MammothResult {
    value: string;
    messages: Array<{ type: string; message: string }>;
  }

  export function convertToHtml(input: MammothInput): Promise<MammothResult>;
  export function extractRawText(input: MammothInput): Promise<MammothResult>;
}
